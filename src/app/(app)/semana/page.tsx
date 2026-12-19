import Link from "next/link";
import { ArrowRight, Repeat2 } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireActiveStudyGuide } from "@/lib/study-guide";
import { getStudyGuideSettings } from "@/lib/study-guide-settings";
import { dayKeyInTimeZone, shiftDayKey } from "@/lib/daily-goals";
import { cycleService } from "@/lib/cycle-service";
import { prisma } from "@/lib/prisma";
import { monday } from "./metrics";
import { Week } from "./week";
import s from "./insights.module.css";

export default async function SemanaPage() {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const scope = { userId: user.id, studyGuideId: guide.id };
  const schedule = await prisma.dailyGoalSettings.findFirst({
    where: scope, select: { timeZone: true, activeWeekdays: true, plannedRestWeekdays: true },
  }) ?? { timeZone: "America/Sao_Paulo", activeWeekdays: [1, 2, 3, 4, 5, 6], plannedRestWeekdays: [] as number[] };
  const today = dayKeyInTimeZone(new Date(), schedule.timeZone);
  const start = shiftDayKey(monday(today), -14);
  const [settings, preview, sessions] = await Promise.all([
    getStudyGuideSettings(user.id, guide.id),
    cycleService.preview(user.id, guide.id, 3),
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
  ]);
  const rows = sessions.map(item => ({
    id: item.id, date: dayKeyInTimeZone(item.date, schedule.timeZone),
    correct: item.correct, questions: item.questions, estimatedMinutes: item.estimatedMinutes,
    name: item.scope === "GENERAL" ? "Revisão geral" : [
      item.disciplineNameSnapshot ?? item.subject?.discipline.name ?? item.cycleEntry?.discipline?.name,
      item.subjectNameSnapshot ?? item.subject?.name ?? item.cycleEntry?.subject?.name,
    ].filter(Boolean).join(" · ") || "Sessão de estudo",
  })).filter(item => item.date <= today && item.date >= start);

  return <div className={s.screen}>
    <Week today={today} sessions={rows}
      active={schedule.activeWeekdays.filter(day => !schedule.plannedRestWeekdays.includes(day))}
      goal={settings.weeklyQuestionsGoal} daily={settings.dailyQuestionsGoal} target={settings.targetPercentage}>
      <section className={s.paper}>
        <div className={s.row}><h2>Agora e a seguir</h2><Link href="/ciclo"><Repeat2 size={15}/> Ciclo</Link></div>
        {preview.map(item => <div className={s.item} key={item.roundNumber + "-" + item.entryId}>
          <span className={s.badge}>{String(item.orderIndex).padStart(2, "0")}</span>
          <div><b>{item.discipline.name}</b><small>Volta {item.roundNumber} · {item.subject.name}</small></div>
        </div>)}
        {preview.length ? <Link href="/registro">Ir para a sessão <ArrowRight size={15}/></Link> : <p>Sem posições pendentes no ciclo.</p>}
      </section>
    </Week>
  </div>;
}
