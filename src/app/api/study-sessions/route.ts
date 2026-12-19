import { createLegacySessionOnce } from "@/lib/offline-operation-ledger";
import type { Prisma } from "@prisma/client";
import { editedStudyDate } from "@/lib/study-date";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getActiveStudyGuideForUser } from "@/lib/study-guide";
import { createGeneralReviewSession, createStandaloneStudySession } from "@/lib/standalone-study-session";
import { recalculateSubjectProgress } from "@/lib/subject-progress";

const generalReviewCreateSchema = z.object({
  scope: z.literal("GENERAL"),
  studyGuideId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  correct: z.number().int().min(0),
  wrong: z.number().int().min(0),
  estimatedMinutes: z.number().int().min(1),
  difficulty: z.enum(["Fácil", "Média", "Difícil"]),
  notes: z.string().max(4000).optional().nullable(),
});

const standaloneCreateSchema = z.object({
  reviewId: z.string().min(1).optional(),
  studyGuideId: z.string().min(1),
  disciplineId: z.string().min(1),
  subjectId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  correct: z.number().int().min(0),
  wrong: z.number().int().min(0),
  estimatedMinutes: z.number().int().min(1),
  activityType: z.enum(["QUESTIONS", "CLASS", "READING", "PDF_READING", "REVIEW"]).optional(),
  difficulty: z.enum(["Fácil", "Média", "Difícil"]),
  notes: z.string().max(4000).optional().nullable(),
});

const legacySessionSchema = z.object({
  date: z.string(),
  cycleEntryId: z.string().min(1),
  subjectId: z.string().min(1).optional(),
  questions: z.number().int().min(0),
  correct: z.number().int().min(0),
  wrong: z.number().int().min(0),
  notes: z.string().optional().nullable(),
  estimatedMinutes: z.number().int().min(0).optional(),
  activityType: z.enum(["QUESTIONS", "CLASS", "READING", "PDF_READING", "REVIEW"]).optional(),
});

const updateSchema = legacySessionSchema.extend({
  id: z.string().min(1),
  cycleEntryId: z.string().min(1).nullable(),
});

const generalReviewUpdateSchema = z.object({
  scope: z.literal("GENERAL"),
  id: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  questions: z.number().int().positive(),
  correct: z.number().int().min(0),
  wrong: z.number().int().min(0),
  estimatedMinutes: z.number().int().positive(),
  notes: z.string().max(4000).optional().nullable(),
});

const deleteSchema = z.object({
  id: z.string().min(1),
});

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ message: "Não autenticado" }, { status: 401 });
  }
  const guide = await getActiveStudyGuideForUser(session.user.id);
  if (!guide) {
    return NextResponse.json({ message: "Selecione um guia ativo" }, { status: 409 });
  }

  const data = await prisma.studySession.findMany({
    where: { userId: session.user.id, studyGuideId: guide.id },
    include: {
      subject: { include: { discipline: true } },
      cycleEntry: {
        include: {
          subject: {
            include: {
              discipline: true,
            },
          },
        },
      },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 100,
  });

  return NextResponse.json(data);
}

const offlineCreateSchema = z.object({
  operationId: z.string().startsWith("legacy-session:").min(16).max(300),
  userId: z.string().min(1),
  studyGuideId: z.string().min(1),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ message: "Não autenticado" }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const offline = body?.offlineCreate !== undefined;
  const envelope = offline ? offlineCreateSchema.safeParse(body.offlineCreate) : null;
  const context = envelope?.success ? envelope.data : null;
  if (offline && (!context || context.userId !== session.user.id)) {
    return NextResponse.json({ message: "Confira a conta da sessão offline." }, { status: 409 });
  }
  const payload = offline ? body.payload : body;
  if (context && (await getActiveStudyGuideForUser(session.user.id))?.id !== context.studyGuideId) {
    return NextResponse.json({ message: "Abra o guia original para sincronizar." }, { status: 409 });
  }

  async function save(guideId: string, create: (tx: Prisma.TransactionClient) => Promise<{ id: string }>) {
    if (!context) return NextResponse.json(await prisma.$transaction(create), { status: 201 });
    if (context.studyGuideId !== guideId) return NextResponse.json({ message: "Guia divergente." }, { status: 409 });
    try {
      const receipt = await prisma.$transaction(tx => createLegacySessionOnce(tx, { ...context, payload }, create));
      if (!receipt) return NextResponse.json({ message: "Esta operação já possui dados diferentes. Confira o histórico." }, { status: 409 });
      return NextResponse.json(receipt, { status: 201 });
    } catch {
      return NextResponse.json({ message: "Gravação não confirmada. O registro será mantido neste dispositivo." }, { status: 503 });
    }
  }
  const generalReview = generalReviewCreateSchema.safeParse(payload);
  if (generalReview.success) {
    try {
      return await save(generalReview.data.studyGuideId, (tx) => createGeneralReviewSession(tx, { userId: session.user.id, ...generalReview.data }));
    } catch (error) {
      return NextResponse.json({ message: error instanceof Error ? error.message : "Não foi possível salvar a revisão geral." }, { status: 400 });
    }
  }
  const parsed = standaloneCreateSchema.safeParse(payload);
  if (parsed.success) {
    try {
      return await save(parsed.data.studyGuideId, (tx) => createStandaloneStudySession(tx, { userId: session.user.id, ...parsed.data }));
    } catch (error) {
      return NextResponse.json({ message: error instanceof Error ? error.message : "Não foi possível salvar o estudo avulso." }, { status: 400 });
    }
  }

  // Compatibilidade com registros offline legados ainda presentes no dispositivo.
  const legacy = legacySessionSchema.safeParse(payload);
  if (!legacy.success) return NextResponse.json({ message: "Preencha guia, disciplina, assunto, data, horário e resultados corretamente.", issues: parsed.error.flatten() }, { status: 400 });
  const guide = await getActiveStudyGuideForUser(session.user.id);
  if (!guide) return NextResponse.json({ message: "Selecione um guia ativo" }, { status: 409 });
  const { date, cycleEntryId, subjectId, questions, correct, wrong, notes, estimatedMinutes, activityType } = legacy.data;
  if (correct + wrong !== questions) return NextResponse.json({ message: "Questões deve ser acertos + erros" }, { status: 400 });
  const entry = await prisma.cycleEntry.findFirst({ where: { id: cycleEntryId, userId: session.user.id, studyGuideId: guide.id } });
  if (!entry || !subjectId) return NextResponse.json({ message: "O registro offline legado não possui posição ou assunto válido." }, { status: 400 });
  const subject = await prisma.subject.findFirst({ where: { id: subjectId, userId: session.user.id, studyGuideId: guide.id, disciplineId: entry.disciplineId ?? undefined, active: true } });
  if (!subject) return NextResponse.json({ message: "O assunto do registro offline não pertence ao guia ativo." }, { status: 400 });
  return save(guide.id, async (tx) => {
    const result = await tx.studySession.create({ data: { userId: session.user.id, studyGuideId: guide.id, cycleEntryId: null, subjectId: subject.id, scope: "SUBJECT", cyclePosition: null, cycleRound: null, date: new Date(`${date}T12:00:00-03:00`), questions, correct, wrong, percentage: questions ? correct / questions * 100 : 0, estimatedMinutes: estimatedMinutes ?? Math.max(1, Math.round(questions * 1.5)), activityType: activityType ?? "QUESTIONS", notes } });
    await recalculateSubjectProgress(tx, session.user.id, guide.id, [subject.id]);
    return result;
  });
}

export async function PUT(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ message: "Não autenticado" }, { status: 401 });
  }
  const guide = await getActiveStudyGuideForUser(session.user.id);
  if (!guide) {
    return NextResponse.json({ message: "Selecione um guia ativo" }, { status: 409 });
  }

  const payload = await request.json();
  const generalReview = generalReviewUpdateSchema.safeParse(payload);
  if (generalReview.success) {
    const { id, date, questions, correct, wrong, estimatedMinutes, notes } = generalReview.data;
    if (correct + wrong !== questions) return NextResponse.json({ message: "Questões deve ser igual a acertos + erros" }, { status: 400 });
    const existing = await prisma.studySession.findFirst({ where: { id, userId: session.user.id, studyGuideId: guide.id, scope: "GENERAL" }, select: { id: true, date: true } });
    if (!existing) return NextResponse.json({ message: "Revisão geral não encontrada" }, { status: 404 });
    let editedDate: Date;
    try { editedDate = editedStudyDate(existing.date, date); }
    catch { return NextResponse.json({ message: "A data ou o horário do estudo é inválido." }, { status: 400 }); }
    const updated = await prisma.studySession.update({
      where: { id },
      data: { cycleEntryId: null, subjectId: null, scope: "GENERAL", date: editedDate, questions, correct, wrong, percentage: correct / questions * 100, estimatedMinutes, activityType: "REVIEW", notes },
    });
    return NextResponse.json(updated, { status: 200 });
  }
  const parsed = updateSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ message: "Dados inválidos" }, { status: 400 });
  }

  const { id, date, cycleEntryId, subjectId, questions, correct, wrong, notes, estimatedMinutes, activityType } = parsed.data;

  if (correct + wrong !== questions) {
    return NextResponse.json({ message: "Questões deve ser igual a acertos + erros" }, { status: 400 });
  }

  const existing = await prisma.studySession.findFirst({
    where: { id, userId: session.user.id, studyGuideId: guide.id },
  });

  if (!existing) {
    return NextResponse.json({ message: "Registro não encontrado" }, { status: 404 });
  }

  const cycleEntry = cycleEntryId ? await prisma.cycleEntry.findFirst({
    where: {
      id: cycleEntryId,
      userId: session.user.id,
      studyGuideId: guide.id,
    },
  }) : null;

  if (cycleEntryId && !cycleEntry) {
    return NextResponse.json({ message: "Entrada de ciclo não encontrada" }, { status: 404 });
  }
  if (existing.scope === "CYCLE" && !cycleEntryId) return NextResponse.json({ message: "O registro do ciclo exige uma posição." }, { status: 400 });

  const selectedSubjectId = subjectId ?? existing.subjectId;
  if (existing.programItemId && (selectedSubjectId !== existing.subjectId || cycleEntryId !== existing.cycleEntryId)) return NextResponse.json({ message: "O assunto e a posição originais deste estudo programado são preservados. Edite a programação na matriz." }, { status: 409 });
  if (existing.scope === "SUBJECT" && !selectedSubjectId) return NextResponse.json({ message: "O registro avulso exige um assunto válido." }, { status: 400 });
  if (selectedSubjectId && !(await prisma.subject.count({ where: { id: selectedSubjectId, userId: session.user.id, studyGuideId: guide.id } }))) {
    return NextResponse.json({ message: "Assunto não pertence ao guia ativo." }, { status: 400 });
  }

  let editedDate: Date;
  try { editedDate = editedStudyDate(existing.date, date); }
  catch { return NextResponse.json({ message: "A data ou o horário do estudo é inválido." }, { status: 400 }); }
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.studySession.update({
      where: { id },
      data: {
        cycleEntryId: existing.scope === "SUBJECT" ? null : cycleEntryId,
        subjectId: selectedSubjectId,
        date: editedDate,
        questions,
        correct,
        wrong,
        percentage: questions > 0 ? (correct / questions) * 100 : 0,
        estimatedMinutes: estimatedMinutes ?? Math.round(questions * 1.5),
        activityType: activityType ?? existing.activityType,
        notes,
      },
    });
    await recalculateSubjectProgress(tx, session.user.id, guide.id, [existing.subjectId ?? "", result.subjectId ?? ""]);
    return result;
  });

  return NextResponse.json(updated, { status: 200 });
}

export async function DELETE(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ message: "Não autenticado" }, { status: 401 });
  }
  const guide = await getActiveStudyGuideForUser(session.user.id);
  if (!guide) {
    return NextResponse.json({ message: "Selecione um guia ativo" }, { status: 409 });
  }

  const payload = await request.json();
  const parsed = deleteSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ message: "Dados inválidos" }, { status: 400 });
  }

  const existing = await prisma.studySession.findFirst({
    where: { id: parsed.data.id, userId: session.user.id, studyGuideId: guide.id },
    select: { id: true, subjectId: true },
  });

  if (!existing) {
    return NextResponse.json({ message: "Registro não encontrado" }, { status: 404 });
  }

  if (await prisma.cycleProgramCompletion.count({ where: { sourceSessionId: existing.id } })) return NextResponse.json({ message: "Este registro comprova uma posição concluída do ciclo programado e foi preservado." }, { status: 409 });
  await prisma.$transaction(async (tx) => {
    await tx.studySession.delete({ where: { id: existing.id } });
    await recalculateSubjectProgress(tx, session.user.id, guide.id, [existing.subjectId ?? ""]);
  });

  return NextResponse.json({ ok: true, id: existing.id }, { status: 200 });
}
