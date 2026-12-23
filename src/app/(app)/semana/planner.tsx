"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { DoneStudy, PlannedStudy, WeekDay } from "@/lib/week-plan";
import { disciplineColorStyle } from "@/lib/discipline-color";
import { hours, percent } from "./metrics";
import s from "./planner.module.css";

const short = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
const long = ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"];
const views = ["Semana", "Dia", "Lista", "Resumo"] as const;
type View = (typeof views)[number];
type Block = { id: string; state: "done" | "now" | "planned"; discipline: string; subject: string; minutes: number; result: string; questions: number; position?: number; round?: number };
type Props = {
  week: WeekDay[]; goal: number; weeklyGoal: number; todayKey: string;
  totals: Record<string, number>; examKey: string | null;
  averages: Record<string, number>; children: ReactNode;
};

const count = (value: number) => `${value} ${value === 1 ? "questão" : "questões"}`;
const fromDone = (item: DoneStudy): Block => ({ ...item, state: "done", result: item.questions ? `${item.correct} de ${item.questions}, ${percent(item.correct, item.questions)}` : hours(item.minutes) });
const fromPlan = (item: PlannedStudy): Block => ({ ...item, id: item.key, state: item.now ? "now" : "planned", result: count(item.questions) });
const blocksOf = (day: WeekDay) => [...day.done.map(fromDone), ...day.planned.map(fromPlan)];
const status = { done: "Feito", now: "Agora", planned: "Sugerido" };

export function Planner({ week, goal, weeklyGoal, todayKey, totals, examKey, averages, children }: Props) {
  const todayIndex = Math.max(0, week.findIndex(day => day.today));
  const [view, setView] = useState<View>("Semana");
  const [dayIndex, setDayIndex] = useState(todayIndex);
  const all = week.flatMap(blocksOf);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = all.find(item => item.id === picked) ?? all.find(item => item.state === "now") ?? all[0];
  const done = week.reduce((sum, day) => sum + day.questions, 0);
  const suggested = week.reduce((sum, day) => sum + day.plannedQuestions, 0);
  const first = week[0].date;
  const last = week[6].date;
  const range = `${Number(first.slice(-2))}/${first.slice(5, 7)} a ${Number(last.slice(-2))}/${last.slice(5, 7)}`;
  const day = week[dayIndex];
  const isDay = view === "Dia";

  function openDay(index: number) {
    setDayIndex(index);
    if (view !== "Dia") setView("Dia");
  }
  function block(item: Block, large = false) {
    return <button type="button" key={item.id} className={`${s.block} sf-disc`} data-state={item.state} data-large={large}
      aria-pressed={selected?.id === item.id} onClick={() => setPicked(item.id)}
      style={{ ...disciplineColorStyle(item.discipline), minHeight: large ? undefined : Math.min(190, Math.max(74, Math.round(item.minutes * 1.7))), flexGrow: large ? Math.max(20, item.minutes) : undefined }}>
      {large ? <small>{status[item.state]}, {hours(item.minutes)}</small> : null}
      <b>{item.discipline}</b>
      <span>{item.subject}</span>
      <em>{item.result}</em>
    </button>;
  }

  return <>
    <header className={s.top}>
      <div><h1>Semana</h1><p>{done}{weeklyGoal > 0 ? ` de ${weeklyGoal}` : ""} questões feitas{suggested ? `, mais ${suggested} sugeridas pelo ciclo` : ""}.</p></div>
      <Link href="/registro" className={s.start}>Iniciar próximo estudo</Link>
    </header>
    <div className={s.layout} data-full={view === "Resumo"}>
      <section className={s.board} aria-label="Planejamento da semana">
        <div className={s.head}>
          <div><h2>{isDay ? `${long[dayIndex]}, dia ${Number(day.date.slice(-2))}` : range}</h2>
            <p>{isDay ? day.questions || day.plannedQuestions ? [day.questions && `${count(day.questions)} feitas`, day.plannedQuestions && `${day.plannedQuestions} sugeridas`].filter(Boolean).join(", ") : day.rest ? "Folga" : "Sem sessões" : "Clique em um bloco para ver detalhes, ou em um dia para abri-lo."}</p></div>
          <div className={s.views} role="group" aria-label="Visualização">
            {views.map(item => <button type="button" key={item} aria-pressed={view === item} onClick={() => setView(item)}>{item}</button>)}
          </div>
        </div>
        {view === "Resumo" ? null : <div className={s.days} role="group" aria-label="Dias da semana">
          {week.map((item, index) => <button type="button" key={item.date} onClick={() => openDay(index)} aria-pressed={isDay && index === dayIndex}
            aria-current={item.today ? "date" : undefined} data-rest={item.rest && !item.questions} aria-label={`Abrir ${long[index].toLowerCase()}, dia ${Number(item.date.slice(-2))}`}>
            <span>{short[index]}</span><strong>{Number(item.date.slice(-2))}</strong>
            <small>{item.today ? `${item.questions}/${goal}` : item.questions || (item.rest ? "folga" : item.future ? item.plannedQuestions || "–" : "–")}</small>
          </button>)}
        </div>}
        <div className={s.body}>
          {view === "Semana" ? <div className={s.columns}>
            {week.map((item, index) => {
              const items = blocksOf(item);
              return <div key={item.date} className={s.column} data-empty={!items.length}>
                <h3>{long[index]}, dia {Number(item.date.slice(-2))}</h3>
                {items.map(value => block(value))}
                {!items.length ? <p>{item.rest ? "Folga" : "Sem estudo"}</p> : null}
              </div>;
            })}
          </div> : null}
          {isDay ? blocksOf(day).length ? <div className={s.dayBlocks}>{blocksOf(day).map(value => block(value, true))}</div>
            : <div className={s.rest}><h3>{day.rest ? "Dia de folga" : "Nada registrado"}</h3><p>{day.rest ? "O ciclo não sugere nada aqui. A próxima posição espera o seu próximo dia de estudo." : "Nenhuma sessão foi registrada neste dia."}</p></div> : null}
          {view === "Lista" ? week.map((item, index) => blocksOf(item).length ? <section key={item.date} className={s.list}>
            <h3>{long[index]}, dia {Number(item.date.slice(-2))}</h3>
            {blocksOf(item).map(value => <button type="button" key={value.id} onClick={() => setPicked(value.id)} aria-pressed={selected?.id === value.id}>
              <i className="sf-disc sf-disc-dot" style={disciplineColorStyle(value.discipline)} aria-hidden /><span><b>{value.discipline}</b> {value.subject}</span><small>{hours(value.minutes)}</small><em>{value.result}</em>
            </button>)}
          </section> : null) : null}
          {view === "Resumo" ? children : null}
        </div>
      </section>
      {view === "Resumo" ? null : <aside className={s.side}>
        {selected ? <section className={s.detail} style={disciplineColorStyle(selected.discipline)} aria-live="polite" aria-label="Detalhes do estudo">
          <small>{status[selected.state]}{selected.position ? `, posição ${selected.position}, volta ${selected.round}` : ""}</small>
          <h2>{selected.discipline}</h2>
          <p>{selected.subject}</p>
          <dl>
            <div><dt>{selected.state === "done" ? "Resultado" : "Meta"}</dt><dd>{selected.result}</dd></div>
            <div><dt>{selected.state === "done" ? "Tempo" : "Duração"}</dt><dd>{hours(selected.minutes)}</dd></div>
            <div><dt>Média na matéria</dt><dd>{averages[selected.discipline] === undefined ? "sem questões" : `${averages[selected.discipline]}%`}</dd></div>
          </dl>
          {selected.state === "planned" ? <p className={s.hint}>Sugestão pela ordem do ciclo, pelo seu tempo e pela meta do dia.</p>
            : <Link href={selected.state === "now" ? "/registro" : "/registros"}>{selected.state === "now" ? "Iniciar" : "Ver no histórico"}</Link>}
        </section> : <section className={s.month}><h2>Monte seu ciclo</h2><p>Com o ciclo configurado, a semana se preenche sozinha.</p><Link href="/ciclo">Configurar ciclo</Link></section>}
        <Month todayKey={todayKey} totals={totals} examKey={examKey} />
      </aside>}
    </div>
  </>;
}

function Month({ todayKey, totals, examKey }: { todayKey: string; totals: Record<string, number>; examKey: string | null }) {
  const [offset, setOffset] = useState(0);
  const firstDay = new Date(Date.UTC(Number(todayKey.slice(0, 4)), Number(todayKey.slice(5, 7)) - 1 + offset, 1));
  const prefix = firstDay.toISOString().slice(0, 8);
  const length = new Date(Date.UTC(firstDay.getUTCFullYear(), firstDay.getUTCMonth() + 1, 0)).getUTCDate();
  const blank = (firstDay.getUTCDay() + 6) % 7;
  const title = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(firstDay);
  const best = Math.max(1, ...Object.values(totals));
  const daysToExam = examKey && examKey >= todayKey ? Math.round((Date.parse(examKey) - Date.parse(todayKey)) / 86_400_000) : null;
  return <section className={s.month} aria-label="Calendário de estudos">
    <header><button type="button" aria-label="Mês anterior" disabled={offset <= -2} onClick={() => setOffset(offset - 1)}>‹</button>
      <h2>{title}</h2><button type="button" aria-label="Próximo mês" disabled={offset >= 12} onClick={() => setOffset(offset + 1)}>›</button></header>
    <ol>
      {short.map(name => <li key={name} className={s.weekday} aria-hidden>{name[0]}</li>)}
      {Array.from({ length }, (_, index) => {
        const key = prefix + String(index + 1).padStart(2, "0");
        const value = totals[key] ?? 0;
        const exam = key === examKey;
        return <li key={key} data-today={key === todayKey} data-exam={exam} title={exam ? "Prova" : value ? count(value) : undefined}
          style={{ gridColumnStart: index ? undefined : blank + 1, background: value && key !== todayKey && !exam ? `color-mix(in srgb, var(--tone) ${Math.round(18 + value / best * 42)}%, var(--cardbg))` : undefined }}>
          {index + 1}<span className="sr-only">{exam ? ", prova" : value ? `, ${count(value)}` : ""}</span></li>;
      })}
    </ol>
    <p>{daysToExam !== null ? `${daysToExam === 1 ? "1 dia" : `${daysToExam} dias`} até a prova. ` : ""}Quanto mais forte a cor, mais questões no dia.</p>
  </section>;
}
