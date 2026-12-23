import Link from "next/link";
import { ArrowRight, Repeat2 } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireActiveStudyGuide } from "@/lib/study-guide";
import { getStudyGuideSettings } from "@/lib/study-guide-settings";
import { ensureDailyGoalSettings } from "@/lib/daily-goals-service";
import { dayKeyInTimeZone, shiftDayKey } from "@/lib/daily-goals";
import { getCycleProgram } from "@/lib/programmed-cycle-service";
import { getWeekPlan, WEEK_PREVIEW_SIZE } from "@/lib/week-plan-service";
import { cycleService } from "@/lib/cycle-service";
import { prisma } from "@/lib/prisma";
import { monday } from "./metrics";
import { Planner } from "./planner";
import { Week } from "./week";
import planner from "./planner.module.css";
import s from "./insights.module.css";

export default async function SemanaPage() {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const scope = { userId: user.id, studyGuideId: guide.id };
  const [schedule, program] = await Promise.all([ensureDailyGoalSettings(user.id, guide.id), getCycleProgram(user.id, guide.id)]);
  const today = dayKeyInTimeZone(new Date(), schedule.timeZone);
  const start = shiftDayKey(monday(today), -14);
  // O calendário volta até dois meses.
  const [year, month] = today.split("-").map(Number);
  const calendarStart = new Date(Date.UTC(year, month - 3, 1));
  const [settings, preview, sessions, history, results] = await Promise.all([
    getStudyGuideSettings(user.id, guide.id),
    cycleService.preview(user.id, guide.id, WEEK_PREVIEW_SIZE, program),
    prisma.studySession.findMany({
      where: { ...scope, date: { gte: new Date(shiftDayKey(start, -1)) } },
      select: {
        id: true, date: true, correct: true, questions: true, estimatedMinutes: true, scope: true,
        subjectNameSnapshot: true, disciplineNameSnapshot: true,
        subject: { select: { name: true, discipline: { select: { name: true } } } },
        cycleEntry: { select: { subject: { select: { name: true } }, discipline: { select: { name: true } } } },
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
    prisma.studySession.findMany({ where: { ...scope, date: { gte: calendarStart }, questions: { gt: 0 } }, select: { date: true, questions: true } }),
    prisma.studySession.groupBy({ by: ["subjectId"], where: { ...scope, subjectId: { not: null }, questions: { gt: 0 } }, _sum: { questions: true, correct: true } }),
  ]);
  const [plan, subjects] = await Promise.all([
    getWeekPlan({ scope, todayKey: today, schedule, settings, preview }),
    prisma.subject.findMany({ where: { ...scope, id: { in: results.map(item => item.subjectId!) } }, select: { id: true, discipline: { select: { name: true } } } }),
  ]);
  const totals: Record<string, number> = {};
  for (const item of history) {
    const key = dayKeyInTimeZone(item.date, schedule.timeZone);
    totals[key] = (totals[key] ?? 0) + item.questions;
  }
  const disciplineOf = new Map(subjects.map(item => [item.id, item.discipline.name]));
  const scores = new Map<string, { questions: number; correct: number }>();
  for (const item of results) {
    const name = disciplineOf.get(item.subjectId!);
    if (!name) continue;
    const score = scores.get(name) ?? { questions: 0, correct: 0 };
    scores.set(name, { questions: score.questions + (item._sum.questions ?? 0), correct: score.correct + (item._sum.correct ?? 0) });
  }
  const averages = Object.fromEntries([...scores].map(([name, score]) => [name, Math.round(score.correct / score.questions * 100)]));
  const rows = sessions.map(item => ({
    id: item.id, date: dayKeyInTimeZone(item.date, schedule.timeZone),
    correct: item.correct, questions: item.questions, estimatedMinutes: item.estimatedMinutes,
    name: item.scope === "GENERAL" ? "Revisão geral" : [
      item.disciplineNameSnapshot ?? item.subject?.discipline.name ?? item.cycleEntry?.discipline?.name,
      item.subjectNameSnapshot ?? item.subject?.name ?? item.cycleEntry?.subject?.name,
    ].filter(Boolean).join(" · ") || "Sessão de estudo",
  })).filter(item => item.date <= today && item.date >= start);

  return <div className={planner.screen}>
    <Planner week={plan} goal={settings.dailyQuestionsGoal} weeklyGoal={settings.weeklyQuestionsGoal} todayKey={today}
      totals={totals} averages={averages} examKey={settings.examDate ? dayKeyInTimeZone(settings.examDate, schedule.timeZone) : null}>
    <div className={s.screen}><Week today={today} sessions={rows}
      active={schedule.activeWeekdays.filter(day => !schedule.plannedRestWeekdays.includes(day))}
      goal={settings.weeklyQuestionsGoal} daily={settings.dailyQuestionsGoal} target={settings.targetPercentage}>
      <section className={s.paper}>
        <div className={s.row}><h2>Agora e a seguir</h2><Link href="/ciclo"><Repeat2 size={15}/> Ciclo</Link></div>
        {preview.slice(0, 3).map(item => <div className={s.item} key={item.roundNumber + "-" + item.entryId}>
          <span className={s.badge}>{String(item.orderIndex).padStart(2, "0")}</span>
          <div><b>{item.discipline.name}</b><small>Volta {item.roundNumber} · {item.subject.name}</small></div>
        </div>)}
        {preview.length ? <Link href="/registro">Ir para a sessão <ArrowRight size={15}/></Link> : <p>Sem posições pendentes no ciclo.</p>}
      </section>
    </Week></div>
    </Planner>
  </div>;
}
