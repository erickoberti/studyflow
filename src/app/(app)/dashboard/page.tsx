import { ActiveStudyPanel } from "@/components/study/active-study-panel";
import { AnswerCounts } from "@/components/answer-counts";
import Link from "next/link";
import { ArrowRight, BookOpen, Check, Clock3, Flame, Repeat2, Target } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireActiveStudyGuide } from "@/lib/study-guide";
import { cycleService } from "@/lib/cycle-service";
import { getDashboardData } from "@/lib/analytics";
import { getStudyGuideSettings } from "@/lib/study-guide-settings";
import { studyWeek } from "@/lib/study-insights";
import { weeklyStudyTime } from "@/lib/daily-goals";
import { ensureDailyGoalSettings } from "@/lib/daily-goals-service";
import { StudyTimeCard } from "@/components/weekly-study-time";
import { getCycleProgram } from "@/lib/programmed-cycle-service";
import { prisma } from "@/lib/prisma";
import { GuideSetupNotice } from "@/components/guide-setup-notice";
import { StudyProgress, TecReference } from "@/components/study-ui";
import shell from "@/components/official-shell.module.css";
import { CycleDial, Landscape } from "./agora-art";
import agora from "./agora.module.css";
import styles from "./dashboard-screen.module.css";

const shortDate = (date: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(date);

export default async function DashboardPage() {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const scope = { userId: user.id, studyGuideId: guide.id };
  const now = new Date();
  const schedule = await ensureDailyGoalSettings(user.id, guide.id);
  const [current, active, preview, dashboard, settings, positionCount, recent, reviews, program] = await Promise.all([
    cycleService.getCurrent(user.id, guide.id), cycleService.getActive(user.id, guide.id), cycleService.preview(user.id, guide.id, 2),
    getDashboardData(user.id, guide.id, schedule.timeZone, now), getStudyGuideSettings(user.id, guide.id),
    prisma.cycleEntry.count({ where: { ...scope, active: true } }),
    prisma.studySession.findMany({ where: scope, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 3, include: { subject: { include: { discipline: true } }, cycleEntry: { include: { discipline: true } } } }),
    prisma.reviewSchedule.findMany({ where: { ...scope, status: "PENDING" }, orderBy: { dueAt: "asc" }, distinct: ["subjectId"], select: { id: true, dueAt: true, subjectId: true, subject: { select: { name: true } } } }),
    getCycleProgram(user.id, guide.id),
  ]);
  const today = dashboard.byDay.find(day => day.date === dashboard.todayKey);
  const studyTime = weeklyStudyTime(dashboard.todayKey, schedule, new Map(dashboard.byDay.map(day => [day.date, day.estimatedMinutes])));
  const questions = today?.questions ?? 0;
  const minutes = today?.estimatedMinutes ?? 0;
  const goal = dashboard.totals.dailyQuestionsGoal;
  const week = studyWeek(dashboard.byDay, dashboard.todayKey);
  const weekQuestions = week.filter(day => !day.future).reduce((sum, day) => sum + day.questions, 0);
  const weekCorrect = week.filter(day => !day.future).reduce((sum, day) => sum + day.correct, 0);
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
  const referenceSubject = subjectId ? await prisma.subject.findFirst({ where: { ...scope, id: subjectId }, select: { tecReference: true } }) : null;
  const finished = program?.status === "COMPLETED";
  const next = preview[1];
  const dateLabel = new Intl.DateTimeFormat("pt-BR", { timeZone: schedule.timeZone, weekday: "long", day: "numeric", month: "long" }).format(now);
  const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" });
  const performance = [...dashboard.disciplineStats].filter(item => item.questions > 0).sort((a, b) => b.questions - a.questions).slice(0, 3);

  return <div className={`${shell.screen} ${agora.screen}`}>
    <GuideSetupNotice name={guide.name} {...guide._count} />
    <header className={agora.strip}>
      <div className={agora.greeting}>
        <h1>Olá, {user.name?.split(" ")[0] ?? "Aluno"}.</h1>
        <p>{dateLabel}</p>
      </div>
      <ol className={agora.days} aria-label="Semana atual">
        {week.map(day => (
          <li key={day.date} aria-current={day.today ? "date" : undefined}
            data-active={day.questions > 0 || day.minutes > 0}
            title={`${day.questions} questões · ${day.minutes} minutos`}>
            {weekday.format(new Date(`${day.date}T12:00:00Z`)).replace(".", "")}
            <strong>{day.date.slice(-2)}</strong>
            <span className="sr-only">{day.questions} questões · {day.minutes} minutos</span>
          </li>
        ))}
      </ol>
    </header>

    <section className={agora.session} aria-labelledby="next-study-title">
      <div className={agora.lesson}>
        <Landscape />
        {current || active ? (
          <CycleDial position={position} count={positionCount} round={round} totalRounds={program?.totalRounds} />
        ) : null}
        <div className={agora.details}>
          <div className={agora.identity}>
            {discipline ? <h2 id="next-study-title">{discipline}</h2> : null}
            <span>{active ? active.status === "PAUSED" ? "Sessão pausada" : "Sessão em andamento" : finished ? "Voltas concluídas" : "Próximo estudo"}</span>
          </div>
          {discipline ? <p className={agora.subject}>{subject}</p> : <>
            <h2 id="next-study-title" className={agora.subject}>{finished ? "Um ciclo completo. Um novo passo." : "Prepare seu ciclo de estudos"}</h2>
            <p>{finished ? "Seu histórico e suas conclusões estão preservados." : "Comece cadastrando as matérias e os assuntos do seu concurso."}</p>
          </>}
          {current || active ? (
            <dl className={agora.facts}>
              <div><dt><Clock3 size={15} aria-hidden /><span className="sr-only">Tempo estimado</span></dt>
                <dd>{programItem?.plannedMinutes ?? settings.sessionMinutes} minutos</dd></div>
              <div><dt><Target size={15} aria-hidden />Meta da sessão</dt><dd>{sessionGoal} questões</dd></div>
            </dl>
          ) : null}
        </div>
      </div>
      {current || active ? (
        <div className={agora.actions}>
          <ActiveStudyPanel
            shortcut userId={user.id} studyGuideId={guide.id}
            initialActive={active && (active.status === "ACTIVE" || active.status === "PAUSED") ? { ...active, status: active.status } : null}
            suggestion={current}
            defaultMinutes={programItem?.plannedMinutes ?? settings.sessionMinutes}
            summary={{ todayMinutes: minutes, todayQuestions: questions, dailyGoal: goal, streak: dashboard.totals.streakDays }}
          />
          <Link href="/registro?modo=timer" className="sf-secondary">
            <Clock3 size={17} aria-hidden />{active ? "Retomar sessão" : "Usar cronômetro"}
          </Link>
          <TecReference reference={{ topic: programItem?.tecTopic, discipline: programItem?.tecDiscipline, status: programItem?.tecStatus, url: programItem?.tecUrl, legacy: referenceSubject?.tecReference }} />
        </div>
      ) : (
        <div className={agora.actions}>
          <Link href={finished ? "/registro?novo=1" : "/base?tab=disciplinas&novo=1"} className="sf-primary">{finished ? "Registrar revisão mista" : "Adicionar matérias"}<ArrowRight size={17} aria-hidden /></Link>
          <Link href={finished ? "/ciclo/configuracao" : "/ciclo"} className="sf-secondary">{finished ? "Planejar novas voltas" : "Configurar ciclo"}</Link>
        </div>
      )}
    </section>

    <div className={agora.pair}>
      <section className={agora.plan} aria-label="Plano de hoje">
        {current || active || next ? <header>
          <h2>{next ? "A seguir" : "Ciclo de estudos"}</h2>
          <Link href="/ciclo" className={styles.textLink}>Ver ciclo <ArrowRight size={16} aria-hidden /></Link>
        </header> : null}
        {next ? <div className={agora.next}>
          <span className={agora.index}>#{next.orderIndex}</span>
          <div><h3>{next.discipline.name}{next.roundNumber !== round ? ` · volta ${next.roundNumber}` : ""}</h3>
            <p>{next.subject.name}</p></div>
        </div> : null}
        <div className={agora.today}>
          <div><h2>Hoje</h2><span>{questions} / {goal} questões {goal > 0 && questions >= goal ? <Check size={16} aria-label="Meta atingida" /> : null}</span></div>
          <StudyProgress label="Questões de hoje" value={questions} max={goal} />
        </div>
        <div className={agora.summary}>
          <p><Clock3 size={16} aria-hidden /><strong>{Math.floor(minutes / 60)}h {String(minutes % 60).padStart(2, "0")}m</strong> estudadas</p>
          <p><Flame size={16} aria-hidden /><strong>{dashboard.totals.streakDays} {dashboard.totals.streakDays === 1 ? "dia" : "dias"}</strong> de sequência</p>
          <Link href="/metas" className={styles.textLink}>Ajustar metas <ArrowRight size={15} aria-hidden /></Link>
        </div>
      </section>
      <section className={styles.card} aria-labelledby="weekly-title"><header><div><p className="sf-eyebrow">Consistência</p><h2 id="weekly-title">Sua semana</h2></div><Link href="/semana" className={styles.textLink}>Ver semana <ArrowRight size={15} aria-hidden /></Link></header>
        <div className={styles.weekTotal}><strong>{weekQuestions}<span> / {weeklyGoal} questões</span></strong><span>{weeklyGoal > 0 ? `${Math.round(weekQuestions / weeklyGoal * 100)}% da meta` : "Meta não definida"}</span></div>
        <StudyProgress label="Progresso semanal de questões" value={weekQuestions} max={weeklyGoal} />
        <ol className={styles.week} aria-label="Atividade de segunda a domingo">{week.map(day => <li key={day.date} data-today={day.today} data-future={day.future} data-active={day.questions > 0 || day.minutes > 0} aria-label={`${day.date}: ${day.questions} questões, ${day.minutes} minutos${day.today ? ", hoje" : ""}`}><span>{weekday.format(new Date(`${day.date}T12:00:00Z`)).replace(".", "")}</span><strong>{day.future ? "—" : day.questions || (day.minutes > 0 ? <Check size={17} aria-label="Conteúdo estudado" /> : "·")}</strong><small>{day.today ? "hoje" : day.date.slice(-2)}</small></li>)}</ol>
        <p className={styles.caption}>Segunda a domingo · {weekQuestions ? `${(weekCorrect / weekQuestions * 100).toFixed(0)}% de acertos nesta semana` : "Cada sessão conta para construir sua rotina."}</p>
      </section>
    </div>

    <div className={agora.pair}>
      <StudyTimeCard week={studyTime} />
      <section className={`${styles.card} ${styles.review}`} aria-labelledby="pending-reviews-title"><header><div><p className="sf-eyebrow">Consolidar o aprendizado</p><h2 id="pending-reviews-title">Revisões pendentes</h2></div><Repeat2 size={22} aria-hidden /></header><p className={styles.reviewCount}><strong>{due.length}</strong><span>{due.length === 1 ? "assunto para revisar" : "assuntos para revisar"}</span></p><p>{due.length ? "Reforce os pontos de dificuldade no seu ritmo. As revisões não bloqueiam o ciclo." : upcomingReview ? `Próxima revisão: ${shortDate(upcomingReview.dueAt)} · ${upcomingReview.subject.name}.` : "Tudo em dia. As sugestões aparecem conforme seus resultados de questões."}</p><Link href="/revisao" className="sf-secondary">{due.length ? "Organizar revisões" : "Ver revisões agendadas"}<ArrowRight size={16} aria-hidden /></Link></section>
    </div>

    <div className={agora.pair}>
      <section className={styles.card} aria-labelledby="recent-studies-title"><header><div><p className="sf-eyebrow">Últimos registros</p><h2 id="recent-studies-title">Atividade recente</h2></div><Link href="/registros" className={styles.textLink}>Ver histórico <ArrowRight size={15} aria-hidden /></Link></header><div className={styles.recentList}>{recent.map(session => <article key={session.id}><span className={styles.activityIcon}><BookOpen size={20} aria-hidden /></span><div><h3>{session.scope === "GENERAL" ? "Revisão geral" : session.disciplineNameSnapshot ?? session.subject?.discipline.name ?? session.cycleEntry?.discipline?.name ?? "Matéria anterior"}</h3><p>{session.scope === "GENERAL" ? "Todas as matérias" : session.subjectNameSnapshot ?? session.subject?.name ?? "Assunto anterior"}</p><small>{shortDate(session.date)}{session.estimatedMinutes > 0 && " · " + session.estimatedMinutes + " min"}{session.questions ? ` · ${session.questions} ${session.questions === 1 ? "questão" : "questões"}` : " · conteúdo"}</small></div><div className={styles.score} data-tone={session.percentage >= 70 ? "success" : "warning"}><strong>{session.questions ? `${session.percentage.toFixed(0)}%` : `${session.estimatedMinutes}m`}</strong><small>{session.questions ? <AnswerCounts correct={session.correct} wrong={session.wrong} nouns/> : "estudados"}</small></div></article>)}{!recent.length ? <p className={styles.empty}>Suas sessões concluídas aparecerão aqui. Comece pelo próximo estudo.</p> : null}</div></section>
      <section className={styles.card} aria-labelledby="performance-title"><header><div><p className="sf-eyebrow">Acumulado do guia</p><h2 id="performance-title">Desempenho por matéria</h2></div></header>{performance.map(item => <article className={styles.performance} key={item.discipline}><div><h3>{item.discipline}</h3><strong>{item.percentage.toFixed(0)}%</strong></div><StudyProgress label={`Acertos em ${item.discipline}`} value={item.percentage} /><p>{item.questions} questões · <AnswerCounts correct={item.correct} wrong={item.wrong} nouns/></p></article>)}{!performance.length ? <p className={styles.empty}>Ainda sem questões suficientes para avaliar o desempenho. Estudos de conteúdo continuam contando como tempo dedicado.</p> : null}<Link href="/estatisticas" className={styles.textLink}>Explorar desempenho por assunto <ArrowRight size={15} aria-hidden /></Link></section>
    </div>
  </div>;
}
