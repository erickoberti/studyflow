import type { Prisma } from "@prisma/client";
import { recalculateSubjectProgress } from "@/lib/subject-progress";
import { parseSaoPauloStudyDate } from "@/lib/study-date";
export { formatSaoPauloStudyInput, parseSaoPauloStudyDate, STUDY_TIME_ZONE } from "@/lib/study-date";

export type StandaloneStudyInput = {
  userId: string;
  studyGuideId: string;
  disciplineId: string;
  subjectId: string;
  reviewId?: string;
  date: string;
  time: string;
  correct: number;
  wrong: number;
  estimatedMinutes: number;
  activityType?: "QUESTIONS" | "CLASS" | "READING" | "PDF_READING" | "REVIEW";
  difficulty: "Fácil" | "Média" | "Difícil";
  notes?: string | null;
};

export type GeneralReviewInput = {
  userId: string;
  studyGuideId: string;
  date: string;
  time: string;
  correct: number;
  wrong: number;
  estimatedMinutes: number;
  difficulty: "Fácil" | "Média" | "Difícil";
  notes?: string | null;
};

export function formatStandaloneNotes(difficulty: StandaloneStudyInput["difficulty"], notes?: string | null) {
  const detail = notes?.trim();
  return detail ? `[${difficulty}] ${detail}` : `[${difficulty}]`;
}

export async function createStandaloneStudySession(
  tx: Prisma.TransactionClient,
  input: StandaloneStudyInput,
  now = new Date(),
) {
  const questions = input.correct + input.wrong;
  const activityType = input.reviewId !== undefined ? "REVIEW" : input.activityType ?? "QUESTIONS";
  if (activityType === "QUESTIONS" && questions <= 0) throw new Error("Informe ao menos um acerto ou erro.");
  if (input.correct < 0 || input.wrong < 0) throw new Error("Acertos e erros não podem ser negativos.");
  if (!Number.isInteger(input.estimatedMinutes) || input.estimatedMinutes <= 0) throw new Error("Informe uma duração válida em minutos.");

  const [guide, discipline, subject] = await Promise.all([
    tx.studyGuide.findFirst({ where: { id: input.studyGuideId, userId: input.userId }, select: { id: true } }),
    tx.discipline.findFirst({ where: { id: input.disciplineId, userId: input.userId, studyGuideId: input.studyGuideId, active: true }, select: { id: true } }),
    tx.subject.findFirst({ where: { id: input.subjectId, userId: input.userId, studyGuideId: input.studyGuideId, disciplineId: input.disciplineId, active: true }, select: { id: true } }),
  ]);
  if (!guide) throw new Error("Guia inválido ou sem acesso.");
  if (!discipline) throw new Error("Selecione uma disciplina ativa deste guia.");
  if (!subject) throw new Error("O assunto não pertence à disciplina selecionada ou está inativo.");

  const sessionDate = parseSaoPauloStudyDate(input.date, input.time, now);
  if (input.reviewId !== undefined) {
    // A transação que cria o estudo também reserva a ocorrência. Uma segunda
    // tentativa não pode encerrar outro intervalo nem duplicar a sessão.
    const { count } = await tx.reviewSchedule.updateMany({
      where: {
        id: input.reviewId, userId: input.userId, studyGuideId: input.studyGuideId,
        subjectId: subject.id, status: "PENDING",
      },
      data: { status: "COMPLETED", completedAt: sessionDate },
    });
    if (count !== 1) {
      throw new Error("A revisão já foi atendida ou está indisponível neste guia. Confira o histórico antes de registrar outra sessão.");
    }
  }
  const created = await tx.studySession.create({
    data: {
      userId: input.userId,
      studyGuideId: input.studyGuideId,
      cycleEntryId: null,
      subjectId: subject.id,
      scope: "SUBJECT",
      cyclePosition: null,
      cycleRound: null,
      date: sessionDate,
      questions,
      correct: input.correct,
      wrong: input.wrong,
      percentage: questions ? (input.correct / questions) * 100 : 0,
      estimatedMinutes: input.estimatedMinutes,
      activityType,
      notes: formatStandaloneNotes(input.difficulty, input.notes),
    },
    include: { subject: { include: { discipline: true } } },
  });
  await recalculateSubjectProgress(tx, input.userId, input.studyGuideId, [subject.id]);
  return created;
}

export async function createGeneralReviewSession(
  tx: Prisma.TransactionClient,
  input: GeneralReviewInput,
  now = new Date(),
) {
  const questions = input.correct + input.wrong;
  if (questions <= 0) throw new Error("Informe ao menos um acerto ou erro.");
  if (input.correct < 0 || input.wrong < 0) throw new Error("Acertos e erros não podem ser negativos.");
  if (!Number.isInteger(input.correct) || !Number.isInteger(input.wrong)) throw new Error("Acertos e erros devem ser números inteiros.");
  if (!Number.isInteger(input.estimatedMinutes) || input.estimatedMinutes <= 0) throw new Error("Informe uma duração válida em minutos.");

  const guide = await tx.studyGuide.findFirst({
    where: { id: input.studyGuideId, userId: input.userId },
    select: { id: true },
  });
  if (!guide) throw new Error("Guia inválido ou sem acesso.");

  const sessionDate = parseSaoPauloStudyDate(input.date, input.time, now);
  return tx.studySession.create({
    data: {
      userId: input.userId,
      studyGuideId: input.studyGuideId,
      cycleEntryId: null,
      subjectId: null,
      scope: "GENERAL",
      cyclePosition: null,
      cycleRound: null,
      date: sessionDate,
      questions,
      correct: input.correct,
      wrong: input.wrong,
      percentage: input.correct / questions * 100,
      estimatedMinutes: input.estimatedMinutes,
      activityType: "REVIEW",
      notes: formatStandaloneNotes(input.difficulty, input.notes),
    },
  });
}
