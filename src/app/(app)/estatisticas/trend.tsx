"use client";

import { useState } from "react";
import Link from "next/link";
import { percent, shortDate, type Score } from "../semana/metrics";
import s from "../semana/insights.module.css";

export function Trend({ days }: { days: (Score & { date: string })[] }) {
  const [index, setIndex] = useState(days.length - 1);
  const description = (day: typeof days[number]) => shortDate(day.date) + " · " + (day.questions
    ? day.correct + (day.correct === 1 ? " certa de " : " certas de ") + day.questions + " · " + percent(day.correct, day.questions) : "Sem questões");
  return <div>
    <div className={s.row}><b>Últimos 14 dias</b><Link href="/semana">Semana →</Link></div>
    <div className={s.plot}>
      <div><span>100%</span><span>50%</span><span>0%</span></div>
      {days.map((day,i) => <button key={day.date} aria-label={description(day)} title={description(day)}
        aria-pressed={index === i} onClick={() => setIndex(i)}>
        <span style={{ height: day.questions ? 100 * day.correct / day.questions + "%" : 0, background: day.questions ? "var(--right)" : "var(--bd)" }}/>
        <b>{day.date.slice(-2)}</b>
      </button>)}
    </div>
    <small aria-live="polite">{description(days[index])}</small>
  </div>;
}
