import { Prisma, type VerticalSyllabusItem } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCycleProgram } from "@/lib/programmed-cycle-service";
import {
  coverageSchema, cycleTargetKey, linkSchema, type CycleTarget, type SyllabusItem, type SyllabusMetadata,
} from "@/lib/vertical-syllabus";

export function metadataData({ examDate, studyGuideId, ...metadata }: SyllabusMetadata) {
  return { ...metadata, examDate: examDate ? new Date(examDate) : null, studyGuideId: studyGuideId || null };
}

export function serializeItem({ syllabusId: _syllabusId, manualOrder: _manualOrder, manualLinks, coverage, proposalKind, ...item }: VerticalSyllabusItem): SyllabusItem {
  void _syllabusId;
  void _manualOrder;
  return {
    ...item,
    manualLinks: linkSchema.array().safeParse(manualLinks).data ?? null,
    coverage: coverageSchema.safeParse(coverage).data ?? null,
    proposalKind: proposalKind === "POSITION" || proposalKind === "SESSION" ? proposalKind : "",
  };
}

export function itemData({ manualLinks, ...item }: SyllabusItem, manualOrder: number) {
  return { ...item, manualOrder, manualLinks: manualLinks ?? Prisma.DbNull };
}

export function ownedGuide(userId: string, id: string) {
  return prisma.studyGuide.findFirst({ where: { userId, id }, select: { id: true, name: true } });
}

export async function getCycleTargets(userId: string, studyGuideId: string): Promise<CycleTarget[]> {
  const [program, aggregates] = await Promise.all([
    getCycleProgram(userId, studyGuideId),
    prisma.studySession.groupBy({
      by: ["subjectId"],
      where: { userId, studyGuideId, subjectId: { not: null } },
      _count: { _all: true },
      _sum: { questions: true, correct: true },
    }),
  ]);
  const aggregatesBySubject = new Map(aggregates.map(aggregate => [aggregate.subjectId, aggregate]));
  const targets = new Map<string, CycleTarget>();
  const add = (entryId: string, position: number, discipline: string, subjectId: string, topic: string, round?: number) => {
    const key = cycleTargetKey(entryId, subjectId);
    const existing = targets.get(key);
    if (existing) {
      if (round !== undefined) existing.rounds.push(round);
      return;
    }
    const aggregate = aggregatesBySubject.get(subjectId);
    targets.set(key, {
      key, entryId, position, discipline, subjectId, topic, rounds: round === undefined ? [] : [round],
      sessions: aggregate?._count._all ?? 0,
      questions: aggregate?._sum.questions ?? 0,
      correct: aggregate?._sum.correct ?? 0,
    });
  };

  if (program) {
    for (const item of program.items) {
      if (!item.entry.active) continue;
      add(item.entryId, item.entry.orderIndex, item.discipline.name, item.subjectId, item.subject.name, item.roundNumber);
    }
  } else {
    const [entries, subjects] = await Promise.all([
      prisma.cycleEntry.findMany({
        where: { userId, studyGuideId, active: true },
        include: { discipline: true, subject: { include: { discipline: true } } },
      }),
      prisma.subject.findMany({
        where: { userId, studyGuideId, active: true, discipline: { active: true } },
        select: { id: true, name: true, disciplineId: true },
      }),
    ]);
    const byDiscipline = new Map<string, typeof subjects>();
    for (const subject of subjects) {
      const list = byDiscipline.get(subject.disciplineId) ?? [];
      list.push(subject);
      byDiscipline.set(subject.disciplineId, list);
    }
    for (const entry of entries) {
      const discipline = entry.discipline ?? entry.subject?.discipline;
      if (!discipline?.active) continue;
      for (const subject of byDiscipline.get(discipline.id) ?? []) {
        add(entry.id, entry.orderIndex, discipline.name, subject.id, subject.name);
      }
    }
  }
  return [...targets.values()].sort((a, b) => a.position - b.position || a.topic.localeCompare(b.topic, "pt-BR"));
}
