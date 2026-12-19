"use client";

import { useState, type ReactNode, type CSSProperties } from "react";
import { ArrowRight, Check, ChevronDown, Play, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { setCyclePosition } from "@/app/actions";
import styles from "@/app/(app)/ciclo/cycle-screen.module.css";

type CyclePosition = {
  position: number;
  matter: string;
  subject: string;
  status: string;
  current: boolean;
  next: boolean;
  completed?: boolean;
  minutes: number;
  entryId: string;
};

function initials(name: string) {
  const words = name.split(/\s+/).filter(word => word.length > 2);
  return (words.length > 1 ? words.map(word => word[0]).join("") : name).slice(0, 4).toUpperCase();
}

function duration(minutes: number) {
  return minutes < 60 ? minutes + " min" : Math.floor(minutes / 60) + "h" + (minutes % 60 ? String(minutes % 60).padStart(2, "0") : "");
}

export function CycleHeader({ round, program }: { round: number; program?: number }) {
  return <header className={styles.header}>
    <div><h1>Ciclo de estudos</h1><p>Volta {round}{program ? " de " + program : " · rodízio por peso"}</p></div>
    <div className={styles.actions}>
      <Link href="/debug/ciclo">Verificar ciclo <ArrowRight size={15} /></Link>
      <Link className="sf-secondary" href="/ciclo/configuracao" title={program ? "Ver e editar a matriz das voltas" : "Planejar quatro voltas · comparar antes de ativar"}><SlidersHorizontal size={15} />Editar ciclo</Link>
    </div>
  </header>;
}

export function CycleOverview({ positions, round, children, goal }: { positions: CyclePosition[]; round: number; children: ReactNode; goal?: number }) {
  const [inspection, inspect] = useState<number>();
  const active = positions.filter(p => p.minutes > 0);
  const current = active.find(p => p.current);
  const selected = positions.find(p => p.position === inspection);
  const next = active.find(p => p.next && !p.current);
  const matters = [...new Set(active.map(item => item.matter))];
  const tone = (matter: string) => "var(--g" + Math.max(0, matters.indexOf(matter) % 5) + ")";
  const total = active.reduce((n, p) => n + p.minutes, 0);
  const pending = active.filter(p => !p.completed).reduce((n, p) => n + p.minutes, 0);
  const count = active.length;
  const unit = 360 / Math.max(count, 1);
  const gap = Math.min(2, unit / 4);
  const index = active.findIndex(p => p.current);
  const angle = ((index + .5) * unit - 90) * Math.PI / 180;
  const metrics = [
    ["Carga da volta", duration(total)],
    goal != null ? ["Concluídas", active.filter(p => p.completed).length + "/" + count] : ["Ativas", count + "/" + positions.length],
    ["Matérias", matters.length],
    goal != null ? ["Restante", duration(pending)] : ["Até o fim", index < 0 ? "—" : duration(active.slice(index).reduce((n, p) => n + p.minutes, 0))],
  ];
  const cols = (max: number) => Math.ceil(positions.length / Math.ceil(positions.length / max));
  if (!count) return <>{children}</>;
  return <>
    <section className={styles.overview}>
      <div className={styles.head}>
        <div className={styles.wheel}>
          <svg viewBox="0 0 200 200" aria-hidden>
            <circle cx="100" cy="100" r="92" fill="var(--disc)" />
            {active.map((p, i) => <circle key={p.position} cx="100" cy="100" r="84" pathLength="360"
              strokeDasharray={`${unit - gap} ${360 - unit + gap}`} transform={`rotate(${-90 + gap / 2 + unit*i} 100 100)`}
              fill="none" stroke={tone(p.matter)} opacity={p.current ? 1 : p.completed || p.status === "Anterior" ? .45 : .8} strokeWidth={p.current ? 20 : 15} />)}
            {current && <circle cx={100+66*Math.cos(angle)} cy={100+66*Math.sin(angle)} r="4" fill="var(--txt)" />}
          </svg>
          <span><strong>{index < 0 ? "—" : index + 1}<small> / {count}</small></strong>volta {round}</span>
        </div>
        <div>
          <dl className={styles.metrics}>{metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          {current && <div className={styles.cards}>{[current, next].map((item, i) => item && <button key={i} onClick={() => inspect(item.position)}>
            <span>{i ? "Próxima" : "Agora"} · {String(item.position).padStart(2, "0")}</span>
            <b><i style={{ background: tone(item.matter) }} />{item.matter}</b>
            <span>{item.subject} · {item.minutes} min</span>
          </button>)}</div>}
        </div>
      </div>
      <nav aria-label="Mapa do ciclo">
        <ol className={styles.map} style={{ "--cols": cols(15), "--midcols": cols(8) } as CSSProperties}>
          {positions.map(item => <li key={item.position}>
            <a href={`#cycle-position-${item.position}`} onClick={event => {
              if (event.ctrlKey || event.metaKey || event.shiftKey) return;
              event.preventDefault();
              inspect(item.position);
              window.history.replaceState(null, "", event.currentTarget.hash);
              requestAnimationFrame(() => document.getElementById("cycle-inspection")?.scrollIntoView({ block: "nearest" }));
            }} title={item.matter + " · " + item.subject} data-current={item.current} data-next={item.next} data-selected={selected === item && !item.current}
              data-paused={!item.minutes} aria-current={item.current ? "step" : undefined} aria-label={`Posição ${item.position}: ${item.matter} → ${item.subject} · ${item.status}`}>
              <b>{String(item.position).padStart(2, "0")}</b><small>{initials(item.matter)}</small>
              {item.current ? <Play size={13} /> : item.completed ? <Check size={13} /> : item.next ? <ArrowRight size={13} /> : <span>{item.minutes ? "·" : "–"}</span>}
            </a>
          </li>)}
        </ol>
        <div className={styles.legend}><span><Play size={13} />Atual</span><span><ArrowRight size={13} />Próxima</span>
          {goal != null && <><span><Check size={13} />Concluída</span><span>{goal} questões planejadas</span></>}
        </div>
      </nav>
    </section>
    <div id="cycle-inspection" className={styles.split}>
      {selected && !selected.current && current ? <section className={styles.inspection} aria-live="polite">
        <p className={styles.eyebrow}>Posição {selected.position} · {selected.status}</p>
        <h2><i style={{ background: tone(selected.matter) }} />{selected.matter}{selected.minutes > 0 && " · " + selected.minutes + " min"}</h2>
        <p>{selected.subject}</p>
        <div className={styles.actions}>
          {selected.minutes > 0 && <form action={setCyclePosition}><input type="hidden" name="entryId" value={selected.entryId} /><button className="sf-secondary">Ir para esta posição <ArrowRight size={15} /></button></form>}
          <a href={`#cycle-position-${selected.position}`} onClick={() => { const details = document.querySelector<HTMLDetailsElement>(`#cycle-position-${selected.position} > details`); if (details) details.open = true; }}>Detalhes</a>
          <button onClick={() => inspect(undefined)}>Voltar à atual</button>
        </div>
      </section> : children}
      <section className={styles.times}>
        <h2>Tempo por matéria</h2>
        {matters.map(name => {
          const minutes = active.filter(p => p.matter === name).reduce((n, p) => n + p.minutes, 0);
          const pct = minutes / total * 100;
          return <div key={name}><p><span><i style={{ background: tone(name) }} />{name}</span><span>{minutes} min · {Math.round(pct)}%</span></p>
            <div><div style={{ width: pct + "%", background: tone(name) }} /></div></div>;
        })}
      </section>
    </div>
  </>;
}

export function CycleSequenceItem({ position, matter, subject, status, current, next, completed, children }: CyclePosition & { children: ReactNode }) {
  return <li id={`cycle-position-${position}`} tabIndex={-1} className={styles.row} data-current={current} data-next={next} data-completed={completed} aria-current={current ? "step" : undefined}>
    <span className={styles.position}>{position}</span>
    <details className={styles.rowContent}>
      <summary aria-label={`Detalhes da posição ${position}: ${matter} → ${subject}`}>
        <span className={styles.rowTitle}><strong>{matter}</strong> <span aria-hidden="true">→</span> {subject}</span>
        <span className={styles.status}>{completed ? <Check size={13} aria-hidden="true" /> : null}{status}</span>
        <ChevronDown size={16} className={styles.disclosure} aria-hidden="true" />
      </summary>
      <div className={styles.rowDetails}>{children}</div>
    </details>
  </li>;
}
