import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCycleTargets, serializeItem } from "@/lib/vertical-syllabus-service";
import { importanceSchema } from "@/lib/vertical-syllabus";
import { SyllabusEditor, SyllabusImport } from "@/components/vertical-syllabus";

export default async function EditaisPage({ searchParams }: { searchParams: Promise<{ edital?: string }> }) {
  const user = await requireUser();
  const { edital } = await searchParams;
  const [guides, saved, currentUser] = await Promise.all([
    prisma.studyGuide.findMany({ where: { userId: user.id }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.verticalSyllabus.findMany({
      where: { userId: user.id }, orderBy: { updatedAt: "desc" },
      select: { id: true, contest: true, role: true, year: true, revision: true },
    }),
    prisma.user.findUnique({ where: { id: user.id }, select: { activeStudyGuideId: true } }),
  ]);
  const syllabus = edital && typeof edital === "string" && edital.length <= 100
    ? await prisma.verticalSyllabus.findFirst({
        where: { userId: user.id, id: edital },
        select: {
          id: true, version: true, contest: true, agency: true, board: true, role: true, year: true,
          examDate: true, revision: true, studyGuideId: true, sourceName: true, warnings: true, importance: true,
          items: { orderBy: { manualOrder: "asc" } },
        },
      })
    : null;
  if (edital && !syllabus) notFound();
  const activeGuideId = currentUser?.activeStudyGuideId ?? "";
  const targets = syllabus?.studyGuideId ? await getCycleTargets(user.id, syllabus.studyGuideId) : [];

  return <div className="space-y-6">
    <header>
      <p className="text-sm font-medium text-primary">Editais</p>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Edital Verticalizado</h1>
      <p className="mt-2 text-textSecondary">Revise o conteúdo programático e compare cada assunto com seu ciclo.</p>
    </header>
    {syllabus ? <SyllabusEditor
      key={syllabus.id + ":" + syllabus.version}
      id={syllabus.id} version={syllabus.version}
      metadata={{
        contest: syllabus.contest, agency: syllabus.agency, board: syllabus.board, role: syllabus.role,
        year: syllabus.year, examDate: syllabus.examDate?.toISOString().slice(0, 10) ?? "",
        revision: syllabus.revision, studyGuideId: syllabus.studyGuideId ?? "",
      }}
      items={syllabus.items.map(serializeItem)} sourceName={syllabus.sourceName} warnings={syllabus.warnings}
      importance={importanceSchema.safeParse(syllabus.importance).data ?? []}
      guides={guides} targets={targets} saved={saved}
    /> : <>
      {saved.length > 0 && <section className="rounded-card border bg-surface p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Editais salvos</h2>
        <ul className="mt-3 divide-y">{saved.map(item => <li key={item.id}>
          <Link className="block py-3 font-medium hover:text-primary" href={`/editais?edital=${item.id}`}>
            {item.contest} · {item.year}{item.role && ` · ${item.role}`}{item.revision && ` · ${item.revision}`}
          </Link>
        </li>)}</ul>
      </section>}
      <SyllabusImport guides={guides} activeGuideId={activeGuideId} />
    </>}
  </div>;
}
