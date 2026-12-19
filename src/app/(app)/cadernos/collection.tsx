"use client";

import { AnswerCounts } from "@/components/answer-counts";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import styles from "./collection.module.css";

type Book = {
  id: string; name: string; group: string | null; discipline: string; index: number;
  visits: number; questions: number; correct: number; wrong: number; active: boolean;
  references: ReactNode; search: string;
};

function normalize(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function Collection({ books, selected }: { books: Book[]; selected: string }) {
  const initial = books.find(b => b.id === selected);
  const [filter, setFilter] = useState(initial?.discipline ?? "");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(selected);
  const disciplines = [...new Set(books.map(b => b.discipline))];
  const needle = normalize(query.trim());
  const visible = books.filter(b => (!filter || filter === b.discipline) &&
    normalize([b.name, b.discipline, b.group, b.search].join(" ")).includes(needle));
  const rows = initial && visible.includes(initial) ? [initial, ...visible.filter(b => b !== initial)] : visible;
  return <>
    <label className={styles.search}><Search size={17} />
      <input type="search" aria-label="Pesquisar cadernos" value={query} placeholder="Pesquisar assunto, matéria ou referência do TEC"
        onChange={e => setQuery(e.target.value)} /></label>
    <div className={styles.tabs} role="group" aria-label="Filtrar por matéria">
      {["", ...disciplines].map(name => <button key={name} aria-pressed={name === filter} onClick={() => setFilter(name)}>{name || "Todas"}</button>)}
    </div>
    <section>
      <div className={styles.heading}><h2>{filter || "Todas as matérias"}</h2>
        <p aria-live="polite">{visible.filter(b => b.visits).length} de {visible.length} iniciados</p></div>
      {!rows.length && <p className="mt-4">Nenhum caderno encontrado. <button onClick={() => {setFilter(""); setQuery("");}}>Limpar filtros</button></p>}
      {rows.map(b => <article key={b.id}>
        <button className={styles.row} aria-expanded={open === b.id} aria-controls={"book-" + b.id} onClick={() => setOpen(open === b.id ? "" : b.id)}>
          <span>{String(b.index).padStart(2, "0")}</span>
          <span><b>{b.name}</b><small>{!filter && b.discipline + " · "}{b.group && b.group + " · "}{!b.active && "Pausado · "}
            {b.visits === 1 ? "1 passagem" : b.visits + " passagens"} · {b.questions} questões</small></span>
          <b>{b.questions ? Math.round(100 * b.correct / b.questions) + "%" : "—"}</b><ChevronRight size={16} />
        </button>
        <div hidden={open !== b.id} id={"book-" + b.id} className={styles.details}>
          <p><AnswerCounts correct={b.correct} wrong={b.wrong}/></p>
          {b.references}
          <div><Link href={`/registros?assunto=${b.id}`}>Ver histórico</Link>
            <Link href={`/erros?assunto=${b.id}`}>Ver erros</Link></div>
        </div>
      </article>)}
    </section>
  </>;
}
