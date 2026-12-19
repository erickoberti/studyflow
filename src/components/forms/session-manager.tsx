"use client";

import { AnswerCounts } from "@/components/answer-counts";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpenCheck, ListChecks, Pencil, Search, ChevronRight, Download, Network, Languages, Cpu, Terminal, Brain } from "lucide-react";
import Link from "next/link";
import s from "@/app/(app)/semana/insights.module.css";
import styles from "@/app/(app)/registros/history-screen.module.css";
import { percent, hours, sum, shortDate } from "@/app/(app)/semana/metrics";
import { normalizeStudySearch } from "@/lib/study-insights";
import { toast } from "sonner";
import { refreshOfflineSnapshotFromServer } from "@/lib/offline/sync";

type SessionItem = {
  id: string;
  cycleEntryId: string | null;
  subjectId: string | null;
  scope: "CYCLE" | "SUBJECT" | "GENERAL";
  date: string;
  questions: number;
  correct: number;
  wrong: number;
  percentage: number;
  estimatedMinutes: number;
  activityType: "QUESTIONS" | "CLASS" | "READING" | "PDF_READING" | "REVIEW";
  notes: string;
  subjectName: string;
  disciplineName: string;
};

type EntryItem = {
  id: string;
  subjectId: string | null;
  orderIndex: number;
  subjectName: string;
  disciplineName: string;
};
type SubjectItem = { id: string; name: string; disciplineName: string };

function dayKeySaoPaulo(dateIso: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(dateIso));
}

function formatPtBr(dateIso: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(dateIso));
}

function sessionIcon(name: string) {
  if (/rede|infraestrutura/i.test(name)) return <Network size={22} />;
  if (/portugu|inglês|língua/i.test(name)) return <Languages size={22} />;
  if (/lógic|raciocínio/i.test(name)) return <Brain size={22} />;
  if (/aplica|desenvolvimento|software|linguagen/i.test(name)) return <Terminal size={22} />;
  if (/plataforma|operaciona|hardware/i.test(name)) return <Cpu size={22} />;
  return <ListChecks size={22} />;
}

export function SessionManager({ sessions, cycleEntries, subjects, initialSubjectId = "", initialEntryId = "" }: { sessions: SessionItem[]; cycleEntries: EntryItem[]; subjects: SubjectItem[]; initialSubjectId?: string; initialEntryId?: string }) {
  const router = useRouter();
  const [localSessions, setLocalSessions] = useState(sessions);
  const [query, setQuery] = useState("");
  const [subjectFilter, setSubjectFilter] = useState(initialSubjectId);
  const [entryFilter, setEntryFilter] = useState(initialEntryId);
  const [period, setPeriod] = useState("all");
  const [activityFilter, setActivityFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    id: "",
    scope: "SUBJECT" as SessionItem["scope"],
    cycleEntryId: cycleEntries[0]?.id ?? "",
    subjectId: cycleEntries[0]?.subjectId ?? null,
    date: new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date()),
    correct: 0,
    wrong: 0,
    estimatedMinutes: 60,
    activityType: "QUESTIONS" as SessionItem["activityType"],
    notes: "",
  });

  const hasQuestionResults = form.activityType === "QUESTIONS" || form.activityType === "REVIEW" || form.scope === "GENERAL";
  const questions = hasQuestionResults ? form.correct + form.wrong : 0;
  const percentage = questions > 0 ? (form.correct / questions) * 100 : 0;

  useEffect(() => {
    setLocalSessions(sessions);
  }, [sessions]);

  const filtered = useMemo(() => {
    const q = normalizeStudySearch(query);
    const today = dayKeySaoPaulo(new Date().toISOString());
    const activitySessions = localSessions.filter(s =>
      (period === "all" || (period === "today" ? dayKeySaoPaulo(s.date) === today : period === "reviews" ? s.activityType === "REVIEW" : s.scope === "SUBJECT")) &&
      (!subjectFilter || s.subjectId === subjectFilter) && (!entryFilter || s.cycleEntryId === entryFilter) && (activityFilter === "all" || (activityFilter === "questions" ? s.activityType === "QUESTIONS" || s.activityType === "REVIEW" : s.activityType !== "QUESTIONS" && s.activityType !== "REVIEW")));
    if (!q) return activitySessions;
    return activitySessions.filter((session) =>
      normalizeStudySearch([session.disciplineName, session.subjectName, session.notes, formatPtBr(session.date), String(session.questions)]
        .join(" "))
        .includes(q),
    );
  }, [localSessions, query, period, activityFilter, subjectFilter, entryFilter]);

  const total = sum(filtered);
  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function startEdit(item: SessionItem) {
    setEditingId(item.id);
    setForm({
      id: item.id,
      scope: item.scope,
      cycleEntryId: item.cycleEntryId ?? "",
      subjectId: item.subjectId,
      date: dayKeySaoPaulo(item.date),
      correct: item.correct,
      wrong: item.wrong,
      estimatedMinutes: item.estimatedMinutes,
      activityType: item.activityType,
      notes: item.notes,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function deleteSession(id: string) {
    const confirmed = window.confirm("Excluir este registro de estudo? Esta ação não pode ser desfeita.");
    if (!confirmed) return;

    try {
      setDeletingId(id);
      const response = await fetch("/api/study-sessions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(data?.message ?? "Erro ao excluir registro.");
        return;
      }

      setLocalSessions((current) => current.filter((item) => item.id !== id));
      if (editingId === id) {
        setEditingId(null);
      }
      toast.success("Registro excluído.");
      void refreshOfflineSnapshotFromServer().catch(() => undefined);
      router.refresh();
    } catch {
      toast.error("Não foi possível excluir agora. Tente novamente.");
    } finally {
      setDeletingId(null);
    }
  }

  async function saveEdit() {
    if (!editingId) {
      toast.error("Selecione um registro para editar.");
      return;
    }

    if (hasQuestionResults && (![form.correct, form.wrong, questions].every(Number.isSafeInteger) || form.correct < 0 || form.wrong < 0)) {
      toast.error("Acertos e erros devem ser números inteiros e não negativos.");
      return;
    }
    if ((form.scope === "CYCLE" && !form.cycleEntryId) || (form.scope === "SUBJECT" && !form.subjectId) || form.estimatedMinutes <= 0 || ((form.activityType === "QUESTIONS" || form.scope === "GENERAL") && questions <= 0)) {
      toast.error("Preencha os dados corretamente.");
      return;
    }

    try {
      setSaving(true);
      const correct = hasQuestionResults ? form.correct : 0;
      const wrong = hasQuestionResults ? form.wrong : 0;
      const response = await fetch("/api/study-sessions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form.scope === "GENERAL" ? {
          scope: "GENERAL", id: form.id, date: form.date, questions, correct, wrong,
          estimatedMinutes: form.estimatedMinutes, notes: form.notes,
        } : {
          id: form.id, cycleEntryId: form.scope === "CYCLE" ? form.cycleEntryId : null, subjectId: form.subjectId ?? undefined, date: form.date, questions, correct, wrong,
          activityType: form.activityType, estimatedMinutes: form.estimatedMinutes, notes: form.notes,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(data?.message ?? "Erro ao salvar alteração.");
        return;
      }

      const selectedEntry = cycleEntries.find((entry) => entry.id === form.cycleEntryId);
      const selectedSubject = subjects.find((subject) => subject.id === form.subjectId);
      if (typeof data?.date !== "string") { router.refresh(); return; }
      const updatedDate = data.date;

      setLocalSessions((current) =>
        [...current]
          .map((item) =>
            item.id === form.id
              ? {
                  ...item,
                  cycleEntryId: form.scope === "CYCLE" ? form.cycleEntryId : null,
                  subjectId: form.scope === "GENERAL" ? null : form.subjectId,
                  date: updatedDate,
                  questions,
                  correct,
                  wrong,
                  percentage,
                  activityType: form.scope === "GENERAL" ? "REVIEW" : form.activityType,
                  estimatedMinutes: form.estimatedMinutes,
                  notes: form.notes,
                  subjectName: form.scope === "GENERAL" ? "Revisão geral" : form.scope === "SUBJECT" ? selectedSubject?.name ?? item.subjectName : selectedEntry?.subjectId === form.subjectId ? selectedEntry.subjectName : item.subjectName,
                  disciplineName: form.scope === "GENERAL" ? "Todas as matérias" : form.scope === "SUBJECT" ? selectedSubject?.disciplineName ?? item.disciplineName : selectedEntry?.subjectId === form.subjectId ? selectedEntry.disciplineName : item.disciplineName,
                }
              : item,
          )
          .sort((a, b) => {
            const byDate = new Date(b.date).getTime() - new Date(a.date).getTime();
            return byDate !== 0 ? byDate : b.id.localeCompare(a.id);
          }),
      );

      toast.success("Registro atualizado.");
      setEditingId(null);
      void refreshOfflineSnapshotFromServer().catch(() => undefined);
      router.refresh();
    } catch {
      toast.error("Não foi possível salvar agora. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={s.screen}>
      <header className={s.row}><h1>Histórico</h1><Link href="/estatisticas">Desempenho →</Link></header>
      {subjectFilter || entryFilter ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border bg-surface px-4 py-2" role="status"><p className="text-sm">{subjectFilter ? `Assunto: ${subjects.find(subject => subject.id === subjectFilter)?.name ?? "selecionado"}` : `Posição: ${cycleEntries.find(entry => entry.id === entryFilter)?.orderIndex ?? "selecionada"}`} · {filtered.length} sessões</p><button className="sf-secondary" onClick={() => { setSubjectFilter(""); setEntryFilter(""); setPage(1); router.replace("/registros"); }}>Ver todo o histórico</button></div> : null}
      {editingId ? (
        <div className={s.paper}>
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <Pencil size={14} /> Editando registro
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
            {form.scope === "GENERAL" ? <div className="rounded-lg bg-primary/10 px-3 py-2 text-xs font-bold text-primary">Revisão geral</div> : <label className="text-xs font-semibold text-textSecondary">
              Atividade
              <select value={form.activityType} onChange={(event) => setForm((value) => ({ ...value, activityType: event.target.value as SessionItem["activityType"] }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-surface px-3 text-sm dark:border-primary/30 dark:bg-elevated"><option value="QUESTIONS">Questões</option><option value="CLASS">Videoaula</option><option value="READING">Lei seca</option><option value="PDF_READING">PDF/material</option><option value="REVIEW">Revisão</option></select>
            </label>}
            <label className="text-xs font-semibold text-textSecondary">
              Data
              <input
                type="date"
                value={form.date}
                onChange={(event) => setForm((value) => ({ ...value, date: event.target.value }))}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-surface px-3 text-sm dark:border-primary/30 dark:bg-elevated"
              />
            </label>
            {form.scope === "CYCLE" ? <label className="text-xs font-semibold text-textSecondary xl:col-span-2">
              Assunto do ciclo
              <select
                value={form.cycleEntryId}
                onChange={(event) => setForm((value) => ({ ...value, cycleEntryId: event.target.value, subjectId: cycleEntries.find((entry) => entry.id === event.target.value)?.subjectId ?? null }))}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-surface px-3 text-sm dark:border-primary/30 dark:bg-elevated"
              >
                {cycleEntries.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    #{entry.orderIndex} - {entry.disciplineName} / {entry.subjectName}
                  </option>
                ))}
              </select>
            </label> : form.scope === "SUBJECT" ? <label className="text-xs font-semibold text-textSecondary xl:col-span-2">Assunto
              <select value={form.subjectId ?? ""} onChange={(event) => setForm((value) => ({ ...value, subjectId: event.target.value || null, cycleEntryId: "" }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-surface px-3 text-sm dark:border-primary/30 dark:bg-elevated">
                <option value="">Selecione um assunto</option>
                {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.disciplineName} / {subject.name}</option>)}
              </select>
            </label> : <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-textSecondary dark:text-textSecondary xl:col-span-2">Sem vínculo com matéria ou ciclo.</div>}
            {hasQuestionResults ? <label className="text-xs font-semibold sf-right">
              Certo
              <input
                type="number"
                min={0}
                step={1}
                value={form.correct}
                onChange={(event) => setForm((value) => ({ ...value, correct: Number(event.target.value) || 0 }))}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-surface px-3 text-sm dark:border-primary/30 dark:bg-elevated"
              />
            </label> : null}
            {hasQuestionResults ? <label className="text-xs font-semibold sf-wrong">
              Errado
              <input
                type="number"
                min={0}
                step={1}
                value={form.wrong}
                onChange={(event) => setForm((value) => ({ ...value, wrong: Number(event.target.value) || 0 }))}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-surface px-3 text-sm dark:border-primary/30 dark:bg-elevated"
              />
            </label> : null}
          </div>

          {hasQuestionResults ? <div aria-live="polite" className="rounded-xl bg-slate-100 p-3 text-sm dark:bg-elevated">
            Total de questões: <strong>{questions}</strong> · Percentual de acertos: <strong>{questions > 0 ? `${percentage.toFixed(1)}%` : "—"}</strong>
          </div> : null}

          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-[180px_1fr]">
            <label className="text-xs font-semibold text-textSecondary">
              Tempo (min)
              <input
                type="number"
                min={1}
                value={form.estimatedMinutes}
                onChange={(event) =>
                  setForm((value) => ({
                    ...value,
                    estimatedMinutes: Number(event.target.value) || 0,
                  }))
                }
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-surface px-3 text-sm dark:border-primary/30 dark:bg-elevated"
              />
            </label>
            <label className="text-xs font-semibold text-textSecondary">
              Observações
              <input
                value={form.notes}
                onChange={(event) => setForm((value) => ({ ...value, notes: event.target.value }))}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-surface px-3 text-sm dark:border-primary/30 dark:bg-elevated"
              />
            </label>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={saveEdit}
              disabled={!editingId || saving}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
            >
              {saving ? "Salvando..." : "Salvar alteração"}
            </button>
            <button
              type="button"
              onClick={cancelEdit}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-textSecondary dark:border-primary/30 dark:text-textSecondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => editingId && deleteSession(editingId)}
              disabled={!editingId || deletingId === editingId}
              className="rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-600 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
            >
              {deletingId === editingId ? "Excluindo..." : "Excluir"}
            </button>
          </div>
        </div>
      ) : null}

      <div className={s.row}>
        <div className={s.tabs} role="group" aria-label="Sessões">
          {[["all","Todas as sessões"],["today","Hoje"],["reviews","Revisões"],["extra","Avulsas"]].map(([key,label]) =>
            <button key={key} aria-pressed={period === key} onClick={() => {setPeriod(key); setPage(1);}}>{label}</button>)}
        </div>
        <Link href="/simulados">Simulados →</Link>
      </div>
      <section className={s.paper} aria-live="polite">
        <dl className={s.metrics}>
          <div><dt>Questões</dt><dd>{total.questions}</dd></div>
          <div><dt>Acertos</dt><dd>{percent(total.correct,total.questions)}</dd></div>
          <div><dt>Horas líquidas</dt><dd>{hours(total.estimatedMinutes)}</dd></div>
          <div><dt>Sessões</dt><dd>{filtered.length}</dd></div>
        </dl>
      </section>
      <section className={s.paper}>
        <div className={s.row}><h2>Sessões registradas</h2><Link href="/semana">Semana →</Link></div>
        <div className={s.row}>
          <label className={styles.search}>
            <span className="sr-only">Filtrar registros por disciplina, assunto ou data</span>
            <Search size={16}/>
            <input value={query} onChange={event => {setQuery(event.target.value); setPage(1);}}
              placeholder="Filtrar por disciplina/assunto/data"/>
          </label>
          <div className={s.tabs} role="group" aria-label="Atividades">
            {[["all","Todas as atividades"],["questions","Questões"],["theory","Teoria"]].map(([id,label]) =>
              <button key={id} aria-pressed={activityFilter === id} onClick={() => {setActivityFilter(id); setPage(1);}}>{label}</button>)}
          </div>
        </div>
        <div>
          {pageItems.map(item => <article key={item.id} className={styles.entry}>
            <div className={styles.identity}>
              <span className={styles.icon}>{item.activityType === "QUESTIONS" ? sessionIcon(item.disciplineName) : <BookOpenCheck size={20}/>}</span>
              <div>
                <b>{item.disciplineName} · <span>{item.subjectName}</span></b>
                <small>
                  <time dateTime={item.date} title={formatPtBr(item.date)}>{shortDate(dayKeySaoPaulo(item.date))}</time>
                  {item.scope === "SUBJECT" && " · Avulsa"} · {{CLASS:"Videoaula", READING:"Lei seca", PDF_READING:"PDF/material", REVIEW:"Revisão", QUESTIONS:"Questões"}[item.activityType]}
                  {item.estimatedMinutes > 0 && " · " + hours(item.estimatedMinutes)}
                  {item.questions > 0 && <> · <AnswerCounts correct={item.correct} wrong={item.wrong}/></>}
                </small>
              </div>
              <strong>{percent(item.correct,item.questions)}</strong>
            </div>
            <details className={"history-details " + styles.details}>
              <summary>Ver detalhes <ChevronRight size={15}/></summary>
              <div className={s.note}>
                <div>
                  <b>{item.subjectName}</b>
                  <p>{formatPtBr(item.date)} · {item.questions} questões</p>
                  {item.notes && <p>{item.notes}</p>}
                </div>
                <div className={s.row}>
                  <button type="button" onClick={() => startEdit(item)}><Pencil size={14}/> Editar</button>
                  <button type="button" onClick={() => deleteSession(item.id)} disabled={deletingId === item.id}>{deletingId === item.id ? "Excluindo..." : "Excluir"}</button>
                </div>
              </div>
            </details>
          </article>)}
          {!pageItems.length && <p>Nenhum registro encontrado.</p>}
        </div>
        <footer className={s.row}>
          <a href="/api/export/csv" title="Exportar o guia completo"><Download size={16}/>Exportar relatório</a>
          {totalPages > 1 && <div className={styles.pages}>
            <button disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Anterior</button>
            <label>Página <select aria-label="Ir para a página" value={currentPage} onChange={event => setPage(Number(event.target.value))}>
              {Array.from({ length: totalPages }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
            </select> de {totalPages}</label>
            <button disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}>Próxima</button>
          </div>}
        </footer>
      </section>
    </div>
  );
}


