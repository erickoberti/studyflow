"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  LIMIT_ITEMS, LIMIT_TEXT, coverageLabels, coverageSummary, emptyItem, normalize, resolveCoverage, suggestedPriority,
  type Coverage, type CoverageResult, type CycleTarget, type DisciplineImportance, type SyllabusItem, type SyllabusMetadata,
} from "@/lib/vertical-syllabus";
import { SyllabusItemRow } from "@/components/vertical-syllabus-item";
import styles from "./vertical-syllabus.module.css";

type Guide = { id: string; name: string };
type SavedSyllabus = { id: string; contest: string; role: string; year: number; revision: string };
const fields = [
  ["contest", "Concurso", 200], ["agency", "Órgão", 200], ["board", "Banca", 200],
  ["role", "Cargo", 200], ["revision", "Versão ou retificação", 150],
] as const;

function MetadataFields({ guides, metadata, change }: {
  guides: Guide[]; metadata: SyllabusMetadata; change: (data: SyllabusMetadata) => void;
}) {
  return <div className={styles.fields}>
    {fields.map(([name, label, maxLength]) => <label key={name}>{label}
      <input name={name} maxLength={maxLength} required={name === "contest"} value={metadata[name]}
        onChange={event => change({ ...metadata, [name]: event.target.value })} />
    </label>)}
    <label>Ano<input name="year" type="number" min={1900} max={2200} value={metadata.year || ""}
      required onChange={event => change({ ...metadata, year: Number(event.target.value) })} /></label>
    <label>Data da prova<input name="examDate" type="date" value={metadata.examDate}
      onChange={event => change({ ...metadata, examDate: event.target.value })} /></label>
    <label>Ciclo para comparação<select name="studyGuideId" value={metadata.studyGuideId}
      onChange={event => change({ ...metadata, studyGuideId: event.target.value })}>
      <option value="">Sem ciclo</option>
      {guides.map(guide => <option value={guide.id} key={guide.id}>{guide.name}</option>)}
    </select></label>
  </div>;
}

async function submit(options: RequestInit) {
  const response = await fetch("/api/editais", options);
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.id) throw new Error(data?.message ?? "Não foi possível salvar o edital. Tente novamente.");
  return data.id as string;
}

export function SyllabusImport({ guides, activeGuideId }: { guides: Guide[]; activeGuideId: string }) {
  const router = useRouter();
  const [metadata, setMetadata] = useState<SyllabusMetadata>({
    contest: "", agency: "", board: "", role: "", revision: "", year: new Date().getFullYear(), examDate: "", studyGuideId: activeGuideId,
  });
  const [mode, setMode] = useState("file");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function importSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const id = await submit({ method: "POST", body: new FormData(event.currentTarget) });
      router.push(`/editais?edital=${id}`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Falha na importação.");
      setBusy(false);
    }
  }
  return <form className={styles.panel} onSubmit={importSource}>
    <h2>Novo edital</h2>
    <MetadataFields guides={guides} metadata={metadata} change={setMetadata} />
    <fieldset className="mt-5 space-y-3">
      <legend className="font-medium">Origem do conteúdo</legend>
      <div className="flex flex-wrap gap-4">
        <label><input type="radio" name="mode" checked={mode === "file"} onChange={() => setMode("file")} /> Arquivo PDF ou DOCX</label>
        <label><input type="radio" name="mode" checked={mode === "text"} onChange={() => setMode("text")} /> Texto colado</label>
      </div>
      {mode === "file" ? <label className={styles.field}>Arquivo original · até 4 MB
        <input type="file" name="file" accept=".pdf,.docx" required />
      </label> : <label className={styles.field}>Conteúdo programático
        <textarea name="sourceText" rows={7} maxLength={LIMIT_TEXT} placeholder={"Língua Portuguesa: interpretação de textos; acentuação gráfica"} required />
      </label>}
    </fieldset>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <button className="sf-primary mt-4" disabled={busy}>{busy ? "Importando…" : "Importar e verticalizar"}</button>
  </form>;
}

function CoveragePanel({ rows, importance }: { rows: Row[]; importance: DisciplineImportance[] }) {
  const total = coverageSummary(rows.map(row => row.result));
  const disciplines = new Map<string, typeof rows>();
  for (const row of rows) {
    const group = disciplines.get(row.item.discipline) ?? [];
    group.push(row);
    disciplines.set(row.item.discipline, group);
  }
  const topics = new Set(rows.map(({ item }) => JSON.stringify([normalize(item.discipline), normalize(item.topic)]))).size;
  const subtopics = new Set(rows.filter(({ item }) => item.subtopic).map(({ item }) =>
    JSON.stringify([normalize(item.discipline), normalize(item.topic), normalize(item.subtopic)]))).size;
  const percent = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
  return <section className={styles.panel} aria-labelledby="coverage-heading">
    <h2 id="coverage-heading">Cobertura e progresso</h2>
    <p className="text-sm text-textSecondary">{disciplines.size} disciplinas · {topics} assuntos · {subtopics} subassuntos</p>
    <div className={styles.metrics}>
      <div><strong>{rows.length ? percent(total.coveredPercent) : "—"}</strong><p>Cobertura do ciclo</p>
        <progress aria-label="Cobertura do ciclo" value={total.coveredPercent} max={100} /></div>
      <div><strong>{rows.length ? percent(total.studiedPercent) : "—"}</strong><p>Progresso de estudo · {total.studied} itens</p>
        <progress aria-label="Progresso de estudo" value={total.studiedPercent} max={100} /></div>
      <div><strong>{total.accuracy === null ? "—" : percent(total.accuracy)}</strong><p>Aproveitamento · {total.questions} questões</p></div>
    </div>
    <div className={styles.statuses}>{Object.entries(coverageLabels).map(([status, label]) =>
      <span key={status} data-status={status}>{label} · {total.counts[status as Coverage]}</span>)}</div>
    {disciplines.size > 0 && <details className="mt-4">
      <summary className="cursor-pointer font-medium">Cobertura por disciplina</summary>
      <div className="mt-2 divide-y">{[...disciplines].map(([discipline, group]) => {
        const { counts, coveredPercent } = coverageSummary(group.map(row => row.result));
        const reported = importance.find(value => normalize(value.discipline) === normalize(discipline));
        const weights = group.flatMap(({ item }) => item.weight === null ? [] : [item.weight]);
        const questions = group.flatMap(({ item }) => item.questions === null ? [] : [item.questions]);
        return <div key={discipline} className="py-3">
          <p className="font-medium">{discipline} · {percent(coveredPercent)}</p>
          <progress aria-label={`Cobertura em ${discipline}`} value={coveredPercent} max={100} />
          <p className="text-sm text-textSecondary">{counts.COVERED}/{group.length} cobertos · {counts.PARTIAL} parciais · {counts.MISSING} ausentes · {counts.UNCERTAIN} a confirmar</p>
          {!!(reported || weights.length || questions.length) && <p className="text-sm text-textSecondary">
            {reported?.weight != null ? `Peso da disciplina: ${reported.weight.toLocaleString("pt-BR")}. `
              : weights.length > 0 && `Soma dos pesos informados: ${weights.reduce((a, b) => a + b, 0).toLocaleString("pt-BR")} (${weights.length} itens). `}
            {reported?.questions != null ? `Questões da disciplina: ${reported.questions}.`
              : questions.length > 0 && `Questões informadas: ${questions.reduce((a, b) => a + b, 0)} (${questions.length} itens).`}
          </p>}
        </div>;
      })}</div>
    </details>}
    <details className="mt-3 text-sm text-textSecondary">
      <summary className="cursor-pointer">Como calculamos</summary>
      <p className="mt-2">Cada linha vale um item. A cobertura divide os itens cobertos pelo total. O progresso divide os itens cobertos ou parciais com sessão em um assunto vinculado pelo mesmo total. As sessões são do guia selecionado. O aproveitamento divide acertos por questões e conta cada assunto do ciclo uma vez. A prioridade sugerida começa pelos itens ausentes.</p>
    </details>
  </section>;
}

type Row = { item: SyllabusItem; result: CoverageResult };
const cycleOrder = (row: Row) => row.result.links[0]?.target.position ?? Infinity;
const originalOrder = (a: Row, b: Row) => a.item.originalOrder - b.item.originalOrder;

export function SyllabusEditor({ id, version, metadata: initialMetadata, items: initialItems, importance: initialImportance, sourceName, warnings, guides, targets, saved }: {
  id: string; version: number; metadata: SyllabusMetadata; items: SyllabusItem[];
  importance: DisciplineImportance[];
  sourceName: string | null; warnings: string[]; guides: Guide[]; targets: CycleTarget[]; saved: SavedSyllabus[];
}) {
  const router = useRouter();
  const [metadata, setMetadata] = useState(initialMetadata);
  const [items, setItems] = useState(initialItems);
  const [importance, setImportance] = useState(initialImportance);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [query, setQuery] = useState("");
  const [discipline, setDiscipline] = useState("");
  const [coverage, setCoverage] = useState("");
  const [order, setOrder] = useState("original");
  const [gaps, setGaps] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [openItem, setOpenItem] = useState("");
  const pendingGuide = metadata.studyGuideId !== initialMetadata.studyGuideId;
  const targetIndex = useMemo(() => new Map(targets.map(target => [target.key, target])), [targets]);
  const rows = useMemo(() => items.map(item => ({ item, result: resolveCoverage(item, targets, targetIndex) })), [items, targets, targetIndex]);
  const disciplines = [...new Set(items.map(item => item.discipline))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const importanceByDiscipline = new Map(importance.map(entry => [normalize(entry.discipline), entry]));
  const importanceLabels = new Map([...disciplines, ...importance.map(entry => entry.discipline)].map(name => [normalize(name), name]));
  const normalizedQuery = normalize(query);
  const visible = rows.filter(({ item, result }) =>
    (!gaps || result.status === "MISSING" || result.status === "PARTIAL") &&
    (!discipline || discipline === item.discipline) && (!coverage || coverage === result.status) &&
    normalize([item.discipline, item.topic, item.subtopic].join(" ")).includes(normalizedQuery),
  );
  if (order === "original") visible.sort(originalOrder);
  if (order === "cycle") visible.sort((a, b) => cycleOrder(a) - cycleOrder(b) || originalOrder(a, b));
  if (order === "discipline") visible.sort((a, b) => a.item.discipline.localeCompare(b.item.discipline, "pt-BR") || originalOrder(a, b));
  if (order === "priority") visible.sort((a, b) => suggestedPriority(a.item, a.result.status) - suggestedPriority(b.item, b.result.status) || originalOrder(a, b));

  // Consecutive blocks retain the selected order even when multiple disciplines alternate.
  const groups: { discipline: string; rows: Row[] }[] = [];
  for (const row of visible) {
    if (groups.at(-1)?.discipline !== row.item.discipline) groups.push({ discipline: row.item.discipline, rows: [] });
    groups.at(-1)?.rows.push(row);
  }
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    // Next handles in-app links without firing beforeunload.
    const guardNavigation = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest("a");
      const leaving = link && !link.hasAttribute("download") && !link.target &&
        link.origin === location.origin && !link.pathname.startsWith("/api/") &&
        !link.getAttribute("href")?.startsWith("#");
      if ((leaving || event.target.closest("button[data-ends-session]")) &&
          !window.confirm("Descartar as alterações ainda não salvas?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const guardGuide = (event: SubmitEvent) => {
      if (event.target instanceof HTMLFormElement && event.target.hasAttribute("data-switch-guide") &&
          !window.confirm("Trocar de guia e descartar as alterações do edital?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener("click", guardNavigation, true);
    document.addEventListener("submit", guardGuide, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", guardNavigation, true);
      document.removeEventListener("submit", guardGuide, true);
    };
  }, [dirty]);

  function revise(next: SyllabusItem[]) {
    setItems(next);
    setDirty(true);
    setError("");
  }
  function edit(item: SyllabusItem) {
    revise(items.map(row => row.id === item.id ? item : row));
  }
  function add(from?: SyllabusItem) {
    if (items.length >= LIMIT_ITEMS) { setError("O edital atingiu o limite de 800 itens."); return; }
    const item = emptyItem(crypto.randomUUID());
    const index = from ? items.indexOf(from) + 1 : items.length;
    const inserted = from
      ? { ...from, id: item.id, subtopic: "", weight: null, questions: null, reviewed: false, manualLinks: null, coverage: null, proposal: "", proposalKind: "" as const }
      : { ...item, originalOrder: Math.max(-1, ...items.map(row => row.originalOrder)) + 1 };
    const next = [...items];
    next.splice(index, 0, inserted);
    revise(next);
    setQuery("");
    setDiscipline("");
    setCoverage("");
    setGaps(false);
    setOpenItem(item.id);
  }
  function move(item: SyllabusItem, step: number) {
    const index = items.indexOf(item);
    const next = [...items];
    const adjacent = next[index + step];
    if (!adjacent) return;
    next[index] = adjacent;
    next[index + step] = item;
    revise(next);
  }
  function merge() {
    const group = items.filter(item => selected.includes(item.id));
    const first = group[0];
    if (group.length < 2 || group.some(item => item.discipline !== first.discipline)) {
      setError("Selecione pelo menos dois itens da mesma disciplina.");
      return;
    }
    const original = group.map(item => item.original).filter(Boolean).join("\n");
    const notes = group.flatMap(item => [
      item.notes, item.proposal, item.page ? `Página ${item.page}` : "", item.section,
      item.weight === null ? "" : `Peso registrado: ${item.weight}`,
      item.questions === null ? "" : `Questões registradas: ${item.questions}`,
    ].filter(Boolean)).join("\n");
    const names = [...new Set(group.map(item => item.subtopic || item.topic))].join("; ");
    if (original.length > LIMIT_TEXT || notes.length > 3000 || names.length > 1500) {
      setError("A seleção excede o tamanho de um item. Agrupe menos itens.");
      return;
    }
    const merged: SyllabusItem = {
      ...first, original, notes, subtopic: names, originalOrder: Math.min(...group.map(item => item.originalOrder)),
      page: group.every(item => item.page === first.page) ? first.page : null,
      section: group.every(item => item.section === first.section) ? first.section : "",
      weight: null, questions: null, manualLinks: null, coverage: null, reviewed: false,
      reviewMarked: group.some(item => item.reviewMarked), proposal: "", proposalKind: "",
    };
    revise(items.flatMap(item => item === first ? [merged] : selected.includes(item.id) ? [] : [item]));
    setSelected([]);
    setOpenItem(first.id);
  }
  async function save() {
    setError("");
    setBusy(true);
    try {
      await submit({
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, version, metadata, items, importance }),
      });
      setDirty(false);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Falha ao salvar.");
      setBusy(false);
    }
  }
  function leave() {
    return !dirty || window.confirm("Descartar as alterações ainda não salvas?");
  }
  return <>
    <div className="flex flex-wrap items-end gap-3">
      <label className={styles.field}>Edital selecionado<select value={id} onChange={event => {
        if (leave()) router.push(`/editais?edital=${event.target.value}`);
      }}>{saved.map(entry => <option key={entry.id} value={entry.id}>
        {entry.contest} · {entry.year}{entry.role && ` · ${entry.role}`}{entry.revision && ` · ${entry.revision}`}
      </option>)}</select></label>
      <Link className="sf-secondary" href="/editais">Importar outro edital</Link>
    </div>

    {pendingGuide ? <p className={styles.warning}>Ao salvar, a comparação será refeita para o ciclo selecionado e os vínculos manuais do ciclo anterior serão removidos deste edital.</p>
      : !metadata.studyGuideId ? <p className={styles.warning}>Selecione um ciclo nos dados do edital para calcular cobertura e progresso.</p>
        : <CoveragePanel rows={rows} importance={importance} />}

    <details className={styles.panel}>
      <summary className="cursor-pointer font-semibold">Dados do edital · {initialMetadata.contest}</summary>
      <MetadataFields guides={guides} metadata={metadata} change={data => { setMetadata(data); setDirty(true); }} />
    </details>
    {importanceLabels.size > 0 && <details className={styles.panel}>
      <summary className="cursor-pointer font-semibold">Pesos e questões por disciplina</summary>
      <p className="mt-2 text-sm text-textSecondary">Informe apenas os totais publicados para a disciplina. Valores por assunto podem ser editados no item.</p>
      {[...importanceLabels].map(([key, name]) => {
        const entry = importanceByDiscipline.get(key) ?? { discipline: name, original: "", weight: null, questions: null };
        function change(field: "weight" | "questions", value: number | null) {
          const edited = { ...entry, [field]: value };
          setImportance(previous => [...previous.filter(row => normalize(row.discipline) !== key),
            ...(edited.weight !== null || edited.questions !== null || edited.original ? [edited] : []),
          ]);
          setDirty(true);
        }
        return <fieldset className="mt-3 rounded-control border p-3" key={key} disabled={busy}>
          <legend className="px-1 text-sm font-medium">{name}</legend>
          {entry.original && <p className="text-sm text-textSecondary">{entry.original}</p>}
          <div className={styles.fields}>
            <label>Peso da disciplina<input type="number" min={0} max={1000000} step="any" value={entry.weight ?? ""}
              onChange={event => change("weight", event.target.value === "" ? null : event.target.valueAsNumber)} /></label>
            <label>Questões da disciplina<input type="number" min={0} max={100000} value={entry.questions ?? ""}
              onChange={event => change("questions", event.target.value === "" ? null : event.target.valueAsNumber)} /></label>
          </div>
        </fieldset>;
      })}
    </details>}
    <div className={styles.source}>
      <a className="sf-secondary" href={`/api/editais?arquivo=${id}`}>{sourceName ? "Baixar arquivo original" : "Baixar texto original"}</a>
      {sourceName && <span className="break-all text-sm text-textSecondary">{sourceName}</span>}
    </div>
    {warnings.length > 0 && <aside className={styles.warning} aria-label="Avisos de extração">
      <strong>Revise a extração</strong><ul className="mt-1 list-disc pl-5">{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
    </aside>}
    <section className={styles.panel} aria-labelledby="items-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="items-heading">{gaps ? "O que falta estudar?" : "Conteúdo programático"}</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="sf-secondary" aria-pressed={gaps} onClick={() => { setGaps(!gaps); setCoverage(""); setSelected([]); }}>
            {gaps ? "Todos os itens" : "O que falta estudar?"}
          </button>
          <button type="button" className="sf-secondary" disabled={busy} onClick={() => add()}>Adicionar item</button>
        </div>
      </div>
      <div className={styles.fields}>
        <label>Pesquisar assuntos<input value={query} onChange={event => setQuery(event.target.value)} type="search" /></label>
        <label>Disciplina<select value={discipline} onChange={event => setDiscipline(event.target.value)}>
          <option value="">Todas</option>{disciplines.map(value => <option key={value}>{value}</option>)}
        </select></label>
        <label>Cobertura<select value={coverage} onChange={event => setCoverage(event.target.value)}>
          <option value="">Todos os estados</option>{Object.entries(coverageLabels).filter(([key]) => !gaps || key === "PARTIAL" || key === "MISSING")
            .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Ordenar por<select value={order} onChange={event => setOrder(event.target.value)}>
          <option value="original">Ordem original</option><option value="cycle">Ordem do ciclo</option>
          <option value="discipline">Disciplina</option><option value="priority">Prioridade de estudo</option><option value="manual">Ordem personalizada</option>
        </select></label>
      </div>
      <div className="mb-3 mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-textSecondary" aria-live="polite">{visible.length} de {items.length} itens</p>
        {selected.length > 0 && <button type="button" className="sf-secondary" disabled={busy || selected.length < 2} onClick={merge}>Agrupar selecionados ({selected.length})</button>}
      </div>
      {!visible.length && <p className="py-3 text-textSecondary">Nenhum item para exibir.</p>}
      <fieldset disabled={busy} className="min-w-0">
        {groups.map((group, index) => <details open className={styles.discipline} key={group.rows[0].item.id}>
          <summary><i style={{ background: "var(--g" + index % 5 + ")" }} />{group.discipline}
            <span>{group.rows.length} itens{!pendingGuide && metadata.studyGuideId && " · " + coverageSummary(group.rows.map(row => row.result)).studied + " vistos"}</span>
          </summary>
          <table className={styles.table}>
            <thead><tr><th scope="col">Assunto e detalhes</th><th scope="col">Cobertura</th><th scope="col">Prioridade</th></tr></thead>
            <tbody>{group.rows.map(({ item, result }) =>
              <SyllabusItemRow key={item.id} item={item} result={result} allTargets={targets} targetsByKey={targetIndex}
                syllabusId={id} guideId={pendingGuide ? "" : initialMetadata.studyGuideId}
                open={openItem === item.id} toggle={open => setOpenItem(open ? item.id : "")}
                onChange={edit} onSplit={() => add(item)}
                onRemove={() => {
                  if (window.confirm("Remover este item do edital?")) {
                    revise(items.filter(row => row.id !== item.id));
                    setSelected(selected.filter(key => key !== item.id));
                  }
                }}
                move={order === "manual" ? step => move(item, step) : undefined}
                selected={selected.includes(item.id)}
                select={checked => setSelected(previous => checked ? [...previous, item.id] : previous.filter(key => key !== item.id))}
              />)}</tbody>
          </table>
        </details>)}
      </fieldset>
    </section>
    <div className={styles.save}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm text-textSecondary">{dirty ? "Alterações por salvar" : "Edital salvo"}</p>
        <button type="button" className="sf-primary" disabled={!dirty || busy} onClick={save}>{busy ? "Salvando…" : "Salvar edital"}</button>
      </div>
    </div>
  </>;
}
