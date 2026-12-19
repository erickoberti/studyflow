import Link from "next/link";
import { Play } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireActiveStudyGuide } from "@/lib/study-guide";
import { cycleService } from "@/lib/cycle-service";
import { getStudyGuideSettings } from "@/lib/study-guide-settings";
import { dayKeyInTimeZone } from "@/lib/daily-goals";
import { studyWeek } from "@/lib/study-insights";
import { prisma } from "@/lib/prisma";
import { disciplineColorStyle, disciplineInitials } from "@/lib/discipline-color";
import shell from "@/components/official-shell.module.css";
import styles from "../week-screen.module.css";

export const dynamic = "force-dynamic";

const weekdayNames = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

function shortDate(key: string) {
  return `${key.slice(8, 10)}/${key.slice(5, 7)}`;
}

/**
 * Planner semanal: mostra as sessões já registradas em cada dia da semana atual e
 * sugere os próximos estudos do ciclo para os dias restantes. É só leitura: nada
 * aqui altera o ciclo, as sessões ou as metas.
 */
export default async function WeekPage() {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const scope = { userId: user.id, studyGuideId: guide.id };
  const now = new Date();
  const schedule = await prisma.dailyGoalSettings.findFirst({ where: scope, select: { timeZone: true } });
  const studyDayKey = (date: Date) => dayKeyInTimeZone(date, schedule?.timeZone ?? "America/Sao_Paulo");
  const todayKey = studyDayKey(now);
  const week = studyWeek([], todayKey);
  const firstKey = week[0].date;
  const lastKey = week[6].date;
  // Margem de um dia nas pontas: o agrupamento por dia usa o fuso de São Paulo.
  const from = new Date(`${firstKey}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 1);
  const to = new Date(`${lastKey}T23:59:59Z`);
  to.setUTCDate(to.getUTCDate() + 1);

  const [sessions, settings, current, active] = await Promise.all([
    prisma.studySession.findMany({
      where: { ...scope, date: { gte: from, lte: to } },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      include: { subject: { include: { discipline: true } }, cycleEntry: { include: { discipline: true } } },
    }),
    getStudyGuideSettings(user.id, guide.id),
    cycleService.getCurrent(user.id, guide.id),
    cycleService.getActive(user.id, guide.id),
  ]);

  const futureDays = week.filter(day => day.future).length;
  const perDay = Math.min(4, Math.max(1, Math.round(settings.dailyQuestionsGoal / Math.max(1, settings.questionsPerSession))));
  const preview = await cycleService.preview(user.id, guide.id, 1 + futureDays * perDay);

  const byDay = new Map<string, typeof sessions>();
  for (const session of sessions) {
    const key = studyDayKey(session.date);
    if (key < firstKey || key > lastKey) continue;
    byDay.set(key, [...(byDay.get(key) ?? []), session]);
  }

  const nowDiscipline = active?.discipline.name ?? current?.entry.discipline.name ?? preview[0]?.discipline.name;
  const nowSubject = active?.subject.name ?? current?.subject.name ?? preview[0]?.subject.name;
  const nowGoal = active?.discipline.questionGoal ?? current?.entry.discipline.questionGoal ?? preview[0]?.discipline.questionGoal ?? settings.questionsPerSession;
  const upcoming = preview.slice(1);

  const firstFuture = week.length - futureDays;
  const days = week.map((day, index) => {
    const done = (byDay.get(day.date) ?? []).map(session => {
      const discipline = session.disciplineNameSnapshot ?? session.subject?.discipline.name ?? session.cycleEntry?.discipline?.name ?? (session.scope === "GENERAL" ? "Estudo geral" : "Matéria");
      const subject = session.subjectNameSnapshot ?? session.subject?.name ?? "Sessão registrada";
      const details = [session.estimatedMinutes ? `${session.estimatedMinutes} min` : null, session.questions ? `${session.questions} questões` : null, session.questions ? `${Math.round(session.percentage)}%` : null].filter(Boolean).join(", ");
      return { id: session.id, discipline, subject, details };
    });
    const slot = index - firstFuture;
    const planned = day.future ? upcoming.slice(slot * perDay, (slot + 1) * perDay) : [];
    const totals = done.length ? `${(byDay.get(day.date) ?? []).reduce((sum, session) => sum + session.questions, 0)} questões` : "";
    return { ...day, label: day.today ? `${weekdayNames[index]}, hoje` : weekdayNames[index], done, planned, totals };
  });

  const weekQuestions = sessions.filter(session => { const key = studyDayKey(session.date); return key >= firstKey && key <= lastKey; }).reduce((sum, session) => sum + session.questions, 0);
  const weeklyGoal = settings.weeklyQuestionsGoal;
  const weekPct = weeklyGoal > 0 ? Math.min(100, Math.round(weekQuestions / weeklyGoal * 100)) : 0;

  return <div className={`${shell.screen} ${styles.screen}`}>
    <header className={styles.header}>
      <div>
        <p className={styles.eyebrow}>{weekQuestions} de {weeklyGoal} questões na semana</p>
        <h1>Semana de {shortDate(firstKey)} a {shortDate(lastKey)}</h1>
      </div>
      <Link className="sf-secondary" href="/semana">Resumo da semana</Link>
    </header>

    <div className={styles.scroller}>
      <ol className={styles.grid} aria-label="Dias da semana">
        {days.map(day => <li key={day.date} className={styles.day} data-today={day.today} data-past={!day.today && !day.future} data-empty={!day.done.length && !day.planned.length && !day.today}>
          <div className={styles.dayHead}><h2>{day.label}</h2><span>{shortDate(day.date)}</span></div>
          <p className={styles.dayTotal}>{day.totals || (day.future && day.planned.length ? "sugestão do ciclo" : "")}</p>
          <div className={styles.blocks}>
            {day.done.map(item => <article key={item.id} className={`${styles.block} sf-disc`} data-kind="done" style={disciplineColorStyle(item.discipline)}>
              <div className={styles.blockHead}><span className={styles.chip}>{disciplineInitials(item.discipline)}</span><span className={styles.tag}>feito</span></div>
              <p className={styles.subject}>{item.subject}</p>
              <p className={styles.meta}>{item.discipline}{item.details ? `, ${item.details}` : ""}</p>
            </article>)}
            {day.today && nowDiscipline && nowSubject ? <article className={`${styles.block} sf-disc`} data-kind="now" style={disciplineColorStyle(nowDiscipline)}>
              <div className={styles.blockHead}><span className={styles.chip}>{disciplineInitials(nowDiscipline)}</span><span className={styles.tag}>agora</span></div>
              <p className={styles.subject}>{nowSubject}</p>
              <p className={styles.meta}>{nowDiscipline}, {nowGoal} questões</p>
              <Link href="/registro" className={styles.start}><Play size={15} aria-hidden /> Iniciar agora</Link>
            </article> : null}
            {day.planned.map(item => <article key={`${item.roundNumber}-${item.orderIndex}`} className={`${styles.block} sf-disc`} data-kind="planned" style={disciplineColorStyle(item.discipline.name)}>
              <div className={styles.blockHead}><span className={styles.chip}>{disciplineInitials(item.discipline.name)}</span><span className={styles.tag}>sugerido</span></div>
              <p className={styles.subject}>{item.subject.name}</p>
              <p className={styles.meta}>{item.discipline.name}, {item.discipline.questionGoal ?? settings.questionsPerSession} questões, cerca de {settings.sessionMinutes} min</p>
            </article>)}
            {!day.done.length && !day.planned.length && !day.today ? <p className={styles.empty}>Sem estudo</p> : null}
          </div>
        </li>)}
      </ol>
    </div>

    <div className={styles.footer}>
      <section className={styles.card} aria-labelledby="week-goal-title">
        <div className={styles.cardHead}><h2 id="week-goal-title">Meta da semana</h2><span>{weekQuestions} de {weeklyGoal} questões</span></div>
        <div className="sf-progress" role="progressbar" aria-label="Progresso da meta semanal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={weekPct}><span style={{ width: `${weekPct}%` }} /></div>
      </section>
      <section className={styles.card} aria-labelledby="week-how-title">
        <h2 id="week-how-title">Como a semana é montada</h2>
        <p>Os blocos tracejados seguem a ordem do ciclo e a sua meta diária. São só sugestões: o ciclo continua igual, e o que você registrar aparece aqui como feito.</p>
      </section>
    </div>
  </div>;
}
