import { ActiveStudySessionStatus, Prisma, StudyActivityType, StudySessionMode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { advanceWeightedState, selectCurrentCycleEntry, selectWeightedSubject, type CycleEngineSubject } from "@/lib/cycle-engine";
import { calculateElapsedSeconds } from "@/lib/study-timer";
import { advanceSubjectWeights, lockSubjectsForProgress, recalculateSubjectProgress } from "@/lib/subject-progress";
import { completeProgramItem, currentProgramItem, getCycleProgram, lockProgramGuide, programSuggestion, type LoadedProgram } from "@/lib/programmed-cycle-service";
import { programReviewIntervals } from "@/lib/programmed-cycle";
import { finishStudyDate, reviewCutoffForStudyDay } from "@/lib/study-date";
import { studyDayKey } from "@/lib/study-insights";

export type CycleSessionDTO = {
  id: string; mode: "CYCLE" | "AVULSO"; status: "ACTIVE" | "PAUSED" | "FINISHING" | "FINISHED" | "CANCELLED";
  version: number; startedAt: string; accumulatedSeconds: number; pausedAt: string | null;
  cycle: { entryId: string; position: number; round: number; totalRounds?: number } | null;
  discipline: { id: string; name: string; questionGoal: number };
  subject: { id: string; name: string; weight: number; averagePercentage: number; lastStudiedAt: string | null };
};

type Client = Prisma.TransactionClient | typeof prisma;
const openStates = [ActiveStudySessionStatus.ACTIVE, ActiveStudySessionStatus.PAUSED, ActiveStudySessionStatus.FINISHING];

export class CycleConflictError extends Error {
  constructor(message: string, public readonly code: string) { super(message); this.name = "CycleConflictError"; }
}

function toEngine(subject: { id: string; name: string; disciplineId: string; weight: number; sortOrder: number; progress: { currentWeight: number; passages: number; averagePercentage: number; lastStudiedAt: Date | null } | null }): CycleEngineSubject {
  return { id: subject.id, name: subject.name, disciplineId: subject.disciplineId, weight: subject.weight, sortOrder: subject.sortOrder, currentWeight: subject.progress?.currentWeight ?? 0, passages: subject.progress?.passages ?? 0, averagePercentage: subject.progress?.averagePercentage ?? 0, lastStudiedAt: subject.progress?.lastStudiedAt ?? null };
}

function elapsedSeconds(session: { accumulatedSeconds: number; status: ActiveStudySessionStatus; startedAt: Date; pausedAt: Date | null }) {
  return calculateElapsedSeconds(session);
}

export class CycleService {
  /** `loaded` evita reler a programação inteira quando a página já a carregou. */
  async getCurrent(userId: string, studyGuideId: string, loaded?: LoadedProgram | null) {
    const program = loaded === undefined ? await getCycleProgram(userId, studyGuideId) : loaded;
    if (program) {
      const state = await prisma.studyGuideCycleState.findUnique({ where: { studyGuideId } });
      const item = currentProgramItem(program, state?.currentOrderIndex ?? 1);
      return item ? programSuggestion(item, program) : null;
    }
    const [state, entries] = await Promise.all([
      prisma.studyGuideCycleState.upsert({ where: { studyGuideId }, create: { userId, studyGuideId }, update: {} }).catch(async (error) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          return prisma.studyGuideCycleState.findFirstOrThrow({ where: { studyGuideId, userId } });
        }
        throw error;
      }),
      prisma.cycleEntry.findMany({ where: { userId, studyGuideId, active: true }, include: { discipline: true, subject: { include: { discipline: true } } }, orderBy: { orderIndex: "asc" } }),
    ]);
    const eligibleEntries = entries.filter((item) => (item.discipline ?? item.subject?.discipline)?.active);
    const entry = selectCurrentCycleEntry(eligibleEntries, state.currentOrderIndex);
    const discipline = entry?.discipline ?? entry?.subject?.discipline;
    if (!entry || !discipline) return null;
    const subjects = await prisma.subject.findMany({ where: { userId, studyGuideId, disciplineId: discipline.id, active: true }, include: { progress: true }, orderBy: { sortOrder: "asc" } });
    const selected = selectWeightedSubject(subjects.map(toEngine));
    if (!selected) return null;
    return { entry: { id: entry.id, orderIndex: entry.orderIndex, discipline: { id: discipline.id, name: discipline.name, questionGoal: discipline.questionGoal } }, subject: { id: selected.id, name: selected.name, weight: selected.weight, sortOrder: selected.sortOrder, tecReference: subjects.find(subject => subject.id === selected.id)?.tecReference ?? null }, roundNumber: state.roundNumber };
  }

  async preview(userId: string, studyGuideId: string, count = 5, loaded?: LoadedProgram | null) {
    const program = loaded === undefined ? await getCycleProgram(userId, studyGuideId) : loaded;
    if (program) {
      if (program.status !== "ACTIVE") return [];
      const state = await prisma.studyGuideCycleState.findUnique({ where: { studyGuideId } });
      const current = currentProgramItem(program, state?.currentOrderIndex ?? 1);
      if (!current) return [];
      const remaining = program.items.filter(item => item.roundNumber === program.currentRound && (!item.completion || item.id === current.id));
      const start = remaining.findIndex(item => item.id === current.id);
      const ordered = [...remaining.slice(start), ...remaining.slice(0, start)];
      const future = program.items.filter(item => item.roundNumber > program.currentRound);
      return [...ordered, ...future].slice(0, count).map(item => ({ entryId: item.entryId, orderIndex: item.entry.orderIndex, roundNumber: item.roundNumber, plannedMinutes: item.plannedMinutes, discipline: { id: item.disciplineId, name: item.discipline.name, questionGoal: item.questionGoal }, subject: { id: item.subjectId, name: item.subject.name, weight: item.subject.weight } }));
    }
    const current = await this.getCurrent(userId, studyGuideId, program);
    if (!current) return [];
    const rawEntries = await prisma.cycleEntry.findMany({ where: { userId, studyGuideId, active: true }, include: { discipline: true, subject: { include: { discipline: true } } }, orderBy: { orderIndex: "asc" } });
    const entries = rawEntries
      .map((entry) => ({ ...entry, effectiveDiscipline: entry.discipline ?? entry.subject?.discipline ?? null }))
      .filter((entry) => entry.effectiveDiscipline?.active);
    const subjects = await prisma.subject.findMany({ where: { userId, studyGuideId, active: true }, include: { progress: true }, orderBy: { sortOrder: "asc" } });
    let virtual = subjects.map(toEngine); const lastByDiscipline = new Map<string, string>();
    const start = Math.max(0, entries.findIndex((entry) => entry.id === current.entry.id));
    return Array.from({ length: Math.min(count, entries.length) }, (_, offset) => {
      const entry = entries[(start + offset) % entries.length]; const discipline = entry.effectiveDiscipline; const candidates = virtual.filter((subject) => subject.disciplineId === discipline?.id);
      const chosen = selectWeightedSubject(candidates, discipline ? lastByDiscipline.get(discipline.id) : undefined);
      if (!chosen || !discipline) return null;
      const updated = new Map(advanceWeightedState(candidates, chosen.id).map((subject) => [subject.id, subject]));
      virtual = virtual.map((subject) => updated.get(subject.id) ?? subject); lastByDiscipline.set(discipline.id, chosen.id);
      return { entryId: entry.id, orderIndex: entry.orderIndex, roundNumber: current.roundNumber + Math.floor((start + offset) / entries.length), plannedMinutes: null, discipline: { id: discipline.id, name: discipline.name, questionGoal: discipline.questionGoal }, subject: { id: chosen.id, name: chosen.name, weight: chosen.weight } };
    }).filter((item): item is NonNullable<typeof item> => Boolean(item));
  }

  private async dto(client: Client, sessionId: string): Promise<CycleSessionDTO | null> {
    const value = await client.activeStudySession.findUnique({ where: { id: sessionId }, include: { discipline: true, subject: { include: { progress: true } }, cycleEntry: true, programItem: { include: { program: true } }, studyGuide: { include: { cycleState: true } } } });
    if (!value) return null;
    return { id: value.id, mode: value.mode, status: value.status, version: value.version, startedAt: value.startedAt.toISOString(), accumulatedSeconds: value.accumulatedSeconds, pausedAt: value.pausedAt?.toISOString() ?? null, cycle: value.mode === StudySessionMode.CYCLE && value.cycleEntry ? { entryId: value.cycleEntry.id, position: value.cycleEntry.orderIndex, round: value.programItem?.roundNumber ?? value.studyGuide.cycleState?.roundNumber ?? 1, ...(value.programItem ? { totalRounds: value.programItem.program.totalRounds } : {}) } : null, discipline: { id: value.discipline.id, name: value.discipline.name, questionGoal: value.programItem?.questionGoal ?? value.discipline.questionGoal }, subject: { id: value.subject.id, name: value.subject.name, weight: value.subject.weight, averagePercentage: value.subject.progress?.averagePercentage ?? 0, lastStudiedAt: value.subject.progress?.lastStudiedAt?.toISOString() ?? null } };
  }

  async getActive(userId: string, studyGuideId: string) {
    const active = await prisma.activeStudySession.findFirst({ where: { userId, studyGuideId, status: { in: openStates } }, orderBy: { updatedAt: "desc" }, select: { id: true } });
    return active ? this.dto(prisma, active.id) : null;
  }

  async start(userId: string, studyGuideId: string, input: { mode: "CYCLE" | "AVULSO"; disciplineId?: string; subjectId?: string; operationId?: string; timerRunning?: boolean; expectedProgramItemId?: string }) {
    const sessionId = await prisma.$transaction(async (tx) => {
      await lockProgramGuide(tx, userId, studyGuideId);
      if (input.operationId) {
        const processed = await tx.activeStudySession.findFirst({ where: { id: input.operationId, userId, studyGuideId }, select: { id: true } });
        if (processed) return processed.id;
      }
      const existing = await tx.activeStudySession.findFirst({ where: { userId, studyGuideId, status: { in: openStates } }, select: { id: true, programItemId: true } });
      if (existing) {
        if (input.expectedProgramItemId && input.expectedProgramItemId !== existing.programItemId) throw new CycleConflictError("Já existe uma sessão de outra posição ou volta. Seu estudo offline foi preservado para conferência.", "PROGRAM_ITEM_CHANGED");
        return existing.id;
      }
      let cycleEntryId: string | undefined; let programItemId: string | undefined; let disciplineId = input.disciplineId; let subjectId = input.subjectId;
      if (input.mode === "CYCLE") { const current = await this.currentInTransaction(tx, userId, studyGuideId); if (!current?.subject || !current.entry.discipline) throw new Error("Não há item elegível no ciclo. Confira se a programação foi concluída."); cycleEntryId = current.entry.id; disciplineId = current.entry.discipline.id; subjectId = current.subject.id; programItemId = current.programItemId;
        if (programItemId && (input.expectedProgramItemId && input.expectedProgramItemId !== programItemId || input.subjectId && input.subjectId !== subjectId || input.disciplineId && input.disciplineId !== disciplineId)) throw new CycleConflictError("A programação mudou desde o início offline. O estudo foi preservado para conferência.", "PROGRAM_ITEM_CHANGED");
      }
      if (!disciplineId || !subjectId) throw new Error("Disciplina e assunto são obrigatórios no estudo avulso.");
      const subject = await tx.subject.findFirst({ where: { id: subjectId, userId, studyGuideId, disciplineId, active: true } });
      if (!subject) throw new Error("O assunto não pertence à disciplina ou está inativo.");
      if (input.mode === "CYCLE" && !cycleEntryId) throw new Error("Crie ao menos uma posição de ciclo antes de registrar estudo.");
      const timerRunning = input.timerRunning ?? true;
      const active = await tx.activeStudySession.create({ data: { ...(input.operationId ? { id: input.operationId } : {}), userId, studyGuideId, cycleEntryId, programItemId, disciplineId, subjectId, mode: input.mode === "CYCLE" ? StudySessionMode.CYCLE : StudySessionMode.AVULSO, status: timerRunning ? ActiveStudySessionStatus.ACTIVE : ActiveStudySessionStatus.PAUSED, pausedAt: timerRunning ? new Date() : null } });
      return active.id;
    }, { timeout: 20_000 });
    // Load display relations after commit, without holding the guide lock or
    // spending the transaction budget on queries that do not affect creation.
    return this.dto(prisma, sessionId);
  }

  private async currentInTransaction(tx: Prisma.TransactionClient, userId: string, studyGuideId: string) {
    const program = await getCycleProgram(userId, studyGuideId, tx);
    if (program) {
      const state = await tx.studyGuideCycleState.findUnique({ where: { studyGuideId } });
      const item = currentProgramItem(program, state?.currentOrderIndex ?? 1);
      if (!item) return null;
      if (!item.entry.active || !item.discipline.active || !item.subject.active) throw new Error("Esta posição programada está pausada. Reative-a antes de continuar; ela não será pulada automaticamente.");
      return { entry: { ...item.entry, disciplineId: item.disciplineId, discipline: item.discipline }, subject: item.subject, programItemId: item.id };
    }
    const state = await tx.studyGuideCycleState.upsert({ where: { studyGuideId }, create: { userId, studyGuideId }, update: {} });
    const entries = await tx.cycleEntry.findMany({ where: { userId, studyGuideId, active: true }, include: { discipline: true, subject: { include: { discipline: true } } }, orderBy: { orderIndex: "asc" } });
    const eligibleEntries = entries.filter((value) => (value.discipline ?? value.subject?.discipline)?.active);
    const entry = selectCurrentCycleEntry(eligibleEntries, state.currentOrderIndex); const discipline = entry?.discipline ?? entry?.subject?.discipline; if (!entry || !discipline) return null;
    const subjects = await tx.subject.findMany({ where: { userId, studyGuideId, disciplineId: discipline.id, active: true }, include: { progress: true }, orderBy: { sortOrder: "asc" } });
    const selected = selectWeightedSubject(subjects.map(toEngine));
    return selected ? { entry: { ...entry, disciplineId: discipline.id, discipline }, subject: selected, programItemId: undefined } : null;
  }

  async pause(userId: string, studyGuideId: string, id: string, version: number) { return this.transition(userId, studyGuideId, id, version, ActiveStudySessionStatus.ACTIVE, ActiveStudySessionStatus.PAUSED); }
  async resume(userId: string, studyGuideId: string, id: string, version: number) { return this.transition(userId, studyGuideId, id, version, ActiveStudySessionStatus.PAUSED, ActiveStudySessionStatus.ACTIVE); }
  private async transition(userId: string, studyGuideId: string, id: string, version: number, expected: ActiveStudySessionStatus, next: ActiveStudySessionStatus) {
    const existing = await prisma.activeStudySession.findFirst({ where: { id, userId, studyGuideId } });
    if (!existing) throw new CycleConflictError("Sessão desatualizada ou alterada em outro dispositivo.", "SESSION_STATE_CHANGED");
    if (existing.status === next && existing.version === version + 1) return this.dto(prisma, id);
    if (existing.status !== expected) throw new CycleConflictError("Sessão desatualizada ou alterada em outro dispositivo.", "SESSION_STATE_CHANGED");
    const total = elapsedSeconds(existing); const result = await prisma.activeStudySession.updateMany({ where: { id, version, status: expected }, data: { status: next, accumulatedSeconds: total, pausedAt: next === ActiveStudySessionStatus.ACTIVE ? new Date() : null, version: { increment: 1 } } });
    if (result.count !== 1) throw new CycleConflictError("A sessão foi alterada em outro dispositivo.", "SESSION_VERSION_CHANGED"); return this.dto(prisma, id);
  }

  async cancel(userId: string, studyGuideId: string, id: string, version: number) {
    const existing = await prisma.activeStudySession.findFirst({ where: { id, userId, studyGuideId } });
    if (existing?.status === ActiveStudySessionStatus.CANCELLED && existing.version === version + 1) return { cancelled: true, idempotent: true };
    const result = await prisma.activeStudySession.updateMany({ where: { id, userId, studyGuideId, version, status: { in: [ActiveStudySessionStatus.ACTIVE, ActiveStudySessionStatus.PAUSED] } }, data: { status: ActiveStudySessionStatus.CANCELLED, cancelledAt: new Date(), version: { increment: 1 } } });
    if (!result.count) throw new CycleConflictError("Sessão desatualizada ou já encerrada.", "SESSION_VERSION_CHANGED"); return { cancelled: true };
  }

  async finish(userId: string, studyGuideId: string, id: string, version: number, input: { questions: number; correct: number; minutes?: number; notes?: string; activityType?: StudyActivityType; advanceCycle?: boolean; date?: Date; studyDay?: string; recordedAt?: Date }) {
    if (input.questions < 0 || input.correct > input.questions || input.correct < 0) throw new Error("Informe valores válidos para a atividade estudada.");
    const now = new Date();
    const recordedAt = input.recordedAt && input.recordedAt < now ? input.recordedAt : now;
    const sessionDate = input.studyDay ? finishStudyDate(input.studyDay, recordedAt) : input.date ?? now;
    const reviewedAt = input.studyDay ? reviewCutoffForStudyDay(input.studyDay, recordedAt) : sessionDate;
    // Remote database round trips can exceed Prisma's default five seconds.
    // Keep history, weights, reviews and cursor atomic, with a bounded budget.
    return prisma.$transaction(async (tx) => {
      let active = await tx.activeStudySession.findFirst({ where: { id, userId, studyGuideId } , include: { completedSession: true } });
      if (active?.programItemId) {
        await lockProgramGuide(tx, userId, studyGuideId);
        active = await tx.activeStudySession.findFirst({ where: { id, userId, studyGuideId }, include: { completedSession: true } });
      }
      if (!active) throw new Error("Sessão não encontrada.");
      if (active.completedSession) {
        const sameResult = active.completedSession.questions === input.questions && active.completedSession.correct === input.correct && (input.minutes === undefined || active.completedSession.estimatedMinutes === input.minutes) && (input.notes === undefined || active.completedSession.notes === input.notes) && (input.activityType === undefined || active.completedSession.activityType === input.activityType);
        const sameDay = input.studyDay === undefined || studyDayKey(active.completedSession.date) === input.studyDay;
        if (!sameResult || !sameDay) throw new CycleConflictError("Esta sessão já foi finalizada em outro dispositivo com dados diferentes.", "SESSION_FINISHED_WITH_DIFFERENT_DATA");
        return { sessionId: active.completedSession.id, idempotent: true };
      }
      if (!([ActiveStudySessionStatus.ACTIVE, ActiveStudySessionStatus.PAUSED] as ActiveStudySessionStatus[]).includes(active.status) || active.version !== version) throw new CycleConflictError("A sessão já foi processada ou possui uma versão mais recente.", "SESSION_VERSION_CHANGED");
      const locked = await tx.activeStudySession.updateMany({ where: { id, version, status: active.status }, data: { status: ActiveStudySessionStatus.FINISHING, version: { increment: 1 } } }); if (!locked.count) throw new CycleConflictError("Outra finalização venceu a concorrência.", "CONCURRENT_FINISH");
      const wrong = input.questions - input.correct; const minutes = input.minutes ?? Math.max(1, Math.round(elapsedSeconds(active) / 60));
      const shouldAdvance = active.mode === StudySessionMode.CYCLE && input.advanceCycle !== false;
      const cyclePosition = shouldAdvance && active.cycleEntryId ? (await tx.cycleEntry.findUnique({ where: { id: active.cycleEntryId }, select: { orderIndex: true } }))?.orderIndex : null;
      if (active.mode === StudySessionMode.CYCLE && !active.cycleEntryId) throw new Error("Sessão do ciclo sem posição válida.");
      const programmed = active.programItemId ? await tx.cycleProgramItem.findFirstOrThrow({ where: { id: active.programItemId, program: { userId, studyGuideId } }, include: { subject: true, discipline: true } }) : null;
      const created = await tx.studySession.create({ data: { userId, studyGuideId, cycleEntryId: active.mode === StudySessionMode.CYCLE ? active.cycleEntryId : null, subjectId: active.subjectId, scope: active.mode === StudySessionMode.CYCLE ? "CYCLE" : "SUBJECT", cyclePosition, ...(programmed ? { programItemId: programmed.id, cycleRound: programmed.roundNumber, subjectNameSnapshot: programmed.subject.name, disciplineNameSnapshot: programmed.discipline.name, tecReferenceSnapshot: JSON.stringify({ discipline: programmed.tecDiscipline, topic: programmed.tecTopic, url: programmed.tecUrl, status: programmed.tecStatus }) } : {}), date: sessionDate, questions: input.questions, correct: input.correct, wrong, percentage: input.questions ? (input.correct / input.questions) * 100 : 0, estimatedMinutes: minutes, activityType: input.activityType ?? StudyActivityType.QUESTIONS, notes: input.notes, activeStudySessionId: active.id } });
      const progressSubjectIds = shouldAdvance && !programmed
        ? (await tx.subject.findMany({ where: { userId, studyGuideId, disciplineId: active.disciplineId, active: true }, select: { id: true } })).map((subject) => subject.id)
        : [active.subjectId];
      await lockSubjectsForProgress(tx, userId, studyGuideId, [...progressSubjectIds, active.subjectId]);
      if (shouldAdvance && !programmed) {
        const subjects = await tx.subject.findMany({
          where: { userId, studyGuideId, disciplineId: active.disciplineId, active: true },
          select: { id: true, weight: true },
        });
        await advanceSubjectWeights(tx, userId, studyGuideId, subjects, active.subjectId);
      }
      // Derive totals once from history, including backdated sessions.
      await recalculateSubjectProgress(tx, userId, studyGuideId, [active.subjectId]);
      // Uma sessão pode quitar somente a primeira ocorrência vencida do assunto.
      const due = await tx.reviewSchedule.findFirst({
        where: { userId, studyGuideId, subjectId: active.subjectId, status: "PENDING", dueAt: { lte: reviewedAt } },
        orderBy: [{ dueAt: "asc" }, { id: "asc" }], select: { id: true, dueAt: true },
      });
      if (due) await tx.reviewSchedule.updateMany({
        where: { id: due.id, userId, studyGuideId, subjectId: active.subjectId, status: "PENDING", dueAt: due.dueAt },
        data: { status: "COMPLETED", completedAt: reviewedAt },
      });
      const pendingReviews = await tx.reviewSchedule.count({ where: { userId, studyGuideId, subjectId: active.subjectId, status: "PENDING" } });
      if (programmed || pendingReviews === 0) {
        const intervals = programmed ? programReviewIntervals(input.questions, input.correct) : [1, 7, 30];
        if (intervals.length) await tx.reviewSchedule.createMany({ data: intervals.map((intervalDays) => ({ userId, studyGuideId, subjectId: active.subjectId, sourceSessionId: created.id, intervalDays, dueAt: new Date(sessionDate.getTime() + intervalDays * 86_400_000) })) });
      }
      if (shouldAdvance) {
        if (programmed) await completeProgramItem(tx, userId, studyGuideId, programmed.id, created.id);
        else await this.advanceCursor(tx, userId, studyGuideId, active.cycleEntryId!);
      }
      await tx.activeStudySession.update({ where: { id }, data: { status: ActiveStudySessionStatus.FINISHED, completedAt: new Date(), accumulatedSeconds: Math.max(active.accumulatedSeconds, minutes * 60), pausedAt: null, version: { increment: 1 } } });
      return { sessionId: created.id, idempotent: false };
    }, { timeout: 20_000 });
  }

  private async advanceCursor(tx: Prisma.TransactionClient, userId: string, studyGuideId: string, entryId: string) {
    const [entry, state, last] = await Promise.all([tx.cycleEntry.findUnique({ where: { id: entryId }, select: { orderIndex: true } }), tx.studyGuideCycleState.findUnique({ where: { studyGuideId } }), tx.cycleEntry.findFirst({ where: { userId, studyGuideId, active: true }, orderBy: { orderIndex: "desc" }, select: { orderIndex: true } })]);
    if (!entry || !state) throw new Error("Estado do ciclo não encontrado."); const wrap = entry.orderIndex >= (last?.orderIndex ?? entry.orderIndex); const updated = await tx.studyGuideCycleState.updateMany({ where: { id: state.id, version: state.version }, data: { currentOrderIndex: wrap ? 1 : entry.orderIndex + 1, ...(wrap ? { roundNumber: { increment: 1 } } : {}), version: { increment: 1 } } }); if (!updated.count) throw new CycleConflictError("O cursor do ciclo foi alterado em outro dispositivo.", "CYCLE_VERSION_CHANGED");
  }
}

export const cycleService = new CycleService();
