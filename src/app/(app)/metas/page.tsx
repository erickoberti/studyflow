import { Entry, Jump, Meter, PageTitle, PanelTitle } from "@/components/horizon-resources";
import ui from "@/components/horizon-resources.module.css";
import { getStudyGuideSettings } from "@/lib/study-guide-settings";
import { dayKeyInTimeZone } from "@/lib/daily-goals";
import { prisma } from "@/lib/prisma";
import shell from "@/components/official-shell.module.css";
import visual from "@/components/resource-screens.module.css";
import { ArrowDownRight, ArrowUpRight, MessageSquareText, Minus } from "lucide-react";
import { statusLabel } from "@/components/daily-goals-card";
import { WeeklyTimePlan } from "@/components/weekly-study-time";
import { GoalSettingsButton, GoalSettingsForm, ReflectionForm } from "@/components/goal-forms";
import { requireUser } from "@/lib/auth";
import { getDailyGoalsData } from "@/lib/daily-goals-service";
import { requireActiveStudyGuide } from "@/lib/study-guide";

export default async function GoalsPage() {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const data = await getDailyGoalsData(user.id, guide.id);
  const RhythmIcon = data.rhythm.direction === "increasing" ? ArrowUpRight : data.rhythm.direction === "decreasing" ? ArrowDownRight : Minus;
  const rhythmLabel = data.rhythm.direction === "increasing" ? "Ritmo aumentando" : data.rhythm.direction === "decreasing" ? "Ritmo diminuindo" : "Ritmo estável";
  const weekStart = data.studyTime.days[0].date;
  const [settings, sessions] = await Promise.all([
    getStudyGuideSettings(user.id, guide.id),
    prisma.studySession.findMany({
      where: { userId: user.id, studyGuideId: guide.id, date: { gte: new Date(Date.parse(weekStart) - 86400000) } },
      select: { date: true, correct: true },
    }),
  ]);
  const correct = sessions.reduce((sum, session) => {
    const day = dayKeyInTimeZone(session.date, data.settings.timeZone);
    return day >= weekStart && day <= data.today.dayKey ? sum + session.correct : sum;
  }, 0);
  const date = new Date(data.today.dayKey).toLocaleDateString("pt-BR", { weekday:"long", day:"numeric", month:"long", timeZone:"UTC" });
  const { today, plan } = data;

  return <div className={`${shell.screen} ${visual.page} ${visual.goals} ${ui.screen} ${ui.stack}`}>
    <PageTitle action={<GoalSettingsButton />}>Metas</PageTitle>
    <section className={ui.panel}>
      <PanelTitle action={<Jump href="/semana">Semana</Jump>}>{date[0].toUpperCase() + date.slice(1)}</PanelTitle>
      <Goal title="Questões hoje" value={today.questions} max={today.plannedRest ? 0 : settings.dailyQuestionsGoal} unit="questões" />
      <Goal title="Questões na semana" value={plan.questionsThisWeek} max={plan.weeklyQuestions} unit="questões" />
      {plan.questionsThisWeek ? <Goal title="Acerto semanal" value={Math.round(correct * 100 / plan.questionsThisWeek)} max={settings.targetPercentage} unit="%" />
        : <p className={ui.caption + " mt-4"}>Meta de acerto de {settings.targetPercentage}%</p>}
      <Goal title="Tempo de estudo hoje" value={today.minutes} max={today.plannedRest ? 0 : plan.dailyMinutes} unit="min" />
    </section>
    <section className={ui.panel + " " + ui.stack}>
      <PanelTitle action={<Jump href="/configuracoes#preferencias">Metas de questões</Jump>}>Dias de estudo</PanelTitle>
      <div className={ui.days}>{data.studyTime.days.map((day, index) => <span key={day.date} data-active={day.plannedMinutes !== null}
        title={day.plannedMinutes === null ? "Descanso" : day.plannedMinutes + " min"}>{["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"][index]}</span>)}</div>
      <p className={ui.caption}>{data.settings.activeWeekdays.length} dias de estudo · {statusLabel[today.status]} hoje · {plan.reviewsDue} revisões disponíveis</p>
    </section>
    <details id="ajustar-plano" className={ui.panel + " scroll-mt-28"}>
      <summary className="font-semibold">Ajustar meu plano</summary>
      <div className="pt-4"><GoalSettingsForm data={data} /></div>
    </details>
    <details className={ui.panel}>
      <summary className={ui.heading}><span className={ui.actions}><MessageSquareText size={16}/><strong>Nota do dia</strong></span><span className={ui.link}>{data.reflection ? "Editar" : "Adicionar"}</span></summary>
      <div className="pt-4"><ReflectionForm data={data} /></div>
    </details>
    <WeeklyTimePlan week={data.studyTime} />
    <section className={ui.panel + " " + ui.index}>
      <PanelTitle>Seu ritmo</PanelTitle>
      <Entry title={rhythmLabel} icon={RhythmIcon} detail={data.rhythm.reason} />
    </section>
  </div>;
}

function Goal({ title, value, max, unit }: { title: string; value: number; max: number; unit: string }) {
  const suffix = unit === "%" ? "%" : unit === "min" ? " min" : "";
  return <div className={ui.goal}>
    <div className={ui.heading}>
      <strong>{title}</strong>
      <span>{value}{suffix}{max > 0 && <span className="text-[var(--minor)]"> de {max}{suffix}</span>}</span>
    </div>
    {max > 0 && <Meter label={title} value={value} max={max}/>}
    <p className={ui.caption}>{!max ? "Sem meta prevista" : value >= max ? "Meta atingida" : (max - value) + " " + (unit === "%" ? "pontos percentuais" : unit) + " para a meta"}</p>
  </div>;
}
