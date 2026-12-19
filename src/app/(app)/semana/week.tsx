"use client";

import { AnswerCounts } from "@/components/answer-counts";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { shiftDayKey, weekdayFromDayKey } from "@/lib/daily-goals";
import { compare, days, hours, monday, numeric, percent, shortDate, sum, type Score } from "./metrics";
import s from "./insights.module.css";

type Props = {
  today: string;
  sessions: (Score & { name: string; date: string; id: string })[];
  goal: number;
  daily: number;
  active: number[];
  target: number;
  children: ReactNode;
};

export function Week({ today, sessions, goal, daily, active, target, children }: Props) {
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState(weekdayFromDayKey(today) - 1);
  const start = shiftDayKey(monday(today), offset);
  const week = days.map((label, i) => {
    const date = shiftDayKey(start, i);
    const items = sessions.filter(item => item.date === date);
    return { date, label, items, ...sum(items) };
  });
  const max = Math.max(1, ...week.map(day => day.questions));
  const total = sum(week);
  const count = week.filter(day => day.items.length).length;
  const end = offset ? week[6].date : today;
  const previous = sum(sessions.filter(item => item.date >= shiftDayKey(start, -7) && item.date <= shiftDayKey(end, -7)));
  const day = week[selected];
  const planned = active.includes(selected + 1);
  const fullDate = new Date(day.date).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "UTC" });
  const delta = total.questions - previous.questions;
  return <>
    <header className={s.row}>
      <div className={s.row}><h1>Semana</h1><Link href="/semana/agenda">Ver agenda</Link></div>
      <div className={s.tabs} role="group" aria-label="Semana exibida">
        {[-7, 0].map(value => {
          const first = shiftDayKey(monday(today), value);
          return <button key={value} onClick={() => setOffset(value)} aria-pressed={offset === value}>
            {shortDate(first)} – {shortDate(shiftDayKey(first, 6))}
          </button>;
        })}
      </div>
    </header>
    <section className={s.paper}>
      <dl className={s.metrics}>
        <div><dt>Questões</dt><dd>{numeric(total.questions)} <em>/ {numeric(goal)}</em></dd><small>{percent(total.questions, goal)} da meta</small></div>
        <div><dt>Aproveitamento</dt><dd>{percent(total.correct, total.questions)}</dd><small>{total.correct} de {total.questions} · meta {target}%</small></div>
        <div><dt>Dias estudados</dt><dd>{count}</dd><small>{active.length} planejados · {daily} questões/dia</small></div>
        <div><dt>Média por dia ativo</dt><dd>{count ? numeric(total.questions / count) : "—"}</dd><small>questões</small></div>
      </dl>
      <div className={s.track}><span style={{ width: (goal ? Math.min(100, total.questions / goal * 100) : 0) + "%" }}/></div>
      <div className={s.row}><h2>Volume por dia</h2><Link href="/metas">Ajustar metas</Link></div>
      <div className={s.volume} role="group" aria-label="Selecionar dia da semana">
        {week.map((value, i) => <button key={value.date} onClick={() => setSelected(i)} aria-pressed={i === selected}
          aria-label={value.label + " " + shortDate(value.date) + " · " + value.questions + (value.questions === 1 ? " questão" : " questões") + " · " + value.correct + (value.correct === 1 ? " certa" : " certas") + " · " + (value.questions - value.correct) + (value.questions - value.correct === 1 ? " errada" : " erradas")}>
          <b>{value.questions || "–"}</b>
          <span className={s.column} data-empty={!value.questions}>
            <span style={{ height: (value.questions - value.correct) * 100 / max + "%", background: "var(--wrong)" }}/>
            <span style={{ height: value.correct * 100 / max + "%", background: "var(--right)" }}/>
          </span>
          <span>{value.label} <strong>{value.date.slice(-2)}</strong></span>
        </button>)}
      </div>
      <div className={s.row}>
        <div className={s.legend}><span className="sf-right">Certas</span><span className="sf-wrong">Erradas</span></div>
        <small><AnswerCounts correct={total.correct} wrong={total.questions - total.correct}/>{total.estimatedMinutes > 0 && " · " + hours(total.estimatedMinutes)}</small>
      </div>
      <div className={s.note}>
        {previous.questions && total.questions ? <>
          <span>{shortDate(start)} a {shortDate(end)} vs. semana anterior · {percent(previous.correct, previous.questions)} → {percent(total.correct, total.questions)}</span>
          <b>{delta > 0 ? "+" : ""}{delta} {Math.abs(delta) === 1 ? "questão" : "questões"} · {compare(total, previous)}</b>
        </> : <>
          <span>{shortDate(start)} a {shortDate(end)}</span>
          <span>{total.questions ? "Sem questões na semana anterior para comparar." : "Sem questões neste período."}</span>
        </>}
      </div>
    </section>
    <div className={s.pair}>
      <section className={s.paper} aria-live="polite">
        <div className={s.row}>
          <h2>{fullDate.charAt(0).toUpperCase() + fullDate.slice(1)}</h2>
          <span className={s.badge}>{day.questions ? percent(day.correct, day.questions) + " de acerto" : day.items.length ? hours(day.estimatedMinutes) : !planned ? "Descanso" : day.date > today ? "Previsto" : "Sem registro"}</span>
        </div>
        {day.items.map(item => <div key={item.id} className={s.item}>
          <div><b>{item.name}</b><small>
            {item.estimatedMinutes > 0 && hours(item.estimatedMinutes)}
            {item.estimatedMinutes > 0 && item.questions > 0 && " · "}
            {item.questions > 0 && <AnswerCounts correct={item.correct} wrong={item.questions - item.correct}/>}
          </small></div>
          <strong>{percent(item.correct, item.questions)}</strong>
        </div>)}
        {!day.items.length && <p>{day.date > today ? planned ? "Dia de estudo planejado. Siga a ordem do ciclo." : "Dia livre." : "Sem sessões registradas."}</p>}
        <Link href="/registros">Consultar histórico →</Link>
      </section>
      {children}
    </div>
  </>;
}
