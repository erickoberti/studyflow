import { studyWeek } from "./study-insights";

export type PlannedStudy = {
  key: string; position: number; round: number; discipline: string; subject: string;
  questions: number; minutes: number; now: boolean;
};
export type DoneStudy = {
  id: string; discipline: string; subject: string; questions: number; correct: number; minutes: number;
};
export type WeekDay = {
  date: string; today: boolean; future: boolean; rest: boolean;
  done: DoneStudy[]; planned: PlannedStudy[]; questions: number; plannedQuestions: number;
};
type Preview = {
  entryId: string; orderIndex: number; roundNumber: number; plannedMinutes?: number | null;
  discipline: { name: string; questionGoal: number }; subject: { name: string };
};
type Input = {
  todayKey: string;
  done: (DoneStudy & { date: string })[];
  preview: Preview[];
  /** Dias de estudo, 1 = segunda. Os demais são folga e não recebem sugestões. */
  studyWeekdays: number[];
  /** Tempo planejado por dia da semana; 0 significa sem limite de tempo. */
  minutesFor: (weekday: number) => number;
  dailyQuestions: number;
  defaultMinutes: number;
};

/**
 * Distribui as próximas posições do ciclo pelos dias que restam na semana. É só leitura.
 * Um dia recebe posições até atingir a meta de questões, sem passar do tempo planejado.
 * Hoje sempre mostra a posição atual, e cada dia de estudo recebe ao menos uma.
 */
export function buildWeekPlan(input: Input): WeekDay[] {
  let cursor = 0;
  return studyWeek([], input.todayKey).map(({ date, today, future }, index) => {
    const weekday = index + 1;
    const rest = !input.studyWeekdays.includes(weekday);
    const done = input.done.filter(item => item.date === date);
    const questions = done.reduce((sum, item) => sum + item.questions, 0);
    const planned: PlannedStudy[] = [];
    if (today || future && !rest) {
      const limit = input.minutesFor(weekday);
      let load = questions;
      let minutes = done.reduce((sum, item) => sum + item.minutes, 0);
      while (cursor < input.preview.length) {
        const next = input.preview[cursor];
        const size = next.plannedMinutes ?? input.defaultMinutes;
        const full = rest || load >= input.dailyQuestions || limit > 0 && minutes + size > limit;
        if (planned.length && full) break;
        planned.push({
          key: `${next.roundNumber}-${next.entryId}`, position: next.orderIndex, round: next.roundNumber,
          discipline: next.discipline.name, subject: next.subject.name,
          questions: next.discipline.questionGoal, minutes: size, now: cursor === 0,
        });
        cursor += 1;
        load += next.discipline.questionGoal;
        minutes += size;
      }
    }
    return { date, today, future, rest, done, planned, questions, plannedQuestions: planned.reduce((sum, item) => sum + item.questions, 0) };
  });
}
