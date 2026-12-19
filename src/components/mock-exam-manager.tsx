"use client";

import { AnswerCounts } from "@/components/answer-counts";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Entry, Jump, PageTitle, PanelTitle, Summary } from "./horizon-resources";
import ui from "./horizon-resources.module.css";
import { ClipboardCheck, Plus, Scale, Send, X } from "lucide-react";
import { distributeQuestionsByWeight } from "@/lib/phase-five";

type Discipline = { id: string; name: string; weight: number };
type Exam = { id: string; title: string; takenAt: string; durationMinutes: number; totalQuestions: number; correct: number; wrong: number; percentage: number; notes: string | null; results: Array<{ id: string; questions: number; correct: number; percentage: number; discipline: { name: string } }> };

export function MockExamManager({ disciplines, exams }: { disciplines: Discipline[]; exams: Exam[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [total, setTotal] = useState(100);
  const [rows, setRows] = useState(() => distributeQuestionsByWeight(100, disciplines).map((item) => ({ disciplineId: item.id, questions: item.questions, correct: 0 })));
  const [message, setMessage] = useState<string | null>(null);
  const calculated = useMemo(() => ({ questions: rows.reduce((sum, row) => sum + row.questions, 0), correct: rows.reduce((sum, row) => sum + row.correct, 0) }), [rows]);

  function redistribute() {
    setRows(distributeQuestionsByWeight(total, disciplines).map((item) => ({ disciplineId: item.id, questions: item.questions, correct: 0 })));
    setMessage(null);
  }
  function update(id: string, field: "questions" | "correct", value: number) {
    setRows((current) => current.map((row) => row.disciplineId === id ? { ...row, [field]: Math.max(0, value) } : row));
  }
  async function submit(formData: FormData) {
    setMessage(null);
    if (!calculated.questions || rows.some((row) => row.correct > row.questions)) return setMessage("Informe questões válidas e acertos menores ou iguais ao total.");
    setSubmitting(true);
    try {
      const response = await fetch("/api/mock-exams", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: formData.get("title"), takenAt: formData.get("takenAt"), durationMinutes: formData.get("durationMinutes"), notes: formData.get("notes"), results: rows }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return setMessage(data.message ?? "Não foi possível salvar o simulado.");
      setMessage("Simulado salvo sem alterar o ciclo ou as sessões de estudo.");
      router.refresh();
    } catch {
      setMessage("Falha de conexão. O simulado não foi enviado; tente novamente.");
    } finally {
      setSubmitting(false);
    }
  }

  const average = exams.length ? exams.reduce((sum, exam) => sum + exam.percentage, 0) / exams.length : null;
  const best = exams.length ? Math.max(...exams.map(exam => exam.percentage)) : null;
  return <div className={ui.stack}>
    <PageTitle action={<button type="button" aria-expanded={open} className={open ? ui.outline : ui.solid} onClick={() => setOpen(!open)}>
      {open ? <><X size={16}/> Fechar</> : <><Plus size={16}/> Registrar simulado</>}
    </button>}>Simulados</PageTitle>
    <div hidden={!open}>
      <form action={submit} className="rounded-3xl border border-slate-200 bg-surface p-5 shadow-sm dark:border-white/5 dark:bg-panelDark sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Novo simulado</p><h2 className="mt-1 text-2xl font-semibold">Registrar resultado</h2><p className="mt-1 text-sm text-textSecondary">Os resultados ficam isolados do ciclo e das sessões comuns.</p></div><Scale className="text-primary" /></div>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <label className="sm:col-span-2"><span className="text-xs font-bold text-textSecondary">Nome</span><input name="title" required defaultValue={`Simulado ${exams.length + 1}`} className="mt-1 min-h-11 w-full rounded-xl border bg-transparent px-3 outline-none focus:border-primary" /></label>
          <label><span className="text-xs font-bold text-textSecondary">Data</span><input name="takenAt" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="mt-1 min-h-11 w-full rounded-xl border bg-transparent px-3 outline-none focus:border-primary" /></label>
          <label><span className="text-xs font-bold text-textSecondary">Duração (min)</span><input name="durationMinutes" type="number" min="1" required defaultValue="180" className="mt-1 min-h-11 w-full rounded-xl border bg-transparent px-3 outline-none focus:border-primary" /></label>
          <label className="sm:col-span-2"><span className="text-xs font-bold text-textSecondary">Questões planejadas</span><div className="mt-1 flex gap-2"><input type="number" min="1" value={total} onChange={(event) => setTotal(Number(event.target.value))} className="min-h-11 min-w-0 flex-1 rounded-xl border bg-transparent px-3 outline-none focus:border-primary" /><button type="button" onClick={redistribute} className="rounded-xl border border-primary/30 px-3 text-xs font-semibold text-primary">Distribuir por peso</button></div></label>
        </div>
        <div className="exam-results mt-6 overflow-x-auto rounded-2xl border"><table className="w-full min-w-[520px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-textSecondary dark:bg-elevated"><tr><th className="p-3">Disciplina</th><th className="p-3">Peso</th><th className="p-3">Questões</th><th className="p-3 sf-right">Acertos</th><th className="p-3">%</th></tr></thead><tbody>{rows.map((row) => { const discipline = disciplines.find((item) => item.id === row.disciplineId)!; return <tr key={row.disciplineId} className="border-t"><td className="p-3 font-bold">{discipline.name}</td><td data-label="Peso" className="p-3">{discipline.weight}</td><td data-label="Questões" className="p-3"><input aria-label={`Questões de ${discipline.name}`} type="number" min="0" value={row.questions} onChange={(event) => update(row.disciplineId, "questions", Number(event.target.value))} className="w-20 rounded-lg border bg-transparent p-2" /></td><td data-label="Acertos" className="p-3 sf-right"><input aria-label={`Acertos de ${discipline.name}`} type="number" min="0" max={row.questions} value={row.correct} onChange={(event) => update(row.disciplineId, "correct", Number(event.target.value))} className="w-20 rounded-lg border bg-transparent p-2" /></td><td data-label="Aproveitamento" className="p-3 font-semibold">{row.questions ? (row.correct / row.questions * 100).toFixed(0) : 0}%</td></tr>; })}</tbody></table></div>
        <label className="mt-4 block"><span className="text-xs font-bold text-textSecondary">Observações</span><textarea name="notes" placeholder="Pontos fortes, dificuldades e decisões para o próximo simulado." className="mt-1 min-h-24 w-full rounded-xl border bg-transparent p-3 outline-none focus:border-primary" /></label>
        <div className="mt-5 flex flex-col gap-3 rounded-2xl bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold">{calculated.questions} questões · <span className="sf-right">{calculated.correct} {calculated.correct === 1 ? "acerto" : "acertos"}</span></p><p className="text-xs text-textSecondary">{calculated.questions ? (calculated.correct / calculated.questions * 100).toFixed(1) : "0.0"}% de aproveitamento</p></div><button disabled={submitting} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white disabled:opacity-60"><Send size={16} /> {submitting ? "Salvando..." : "Salvar simulado"}</button></div>
        {message ? <p role="status" className="mt-3 text-sm font-semibold text-primary">{message}</p> : null}
      </form>
    </div>
    <section className={ui.panel + " " + ui.stack}>
      <PanelTitle action={<Jump href="/estatisticas">Desempenho</Jump>}>Prova objetiva</PanelTitle>
      <Summary items={[["Simulados", exams.length], ["Melhor resultado", best === null ? "—" : best.toFixed(1) + "%"], ["Média histórica", average === null ? "—" : average.toFixed(1) + "%"]]} />
      <p className={ui.caption}>Os simulados ficam separados das questões de treino.</p>
    </section>
    <section className={ui.panel}>
      <PanelTitle>Resultados</PanelTitle>
      {exams.map(exam => <details key={exam.id} className="border-b border-[var(--bd)] last:border-0">
        <summary className="list-none">
          <Entry icon={ClipboardCheck} title={exam.title} detail={<>{new Date(exam.takenAt).toLocaleDateString("pt-BR", { timeZone: "UTC" })} · {exam.totalQuestions} questões · <AnswerCounts correct={exam.correct} wrong={exam.wrong} nouns/> · {exam.durationMinutes} min</>} value={exam.percentage.toFixed(1) + "% ⌄"}/>
        </summary>
        <div className="pb-4">
          {exam.results.map(result => <div className={ui.heading + " py-1"} key={result.id}>
            <span>{result.discipline.name}</span><span>{result.correct}/{result.questions} · {result.percentage.toFixed(0)}%</span>
          </div>)}
          {exam.notes && <p className={ui.caption}>{exam.notes}</p>}
        </div>
      </details>)}
      {!exams.length && <p className={ui.caption + " mt-4"}>Nenhum simulado registrado neste guia.</p>}
    </section>
    <section className={ui.panel}>
      <PanelTitle>Distribuição das questões</PanelTitle>
      <p className={ui.caption + " mt-3"}>Sugestão para {total} questões. O peso de cada matéria corresponde à soma dos pesos dos assuntos ativos.</p>
      {distributeQuestionsByWeight(total, disciplines).map((item,index) => <Entry key={item.id} icon={Scale} tone={index} title={item.name} detail={item.questions + " questões"} value={item.percentage.toFixed(1) + "%"}/>)}
      {!disciplines.length && <Jump href="/base">Cadastrar matérias</Jump>}
    </section>
  </div>;
}
