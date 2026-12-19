import { AnswerCounts } from "@/components/answer-counts";
import Link from "next/link";
import { Download } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireActiveStudyGuide } from "@/lib/study-guide";
import { getStudyGuideSettings } from "@/lib/study-guide-settings";
import { currentStudyStreak } from "@/lib/study-insights";
import { dayKeyInTimeZone, shiftDayKey } from "@/lib/daily-goals";
import { compare, hours, monday, numeric, percent, shortDate, sum, type Score } from "../semana/metrics";
import s from "../semana/insights.module.css";
import { Trend } from "./trend";

const subjectFields = { id: true, name: true, weight: true, discipline: { select: { name: true } } };
type Subject = Score & { id: string; name: string; discipline: string; weight: number };

function meter(row: Score, target: number, color = "var(--brand)") {
  return <div className={s.track}>
    <span style={{ width: !row.questions ? 0 : row.correct / row.questions * 100 + "%", background: color }}/>
    <i title={"Meta de " + target + "%"} style={{ left: target + "%" }}/>
  </div>;
}

export default async function EstatisticasPage({ searchParams }: { searchParams: Promise<{ filtro?: string }> }) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const { filtro } = await searchParams;
  const filter = ["ciclo", "avulsas", "revisoes"].includes(filtro ?? "") ? filtro : "";
  const [sessions, settings, schedule] = await Promise.all([
    prisma.studySession.findMany({
      where: {
        userId: user.id, studyGuideId: guide.id,
        ...(filter === "ciclo" ? { scope: "CYCLE" as const } : filter === "avulsas" ? { scope: "SUBJECT" as const } : {}),
        ...(filter === "revisoes" ? { activityType: "REVIEW" as const } : {}),
      },
      select: {
        date: true, questions: true, correct: true, estimatedMinutes: true,
        subject: { select: subjectFields }, cycleEntry: { select: { subject: { select: subjectFields } } },
      },
    }),
    getStudyGuideSettings(user.id, guide.id),
    prisma.dailyGoalSettings.findFirst({ where: { userId: user.id, studyGuideId: guide.id }, select: { timeZone: true } }),
  ]);
  const timeZone = schedule?.timeZone ?? "America/Sao_Paulo";
  const today = dayKeyInTimeZone(new Date(), timeZone);
  const target = settings.targetPercentage;
  const byDay = new Map<string, Score>();
  const byDiscipline = new Map<string, Score>();
  const bySubject = new Map<string, Subject>();
  const zero = sum([]);
  for (const session of sessions) {
    const date = dayKeyInTimeZone(session.date, timeZone);
    byDay.set(date, sum([byDay.get(date) ?? zero, session]));
    const subject = session.subject ?? session.cycleEntry?.subject;
    if (!subject) continue;
    const discipline = subject.discipline.name;
    byDiscipline.set(discipline, sum([byDiscipline.get(discipline) ?? zero, session]));
    const totals = sum([bySubject.get(subject.id) ?? zero, session]);
    bySubject.set(subject.id, { ...totals, id: subject.id, name: subject.name, discipline, weight: subject.weight });
  }
  const total = sum(sessions);
  const subjects = [...bySubject.values()].map(row => ({
    ...row, gap: row.questions ? target - 100 * row.correct / row.questions : 0,
  })).sort((a,b) => b.gap * b.weight - a.gap * a.weight || b.questions - a.questions);
  const weak = subjects.filter(row => row.questions >= 8 && row.gap > 0).slice(0, 4);
  const calendar = Array.from({ length: 28 }, (_, index) => {
    const date = shiftDayKey(today, index - 27);
    return { date, ...(byDay.get(date) ?? zero) };
  });
  const week = calendar.slice(-7);
  const peak = Math.max(1, ...week.map(row => row.questions));
  const start = monday(today);
  const current = sum(week.filter(row => row.date >= start));
  const previous = sum(calendar.filter(row => row.date >= shiftDayKey(start, -7) && row.date <= shiftDayKey(today, -7)));
  const streak = currentStudyStreak([...byDay.keys()], today);
  return <div className={s.screen}>
    <header className={s.row}>
      <h1>Desempenho</h1>
      <nav className={s.tabs} aria-label="Filtrar sessões">
        {[["", "Todas"], ["ciclo", "Ciclo"], ["avulsas", "Avulsas"], ["revisoes", "Revisões"]].map(([key, label]) =>
          <Link key={key} aria-current={filter === key ? "page" : undefined} href={key ? "/estatisticas?filtro=" + key : "/estatisticas"}>{label}</Link>)}
      </nav>
    </header>
    <section className={s.paper}>
      <dl className={s.metrics}>
        <div><dt>Questões hoje</dt><dd>{byDay.get(today)?.questions ?? 0}</dd><small>Meta diária de {settings.dailyQuestionsGoal}</small></div>
        <div><dt>Média diária</dt><dd>{numeric(sum(week).questions / 7)}</dd><small>Últimos 7 dias</small></div>
        <div><dt>Aproveitamento</dt><dd>{percent(total.correct, total.questions)}</dd><small><AnswerCounts correct={total.correct} wrong={total.questions - total.correct}/></small></div>
        <div><dt>Tempo total</dt><dd>{hours(total.estimatedMinutes)}</dd><small>{sessions.length} sessões</small></div>
      </dl>
    </section>
    <section className={s.paper}>
      <div className={s.row}><h2>Evolução dos acertos</h2><span className={s.badge}>{compare(current, previous)}</span></div>
      <div className={s.pair}>
        <div className={s.stack}>
          {[current, previous].map((row, i) => <div key={i}>
            <div className={s.row}>
              <b>{i ? "Semana anterior" : "Esta semana"}</b><small>{row.correct} de {row.questions}</small>
              <strong>{percent(row.correct, row.questions)}</strong>
            </div>
            {meter(row, target, i ? "var(--minor)" : "var(--brand)")}
          </div>)}
          <small>Períodos equivalentes · {shortDate(start)} a {shortDate(today)} e {shortDate(shiftDayKey(start,-7))} a {shortDate(shiftDayKey(today,-7))} · Meta de {target}%</small>
        </div>
        <Trend days={calendar.slice(-14)}/>
      </div>
    </section>
    <div className={s.pair}>
      <section className={s.paper}>
        <h2>Acertos por matéria</h2>
        {[...byDiscipline].sort((a,b) => b[1].questions - a[1].questions).map(([name, row], i) =>
          <div className={s.stat} key={name}>
            <div><b>{name}</b><small><AnswerCounts correct={row.correct} wrong={row.questions - row.correct}/></small></div>
            {meter(row, target, "var(--g" + i % 5 + ")")}<strong>{percent(row.correct, row.questions)}</strong>
          </div>)}
        <small>{byDiscipline.size ? "Meta de " + target + "% · Sessões vinculadas a matérias" : "Nenhuma sessão vinculada a uma matéria."}</small>
      </section>
      <section className={s.paper}>
        <div className={s.row}><h2>Prioridade de revisão</h2><Link href="/revisao">Revisões →</Link></div>
        <small>Peso do assunto × distância da meta de {target}% · Mínimo de 8 questões</small>
        {weak.map(row => <div key={row.id} className={s.item}>
          <div>
            <Link href={"/cadernos?assunto=" + row.id}>{row.name}</Link>
            <small>{row.discipline} · Peso {row.weight} · {numeric(row.gap)} p.p. abaixo da meta</small>
            <small><AnswerCounts correct={row.correct} wrong={row.questions - row.correct}/> · <Link href={"/erros?assunto=" + row.id}>Meus erros</Link></small>
          </div>
          <strong>{percent(row.correct, row.questions)}</strong>
        </div>)}
        {!weak.length && <p>Nenhum caderno com 8 ou mais questões abaixo da meta.</p>}
      </section>
    </div>
    <section className={s.paper}>
      <div className={s.row}><h2>Consistência · 28 dias</h2><span className={s.badge}>Sequência de {streak} {streak === 1 ? "dia" : "dias"}</span></div>
      <div className={s.calendar}>
        {calendar.map(row => <div key={row.date} data-active={byDay.has(row.date)} title={shortDate(row.date) + " · " + row.questions + " questões · " + hours(row.estimatedMinutes)}>
          {row.date.slice(-2)}<b>{row.questions || "–"}</b>
        </div>)}
      </div>
      <div className={s.row}><b>Atividade semanal</b><small>Questões nos últimos 7 dias</small></div>
      <div className={s.activity}>{week.map(row => <div key={row.date}>
        {row.questions}<span style={{ height: (row.questions / peak * 52 + 2) + "px" }}/>{shortDate(row.date)}
      </div>)}</div>
    </section>
    <section className={s.paper}>
      <div className={s.row}><h2>Estatísticas detalhadas</h2><Link href="/registros">Ver histórico completo →</Link></div>
      {subjects.map(row => <div className={s.stat} key={row.id}>
        <div><Link href={"/cadernos?assunto=" + row.id}>{row.name}</Link><small>{row.discipline} · {hours(row.estimatedMinutes)} · {row.questions} questões</small></div>
        {meter(row, target)}<strong>{percent(row.correct, row.questions)}</strong>
      </div>)}
      {!subjects.length && <p>Nenhum assunto registrado.</p>}
      <div className={s.row}><small>{guide.name} · Guia completo</small><a href="/api/export/csv"><Download size={16}/> Exportar Dados</a></div>
    </section>
    <div className={s.note}><span>Simulados têm resultados próprios.</span><Link href="/simulados">Ver simulados →</Link></div>
  </div>;
}
