import { prisma } from "@/lib/prisma";
import { dayKeyInTimeZone, shiftDayKey, targetsForWeekday, weekdayFromDayKey } from "@/lib/daily-goals";
import { buildWeekPlan } from "@/lib/week-plan";

type Schedule = Parameters<typeof targetsForWeekday>[0] & { timeZone: string; plannedRestWeekdays: number[] };

/** Mais que o suficiente para preencher uma semana; a programação já está em memória. */
export const WEEK_PREVIEW_SIZE = 40;

export async function getWeekPlan({ scope, todayKey, schedule, settings, preview }: {
  scope: { userId: string; studyGuideId: string };
  todayKey: string;
  schedule: Schedule;
  settings: { dailyQuestionsGoal: number; sessionMinutes: number };
  preview: Parameters<typeof buildWeekPlan>[0]["preview"];
}) {
  const monday = shiftDayKey(todayKey, 1 - weekdayFromDayKey(todayKey));
  const sessions = await prisma.studySession.findMany({
    // Margem de um dia: o agrupamento usa o fuso do guia.
    where: { ...scope, date: { gte: new Date(shiftDayKey(monday, -1)) } },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    select: {
      id: true, date: true, questions: true, correct: true, estimatedMinutes: true, scope: true,
      disciplineNameSnapshot: true, subjectNameSnapshot: true,
      subject: { select: { name: true, discipline: { select: { name: true } } } },
      cycleEntry: { select: { discipline: { select: { name: true } } } },
    },
  });
  return buildWeekPlan({
    todayKey, preview,
    done: sessions.map(item => ({
      id: item.id, date: dayKeyInTimeZone(item.date, schedule.timeZone),
      discipline: item.scope === "GENERAL" ? "Revisão geral" : item.disciplineNameSnapshot ?? item.subject?.discipline.name ?? item.cycleEntry?.discipline?.name ?? "Matéria anterior",
      subject: item.scope === "GENERAL" ? "Todas as matérias" : item.subjectNameSnapshot ?? item.subject?.name ?? "Sessão registrada",
      questions: item.questions, correct: item.correct, minutes: item.estimatedMinutes,
    })),
    studyWeekdays: schedule.activeWeekdays.filter(day => !schedule.plannedRestWeekdays.includes(day)),
    minutesFor: weekday => targetsForWeekday(schedule, weekday).target.minutes,
    dailyQuestions: settings.dailyQuestionsGoal,
    defaultMinutes: settings.sessionMinutes,
  });
}
