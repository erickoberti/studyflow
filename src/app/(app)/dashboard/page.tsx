import { ActiveStudyPanel } from "@/components/study/active-study-panel";
import { AnswerCounts } from "@/components/answer-counts";
import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Clock3 } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireActiveStudyGuide } from "@/lib/study-guide";
import { cycleService } from "@/lib/cycle-service";
import { getDashboardData } from "@/lib/analytics";
import { getStudyGuideSettings } from "@/lib/study-guide-settings";
import { weeklyStudyTime } from "@/lib/daily-goals";
import { ensureDailyGoalSettings } from "@/lib/daily-goals-service";
import { StudyTimeCard } from "@/components/weekly-study-time";
import { getCycleProgram } from "@/lib/programmed-cycle-service";
import { prisma } from "@/lib/prisma";
import { GuideSetupNotice } from "@/components/guide-setup-notice";
import { TecReference } from "@/components/study-ui";
import shell from "@/components/official-shell.module.css";
import { disciplineColorStyle } from "@/lib/discipline-color";
import { getWeekPlan, WEEK_PREVIEW_SIZE } from "@/lib/week-plan-service";
import { CycleDial } from "./agora-art";
import { DayBoard, ReviewDone } from "./day-board";
import agora from "./agora.module.css";
import styles from "./dashboard-screen.module.css";

const shortDate = (date: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(date);

export default async function DashboardPage() {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const scope = { userId: user.id, studyGuideId: guide.id };
  const now = new Date();
  // A programação é carregada uma vez e reaproveitada pelo ciclo.
  const [schedule, program] = await Promise.all([ensureDailyGoalSettings(user.id, guide.id), getCycleProgram(user.id, guide.id)]);
  const [current, active, preview, dashboard, settings, entries, recent, reviews] = await Promise.all([
    cycleService.getCurrent(user.id, guide.id, program), cycleService.getActive(user.id, guide.id), cycleService.preview(user.id, guide.id, WEEK_PREVIEW_SIZE, program),
    getDashboardData(user.id, guide.id, schedule.timeZone, now), getStudyGuideSettings(user.id, guide.id),
    prisma.cycleEntry.findMany({ where: { ...scope, active: true }, orderBy: { orderIndex: "asc" }, select: { orderIndex: true, discipline: { select: { name: true } }, subject: { select: { discipline: { select: { name: true } } } } } }),
    prisma.studySession.findMany({ where: scope, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 3, include: { subject: { include: { discipline: true } }, cycleEntry: { include: { discipline: true } } } }),
    prisma.reviewSchedule.findMany({ where: { ...scope, status: "PENDING" }, orderBy: { dueAt: "asc" }, distinct: ["subjectId"], select: { id: true, dueAt: true, subjectId: true, subject: { select: { name: true } } } }),
  ]);
  const today = dashboard.byDay.find(day => day.date === dashboard.todayKey);
  const studyTime = weeklyStudyTime(dashboard.todayKey, schedule, new Map(dashboard.byDay.map(day => [day.date, day.estimatedMinutes])));
  const questions = today?.questions ?? 0;
  const minutes = today?.estimatedMinutes ?? 0;
  const goal = dashboard.totals.dailyQuestionsGoal;
  const plan = await getWeekPlan({ scope, todayKey: dashboard.todayKey, schedule, settings, preview });
  const weekQuestions = plan.reduce((sum, day) => sum + day.questions, 0);
  const weeklyGoal = dashboard.totals.weeklyQuestionsGoal;
  const due = reviews.filter(review => review.dueAt <= now);
  const upcomingReview = reviews.find(review => review.dueAt > now);
  const discipline = active?.discipline.name ?? current?.entry.discipline.name;
  const subject = active?.subject.name ?? current?.subject.name;
  const subjectId = active?.subject.id ?? current?.subject.id;
  const round = active?.cycle?.round ?? current?.roundNumber ?? program?.currentRound ?? 1;
  const position = active?.cycle?.position ?? current?.entry.orderIndex;
  const sessionGoal = active?.discipline.questionGoal ?? current?.entry.discipline.questionGoal ?? settings.questionsPerSession;
  const programItem = program?.items.find(item => item.entry.orderIndex === position && item.roundNumber === round);
  const [referenceSubject, lastSession] = subjectId ? await Promise.all([
    prisma.subject.findFirst({ where: { ...scope, id: subjectId }, select: { tecReference: true } }),
    prisma.studySession.findFirst({ where: { ...scope, subjectId, questions: { gt: 0 } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], select: { percentage: true } }),
  ]) : [null, null];
  const finished = program?.status === "COMPLETED";
  const queue = preview.slice(1, 5);
  const roundItems = program?.items.filter(item => item.roundNumber === round) ?? [];
  const positions = roundItems.length
    ? roundItems.map(item => ({ position: item.entry.orderIndex, discipline: item.discipline.name, minutes: item.plannedMinutes ?? settings.sessionMinutes, done: Boolean(item.completion) }))
    : entries.map(entry => ({ position: entry.orderIndex, discipline: entry.discipline?.name ?? entry.subject?.discipline.name, minutes: 1, done: entry.orderIndex < (position ?? 0) }));
  const average = dashboard.disciplineStats.find(item => item.discipline === discipline && item.questions > 0);
  const plannedMinutes = programItem?.plannedMinutes ?? settings.sessionMinutes;
  const target = settings.targetPercentage;
  const weakest = dashboard.disciplineStats.filter(item => item.questions > 0).sort((a, b) => a.percentage - b.percentage).slice(0, 4);
  const daysToExam = settings.examDate ? Math.ceil((settings.examDate.getTime() - now.getTime()) / 86_400_000) : null;
  const dateLabel = new Intl.DateTimeFormat("pt-BR", { timeZone: schedule.timeZone, weekday: "long", day: "numeric", month: "long" }).format(now);

  return <div className={`${shell.screen} ${agora.screen}`}>
    <GuideSetupNotice name={guide.name} {...guide._count} />
    <header className={agora.top}>
      <div>
        <h1>Olá, {user.name?.split(" ")[0] ?? "Aluno"}.</h1>
        <p>{dateLabel}. {weekQuestions}{weeklyGoal > 0 ? ` de ${weeklyGoal}` : ""} questões nesta semana{dashboard.totals.streakDays > 1 ? `, ${dashboard.totals.streakDays} dias seguidos` : ""}.</p>
      </div>
      {settings.examDate && daysToExam !== null && daysToExam >= 0 ? <Link href="/concurso" className={agora.exam}>
        <b>{daysToExam === 0 ? "A prova é hoje" : daysToExam === 1 ? "Falta 1 dia" : `${daysToExam} dias`}</b>{daysToExam > 0 ? ` até a prova, em ${shortDate(settings.examDate)}` : ""}
      </Link> : null}
    </header>

    <DayBoard week={plan} goal={goal} aside={<>
      <section className={agora.panel} aria-labelledby="weak-title">
        <header><h2 id="weak-title">Onde você mais perde ponto</h2></header>
        {weakest.length ? <>
          <p className={agora.hint}>Acerto por matéria. A linha marca a meta de {target}%.</p>
          <ul className={agora.bars}>{weakest.map(item => <li key={item.discipline} className="sf-disc" style={disciplineColorStyle(item.discipline)}>
            <p><span>{item.discipline}</span><strong>{item.percentage.toFixed(0)}%</strong></p>
            <div role="img" aria-label={`${item.correct} acertos em ${item.questions} questões, meta de ${target}%`}><i style={{ width: `${Math.min(100, item.percentage)}%` }} /><b style={{ left: `${Math.min(100, target)}%` }} /></div>
          </li>)}</ul>
        </> : <p className={agora.empty}>Registre questões para ver onde concentrar o estudo.</p>}
        <Link href="/estatisticas" className={agora.wide}>Ver desempenho</Link>
      </section>
      <section className={agora.panel} aria-labelledby="pending-reviews-title">
        <header><h2 id="pending-reviews-title">Revisões vencidas</h2><strong className={agora.late} data-none={!due.length}>{due.length}</strong></header>
        {due.length ? <ul className={agora.rows}>{due.slice(0, 4).map(item => <li key={item.id}>
          <p>{item.subject.name}<small>venceu em {shortDate(item.dueAt)}</small></p><ReviewDone id={item.id} subject={item.subject.name} />
        </li>)}</ul> : <p className={agora.empty}>{upcomingReview ? `Tudo em dia. Próxima em ${shortDate(upcomingReview.dueAt)}: ${upcomingReview.subject.name}.` : "Tudo em dia. As revisões aparecem conforme seus resultados."}</p>}
        <Link href="/revisao" className={agora.wide}>{due.length > 4 ? `Ver as ${due.length} revisões` : "Organizar revisões"}</Link>
      </section>
    </>}>
      <section className={agora.hero} aria-labelledby="next-study-title" style={discipline ? disciplineColorStyle(discipline) : { "--disc": "#285e92" } as CSSProperties}>
        <div className={agora.lesson}>
          <div className={agora.identity}>
            <span>{active ? active.status === "PAUSED" ? "Sessão pausada" : "Sessão em andamento" : finished ? "Voltas concluídas" : "Próximo estudo"}{current || active ? `, volta ${round}${program ? ` de ${program.totalRounds}` : ""}` : ""}</span>
            <h2 id="next-study-title">{discipline ?? (finished ? "Um ciclo completo. Um novo passo." : "Prepare seu ciclo de estudos")}</h2>
            <p>{discipline ? subject : finished ? "Seu histórico e suas conclusões estão preservados." : "Comece cadastrando as matérias e os assuntos do seu concurso."}</p>
            <div className={agora.actions}>
              {current || active ? <>
                <ActiveStudyPanel
                  shortcut userId={user.id} studyGuideId={guide.id}
                  initialActive={active && (active.status === "ACTIVE" || active.status === "PAUSED") ? { ...active, status: active.status } : null}
                  suggestion={current}
                  defaultMinutes={plannedMinutes}
                  summary={{ todayMinutes: minutes, todayQuestions: questions, dailyGoal: goal, streak: dashboard.totals.streakDays }}
                />
                <Link href="/registro?modo=timer" className="sf-secondary"><Clock3 size={17} aria-hidden />{active ? "Retomar sessão" : "Usar cronômetro"}</Link>
              </> : <>
                <Link href={finished ? "/registro?novo=1" : "/base?tab=disciplinas&novo=1"} className="sf-primary">{finished ? "Registrar revisão mista" : "Adicionar matérias"}<ArrowRight size={17} aria-hidden /></Link>
                <Link href={finished ? "/ciclo/configuracao" : "/ciclo"} className="sf-secondary">{finished ? "Planejar novas voltas" : "Configurar ciclo"}</Link>
              </>}
            </div>
          </div>
          {(current || active) && positions.length ? <CycleDial position={position} positions={positions} round={round} totalRounds={program?.totalRounds} /> : null}
          {current || active ? <dl className={agora.facts}>
            <div><dt>Meta da sessão</dt><dd>{sessionGoal} questões</dd></div>
            <div><dt>Duração</dt><dd>{plannedMinutes} min</dd></div>
            <div><dt>Última vez</dt><dd>{lastSession ? `${lastSession.percentage.toFixed(0)}%` : "primeira vez"}</dd></div>
            <div><dt>Média na matéria</dt><dd>{average ? `${average.percentage.toFixed(0)}%` : "sem questões"}</dd></div>
          </dl> : null}
        </div>
        {queue.length ? <ol className={agora.queue} aria-label="A seguir no ciclo">{queue.map(item => <li key={`${item.roundNumber}-${item.entryId}`} className="sf-disc" style={disciplineColorStyle(item.discipline.name)}>
          <small>Posição {item.orderIndex}{item.roundNumber !== round ? `, volta ${item.roundNumber}` : ""}{item.plannedMinutes ? `, ${item.plannedMinutes} min` : ""}</small><b>{item.discipline.name}</b>
        </li>)}</ol> : null}
      </section>
      <TecReference reference={{ topic: programItem?.tecTopic, discipline: programItem?.tecDiscipline, status: programItem?.tecStatus, url: programItem?.tecUrl, legacy: referenceSubject?.tecReference }} />
    </DayBoard>

    <div className={agora.pair}>
      <StudyTimeCard week={studyTime} />
      <section className={styles.card} aria-labelledby="recent-studies-title"><header><div><p className="sf-eyebrow">Últimos registros</p><h2 id="recent-studies-title">Atividade recente</h2></div><Link href="/registros" className={styles.textLink}>Ver histórico <ArrowRight size={15} aria-hidden /></Link></header><div className={styles.recentList}>{recent.map(session => <article key={session.id}><span className={styles.activityIcon}><BookOpen size={20} aria-hidden /></span><div><h3>{session.scope === "GENERAL" ? "Revisão geral" : session.disciplineNameSnapshot ?? session.subject?.discipline.name ?? session.cycleEntry?.discipline?.name ?? "Matéria anterior"}</h3><p>{session.scope === "GENERAL" ? "Todas as matérias" : session.subjectNameSnapshot ?? session.subject?.name ?? "Assunto anterior"}</p><small>{shortDate(session.date)}{session.estimatedMinutes > 0 && " · " + session.estimatedMinutes + " min"}{session.questions ? ` · ${session.questions} ${session.questions === 1 ? "questão" : "questões"}` : " · conteúdo"}</small></div><div className={styles.score} data-tone={session.percentage >= 70 ? "success" : "warning"}><strong>{session.questions ? `${session.percentage.toFixed(0)}%` : `${session.estimatedMinutes}m`}</strong><small>{session.questions ? <AnswerCounts correct={session.correct} wrong={session.wrong} nouns/> : "estudados"}</small></div></article>)}{!recent.length ? <p className={styles.empty}>Suas sessões concluídas aparecerão aqui. Comece pelo próximo estudo.</p> : null}</div></section>
    </div>
  </div>;
}
