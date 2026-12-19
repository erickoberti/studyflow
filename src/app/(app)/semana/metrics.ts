import { shiftDayKey, weekdayFromDayKey } from "@/lib/daily-goals";

export type Score = { questions: number; correct: number; estimatedMinutes: number };
export const days = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
export const shortDate = (date: string) => date.slice(-2) + "/" + date.slice(5, 7);
export const monday = (date: string) => shiftDayKey(date, 1 - weekdayFromDayKey(date));
export const numeric = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
export const percent = (correct: number, questions: number) => questions ? numeric(100 * correct / questions) + "%" : "—";
export const hours = (minutes: number) => minutes >= 60 ? Math.floor(minutes / 60) + "h" + String(minutes % 60).padStart(2, "0") : minutes + " min";

export function sum(rows: Score[]) {
  const totals = { questions: 0, correct: 0, estimatedMinutes: 0 };
  for (const row of rows) {
    totals.questions += row.questions;
    totals.correct += row.correct;
    totals.estimatedMinutes += row.estimatedMinutes;
  }
  return totals;
}

export function compare(current: Score, previous: Score) {
  if (!current.questions || !previous.questions) return "Sem base para comparar";
  const delta = 100 * (current.correct / current.questions - previous.correct / previous.questions);
  return delta.toLocaleString("pt-BR", { maximumFractionDigits: 1, signDisplay: "exceptZero" }) + " p.p.";
}

// Primeiro instante do dia local, inclusive quando muda o horário de verão.
export function startOfLocalDay(day: string, timeZone: string) {
  const format = new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const utc = Date.parse(day + "T00:00:00Z");
  let lo = utc - 86400000;
  let hi = utc + 86400000;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (format.format(mid) < day) lo = mid;
    else hi = mid;
  }
  return new Date(hi);
}
