"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import type { WeekDay } from "@/lib/week-plan";
import { disciplineColorStyle } from "@/lib/discipline-color";
import styles from "./agora.module.css";

const short = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
const long = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const plural = (value: number) => `${value} ${value === 1 ? "questão" : "questões"}`;

/** Faixa de dias do Agora. Escolher um dia troca só o plano mostrado, nunca o próximo estudo. */
export function DayBoard({ week, goal, children, aside }: { week: WeekDay[]; goal: number; children: ReactNode; aside: ReactNode }) {
  const todayIndex = Math.max(0, week.findIndex(day => day.today));
  const [selected, setSelected] = useState(todayIndex);
  const day = week[selected];
  const total = Math.max(1, [...day.done, ...day.planned].reduce((sum, item) => sum + Math.max(1, item.questions), 0));
  return <>
    <div className={styles.days} role="group" aria-label="Semana atual">
      {week.map((item, index) => <button type="button" key={item.date} onClick={() => setSelected(index)}
        aria-pressed={index === selected} aria-current={item.today ? "date" : undefined} data-rest={item.rest && !item.questions}
        aria-label={`${long[index]}, dia ${Number(item.date.slice(-2))}: ${item.questions ? `${plural(item.questions)} feitas` : item.future && item.plannedQuestions ? `${plural(item.plannedQuestions)} sugeridas` : item.rest ? "folga" : "sem registro"}`}>
        <span>{short[index]}</span>
        <strong>{Number(item.date.slice(-2))}</strong>
        <small>{item.today ? `${item.questions}/${goal}` : item.questions || (item.rest ? "folga" : item.future ? item.plannedQuestions || "–" : "–")}</small>
      </button>)}
    </div>
    {children}
    <div className={styles.trio}>
      <section className={styles.panel} aria-label={day.today ? "Plano de hoje" : `Plano de ${long[selected]}`}>
        <header><h2>{day.today ? "Hoje" : `${long[selected]}, dia ${Number(day.date.slice(-2))}`}</h2>
          <span>{day.today ? `${day.questions} de ${plural(goal)}` : day.questions ? plural(day.questions) : day.plannedQuestions ? `${plural(day.plannedQuestions)} sugeridas` : ""}</span></header>
        {day.done.length + day.planned.length ? <>
          <div className={styles.split} aria-hidden>
            {day.done.map(item => <i key={item.id} className="sf-disc" data-done style={{ ...disciplineColorStyle(item.discipline), flexGrow: Math.max(1, item.questions) / total }} />)}
            {day.planned.map(item => <i key={item.key} className="sf-disc" style={{ ...disciplineColorStyle(item.discipline), flexGrow: Math.max(1, item.questions) / total }} />)}
          </div>
          <ul className={styles.rows}>
            {day.done.map(item => <li key={item.id}><i className="sf-disc sf-disc-dot" style={disciplineColorStyle(item.discipline)} aria-hidden /><p><b>{item.discipline}</b> {item.subject}</p><strong>{item.questions ? `${item.correct} de ${item.questions}` : `${item.minutes} min`}</strong></li>)}
            {day.planned.map(item => <li key={item.key}><i className="sf-disc sf-disc-dot" style={disciplineColorStyle(item.discipline)} aria-hidden /><p><b>{item.discipline}</b> {item.subject}</p><span>{item.now ? "agora" : plural(item.questions)}</span></li>)}
          </ul>
        </> : <p className={styles.empty}>{day.rest ? "Dia de folga. O ciclo continua no próximo dia de estudo." : "Sem sessões registradas neste dia."}</p>}
        <Link href="/semana" className={styles.wide}>Abrir a semana</Link>
      </section>
      {aside}
    </div>
  </>;
}

export function ReviewDone({ id, subject }: { id: string; subject: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function complete() {
    setBusy(true);
    try {
      const response = await fetch("/api/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action: "complete" }) });
      if (!response.ok) throw new Error();
      toast.success("Revisão concluída.");
      router.refresh();
    } catch {
      toast.error("Não foi possível concluir. Sua revisão não foi alterada.");
      setBusy(false);
    }
  }
  return <button type="button" disabled={busy} onClick={complete} aria-label={`Marcar ${subject} como revisado`}>Revisei</button>;
}
