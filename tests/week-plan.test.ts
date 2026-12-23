import assert from "node:assert/strict";
import test from "node:test";
import { buildWeekPlan } from "../src/lib/week-plan";

const preview = Array.from({ length: 30 }, (_, index) => ({
  entryId: `p${index}`, orderIndex: index + 1, roundNumber: 1, plannedMinutes: 60,
  discipline: { name: "Redes", questionGoal: 20 }, subject: { name: `Assunto ${index + 1}` },
}));
const base = {
  todayKey: "2026-12-23", done: [], preview, studyWeekdays: [1, 2, 3, 4, 6],
  minutesFor: () => 120, dailyQuestions: 60, defaultMinutes: 60,
};

test("dias de folga não recebem sugestões", () => {
  const week = buildWeekPlan(base);
  assert.deepEqual(week.map(day => day.planned.length), [0, 0, 2, 2, 0, 2, 0]);
  assert.deepEqual(week.map(day => day.rest), [false, false, false, false, true, false, true]);
});

test("a sugestão respeita o tempo do dia e segue a ordem do ciclo", () => {
  const week = buildWeekPlan(base);
  assert.deepEqual(week.flatMap(day => day.planned.map(item => item.position)), [1, 2, 3, 4, 5, 6]);
  assert.equal(buildWeekPlan({ ...base, minutesFor: () => 0 })[3].planned.length, 3);
});

test("a meta de questões também encerra o dia", () => {
  assert.equal(buildWeekPlan({ ...base, minutesFor: () => 600, dailyQuestions: 40 })[3].planned.length, 2);
});

test("o que já foi feito hoje ocupa o dia, e a posição atual continua visível", () => {
  const done = [{ id: "a", date: "2026-12-23", discipline: "Redes", subject: "A", questions: 40, correct: 30, minutes: 90 }];
  const today = buildWeekPlan({ ...base, done })[2];
  assert.equal(today.questions, 40);
  assert.deepEqual(today.planned.map(item => [item.position, item.now]), [[1, true]]);
});

test("posição maior que o tempo do dia ainda aparece sozinha", () => {
  assert.equal(buildWeekPlan({ ...base, minutesFor: () => 30 })[3].planned.length, 1);
});

test("sem ciclo, a semana fica vazia", () => {
  assert.equal(buildWeekPlan({ ...base, preview: [] }).flatMap(day => day.planned).length, 0);
});
