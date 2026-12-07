import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { LIMIT_FILE, LIMIT_TEXT, metadataSchema, saveSchema } from "@/lib/vertical-syllabus";
import { extractUpload, ImportError } from "@/lib/vertical-syllabus-import";
import { verticalize, type SourceBlock } from "@/lib/vertical-syllabus-parser";
import { getCycleTargets, itemData, metadataData, ownedGuide } from "@/lib/vertical-syllabus-service";

export const runtime = "nodejs";

function fail(message: string, status = 400) {
  return NextResponse.json({ message }, { status });
}

async function boundedBody(request: Request, limit: number) {
  if (Number(request.headers.get("content-length")) > limit) throw new ImportError("O envio excede o tamanho permitido.");
  const stream = request.body?.getReader();
  if (!stream) throw new ImportError("Envio vazio.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await stream.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await stream.cancel();
        throw new ImportError("O envio excede o tamanho permitido.");
      }
      chunks.push(value);
    }
  } finally {
    stream.releaseLock();
  }
  return new Response(Uint8Array.from(Buffer.concat(chunks)), {
    headers: { "content-type": request.headers.get("content-type") ?? "" },
  });
}

export async function POST(request: Request) {
  const user = await requireUser();
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== host)) return fail("Origem inválida.", 403);
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data;")) return fail("Envio inválido.");
  let form: FormData;
  try {
    form = await (await boundedBody(request, LIMIT_FILE + LIMIT_TEXT * 4 + 16_384)).formData();
  } catch (error) {
    return fail(error instanceof ImportError ? error.message : "Envio inválido.");
  }
  const fields = Object.fromEntries(form);
  const metadata = metadataSchema.safeParse({ ...fields, year: Number(fields.year) });
  if (!metadata.success) return fail("Confira os dados do edital, incluindo concurso e ano.");
  if (metadata.data.studyGuideId && !await ownedGuide(user.id, metadata.data.studyGuideId)) return fail("Ciclo indisponível.", 404);
  const text = typeof fields.sourceText === "string" ? fields.sourceText : "";
  const file = fields.file instanceof File && fields.file.name ? fields.file : null;
  if (Boolean(text.trim()) === Boolean(file)) return fail("Envie um arquivo ou cole o conteúdo programático.");
  if (text.length > LIMIT_TEXT || text.includes("\0")) return fail("O texto contém caracteres inválidos ou excede o limite de 240 mil caracteres.");
  if (file && (file.size > LIMIT_FILE || file.name.length > 255)) return fail("Use um arquivo de até 4 MB com nome de até 255 caracteres.");

  let blocks: SourceBlock[] = [{ text }];
  let warnings: string[] = [];
  let sourceFile: Buffer | undefined;
  let sourceType: string | undefined;
  if (file) {
    try {
      sourceFile = Buffer.from(await file.arrayBuffer());
      const extraction = await extractUpload(file.name, sourceFile);
      ({ blocks, warnings, mime: sourceType } = extraction);
    } catch (error) {
      if (error instanceof ImportError) return fail(error.message);
      throw error;
    }
  }
  blocks = blocks.map(block => ({ ...block, text: block.text.replace(/\0/g, "") }));
  const parsed = verticalize(blocks, !file);
  const sourceText = blocks.map(block => block.page === undefined ? block.text : `[Página ${block.page}]\n${block.text}`).join("\n\n");
  const result = await prisma.verticalSyllabus.create({
    data: {
      ...metadataData(metadata.data), userId: user.id, sourceText, sourceFile, sourceType,
      sourceName: file?.name, warnings: [...warnings, ...parsed.warnings], importance: parsed.importance,
      items: { createMany: { data: parsed.items.map(itemData) } },
    },
    select: { id: true },
  });
  return NextResponse.json(result, { status: 201 });
}

export async function PATCH(request: Request) {
  const user = await requireUser();
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return fail("Envio inválido.");
  let payload: unknown;
  try {
    const text = await (await boundedBody(request, 8 * 1024 * 1024)).text();
    if (text.includes("\\u0000")) return fail("O envio contém caracteres inválidos.");
    payload = JSON.parse(text);
  } catch (error) {
    return fail(error instanceof ImportError ? error.message : "Envio inválido.");
  }
  const parsed = saveSchema.safeParse(payload);
  if (!parsed.success) return fail("Confira os campos do edital. Disciplina e assunto são obrigatórios em cada item.");
  const { id, version, metadata, items, importance } = parsed.data;
  const syllabus = await prisma.verticalSyllabus.findFirst({ where: { id, userId: user.id }, select: { studyGuideId: true } });
  if (!syllabus) return fail("Edital indisponível.", 404);
  const guideId = metadata.studyGuideId;
  if (guideId && !await ownedGuide(user.id, guideId)) return fail("Ciclo indisponível.", 404);
  const changedGuide = (syllabus.studyGuideId ?? "") !== guideId;
  // Links can go stale independently of the edital. Keep old references for review,
  // but validate every new or changed decision against the authenticated user's cycle.
  const previous = changedGuide ? [] : await prisma.verticalSyllabusItem.findMany({
    where: { syllabusId: id }, select: { id: true, manualLinks: true },
  });
  const previousLinks = new Map(previous.map(item => [item.id, JSON.stringify(item.manualLinks)]));
  const changedLinks = changedGuide ? [] : items.filter(item => item.manualLinks?.length && previousLinks.get(item.id) !== JSON.stringify(item.manualLinks));
  if (changedLinks.length) {
    const valid = new Set((guideId ? await getCycleTargets(user.id, guideId) : []).map(target => target.key));
    if (changedLinks.some(item => item.manualLinks?.some(link => !valid.has(link.key)))) return fail("Uma posição vinculada foi alterada ou deixou de pertencer ao ciclo. Revise os vínculos.");
  }
  const saved = await prisma.$transaction(async tx => {
    const updated = await tx.verticalSyllabus.updateMany({
      where: { id, userId: user.id, version },
      data: { ...metadataData(metadata), importance, version: { increment: 1 } },
    });
    if (!updated.count) return false;
    await tx.verticalSyllabusItem.deleteMany({ where: { syllabusId: id } });
    if (items.length) await tx.verticalSyllabusItem.createMany({
      data: items.map((item, index) => ({
        syllabusId: id, ...itemData(changedGuide ? { ...item, coverage: null, manualLinks: null } : item, index),
      })),
    });
    return true;
  });
  return saved ? NextResponse.json({ id, version: version + 1 }) : fail("Este edital foi atualizado em outra janela. Reabra antes de salvar.", 409);
}

export async function GET(request: Request) {
  const user = await requireUser();
  const id = new URL(request.url).searchParams.get("arquivo");
  if (!id || id.length > 100) return fail("Arquivo indisponível.", 404);
  const source = await prisma.verticalSyllabus.findFirst({
    where: { id, userId: user.id }, select: { sourceFile: true, sourceName: true, sourceType: true, sourceText: true },
  });
  if (!source) return fail("Arquivo indisponível.", 404);
  const filename = (source.sourceName ?? "edital-original.txt").replace(/[\r\n\u0000-\u001f]/g, "_");
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, char => "%" + char.charCodeAt(0).toString(16));
  return new Response(source.sourceFile ? Uint8Array.from(source.sourceFile) : source.sourceText, {
    headers: {
      "Content-Type": source.sourceType ?? "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename*=UTF-8''${encoded}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
