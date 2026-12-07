"use client";

import Link from "next/link";
import { useState } from "react";
import {
  LIMIT_TEXT, coverageLabels, normalize, suggestedPriority,
  type Coverage, type CoverageResult, type CycleTarget, type Decision, type SyllabusItem,
} from "@/lib/vertical-syllabus";
import styles from "./vertical-syllabus.module.css";

const priorityLabels = { 1: "Alta", 2: "Média", 3: "Baixa" } as const;
const targetLabel = (target: CycleTarget) => `Posição ${target.position} · ${target.discipline} → ${target.topic}${target.rounds.length ? ` · volta(s) ${target.rounds.join(", ")}` : ""}`;

export function SyllabusItemRow({
  item, result, allTargets, targetsByKey, syllabusId, guideId, open, toggle,
  onChange, onSplit, onRemove, move, selected, select,
}: {
  item: SyllabusItem; result: CoverageResult; allTargets: CycleTarget[]; targetsByKey: Map<string, CycleTarget>;
  syllabusId: string; guideId: string; open: boolean; toggle: (value: boolean) => void;
  onChange: (value: SyllabusItem) => void; onSplit: () => void; onRemove: () => void;
  move?: (step: number) => void; selected: boolean; select: (value: boolean) => void;
}) {
  const [targetQuery, setTargetQuery] = useState("");
  const [newLink, setNewLink] = useState("");
  const patch = (changes: Partial<SyllabusItem>) => onChange({ ...item, ...changes });
  const decisions: Decision[] = result.links.map(({ key, status }) => ({ key, status }));
  const chooseLinks = (links: Decision[]) => patch({ coverage: null, manualLinks: links });
  const linkUrl = (key: string) => "/editais/posicao?" + new URLSearchParams({ guia: guideId, vinculo: key, edital: syllabusId });
  const candidates = open && guideId ? allTargets.filter(target =>
    normalize(targetLabel(target)).includes(normalize(targetQuery)) && !decisions.some(link => link.key === target.key),
  ) : [];
  const editableFields = [
    ["discipline", "Disciplina", 250], ["topic", "Assunto normalizado", 1500],
    ["subtopic", "Subassunto", 1500], ["section", "Seção de origem", 500],
  ] as const;
  const proposedPriority = suggestedPriority(item, result.status) as keyof typeof priorityLabels;
  return <>
    <tr>
      <th scope="row">
        <button type="button" aria-expanded={open} aria-controls={`edital-item-${item.id}`} className={styles.itemToggle} onClick={() => toggle(!open)}>
          <span>{open ? "▾" : "▸"} {item.topic || "Novo assunto"}</span>
          {item.subtopic && <small>{item.subtopic}</small>}
          {(!item.reviewed || item.reviewMarked) && <small>{item.reviewMarked ? "Marcado para revisão" : "Extração a revisar"}</small>}
        </button>
      </th>
      <td><span className={styles.badge} data-status={guideId ? result.status : undefined}>{guideId ? coverageLabels[result.status] : "—"}</span></td>
      <td>{guideId || item.priority ? priorityLabels[proposedPriority] : "—"}{!item.priority && guideId && <small className="block text-textSecondary">Sugerida</small>}</td>
    </tr>
    <tr hidden={!open} id={`edital-item-${item.id}`}>
      <td colSpan={3} className={styles.itemDetails}>
        {open && <div className="space-y-4">
          <div>
            <h3 className="font-semibold">Trecho original</h3>
            <p className="text-sm text-textSecondary">{[item.page ? `Página ${item.page}` : "", item.section].filter(Boolean).join(" · ")}</p>
            <p className={styles.excerpt}>{item.original || "Item adicionado manualmente."}</p>
            <details className="mt-2">
              <summary className="cursor-pointer text-sm font-medium">Transcrever trecho do original</summary>
              <label className={styles.field}>Texto original do item
                <textarea value={item.original} maxLength={LIMIT_TEXT} rows={3}
                  onChange={event => patch({ original: event.target.value })} />
              </label>
            </details>
          </div>
          <div className={styles.fields}>
            {editableFields.map(([name, label, limit]) => <label key={name}>{label}
              <input value={item[name]} maxLength={limit} onChange={event => patch({ [name]: event.target.value })} />
            </label>)}
            <label>Página de origem<input type="number" min={1} max={10000} value={item.page ?? ""}
              onChange={event => patch({ page: event.target.value === "" ? null : event.target.valueAsNumber })} /></label>
            <label>Peso informado<input type="number" min={0} max={1000000} step="any" value={item.weight ?? ""}
              onChange={event => patch({ weight: event.target.value === "" ? null : event.target.valueAsNumber })} /></label>
            <label>Questões informadas<input type="number" min={0} max={100000} value={item.questions ?? ""}
              onChange={event => patch({ questions: event.target.value === "" ? null : event.target.valueAsNumber })} /></label>
            <label>Prioridade<select value={item.priority ?? ""} onChange={event => patch({ priority: Number(event.target.value) || null })}>
              <option value="">Sugerida pelo sistema</option><option value={1}>Alta</option><option value={2}>Média</option><option value={3}>Baixa</option>
            </select></label>
          </div>
          <div className="flex flex-wrap gap-4">
            <label><input type="checkbox" checked={item.reviewed} onChange={event => patch({ reviewed: event.target.checked })} /> Extração revisada</label>
            <label><input type="checkbox" checked={item.reviewMarked} onChange={event => patch({ reviewMarked: event.target.checked })} /> Marcar para revisão</label>
            <label><input type="checkbox" checked={selected} onChange={event => select(event.target.checked)} /> Selecionar para agrupamento</label>
          </div>
          {guideId && <section className="space-y-3" aria-label="Vínculos com o ciclo">
            <h3 className="font-semibold">Vínculos com o ciclo</h3>
            {result.stale > 0 && <p className="text-sm text-textSecondary">{result.stale} vínculo(s) indisponível(is). Revise após a mudança no ciclo.</p>}
            {!decisions.length && <p className="text-sm text-textSecondary">Nenhuma posição vinculada.</p>}
            <ul className={styles.links}>{decisions.map(link => {
              const target = targetsByKey.get(link.key);
              return target && <li key={link.key}>
                <Link className="font-medium text-primary underline" href={linkUrl(link.key)}>{targetLabel(target)}</Link>
                <label className={styles.field}>Classificação do vínculo<select value={link.status} onChange={event => {
                  const status = event.target.value as Decision["status"];
                  chooseLinks(decisions.map(value => value.key === link.key ? { ...value, status } : value));
                }}>
                  <option value="UNCERTAIN">A confirmar</option><option value="PARTIAL">Parcial</option><option value="COVERED">Coberto</option>
                </select></label>
                <div className="flex flex-wrap gap-2">
                  {(!item.manualLinks || link.status === "UNCERTAIN") && <button type="button" className="sf-secondary" onClick={() => chooseLinks(
                    decisions.map(value => value.key === link.key ? { ...value, status: value.status === "UNCERTAIN" ? "COVERED" : value.status } : value),
                  )}>Confirmar vínculo</button>}
                  <button type="button" className="sf-secondary" onClick={() => chooseLinks(decisions.filter(value => value.key !== link.key))}>Remover vínculo</button>
                </div>
              </li>;
            })}</ul>
            <div className={styles.fields}>
              <label>Pesquisar posição ou tópico<input type="search" value={targetQuery} onChange={event => { setTargetQuery(event.target.value); setNewLink(""); }} /></label>
              <label>Posição e tópico<select value={newLink} onChange={event => setNewLink(event.target.value)}>
                <option value="">Selecione uma posição</option>
                {candidates.slice(0, 150).map(target => <option value={target.key} key={target.key}>{targetLabel(target)}</option>)}
              </select></label>
              <label>Cobertura do item<select value={item.coverage ?? ""}
                onChange={event => patch({ coverage: (event.target.value || null) as Coverage | null })}>
                <option value="">Calculada pelos vínculos</option>
                <option value="UNCERTAIN">A confirmar</option><option value="MISSING">Ausente</option>
                {decisions.some(link => link.status !== "UNCERTAIN") && <>
                  <option value="PARTIAL">Parcial</option><option value="COVERED">Coberto</option>
                </>}
              </select></label>
            </div>
            {candidates.length > 150 && <p className="text-sm text-textSecondary">Refine a busca para ver outras posições.</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="sf-secondary" disabled={!newLink || decisions.length >= 120} onClick={() => {
                chooseLinks([...decisions, { key: newLink, status: "UNCERTAIN" }]); setNewLink("");
              }}>Adicionar vínculo</button>
              {(item.manualLinks || item.coverage) && <button type="button" className="sf-secondary" onClick={() => patch({ manualLinks: null, coverage: null })}>Restaurar sugestões</button>}
            </div>
          </section>}
          <label className={styles.field}>Observações<textarea value={item.notes} maxLength={3000} rows={2} onChange={event => patch({ notes: event.target.value })} /></label>
          <label className={styles.field}>Proposta de estudo<select value={item.proposalKind}
            onChange={event => patch({ proposalKind: event.target.value as SyllabusItem["proposalKind"] })}>
            <option value="">Sem proposta</option><option value="POSITION">Propor nova posição</option><option value="SESSION">Propor sessão complementar</option>
          </select></label>
          {item.proposalKind && <label className={styles.field}>Detalhes da proposta<textarea value={item.proposal} maxLength={3000} rows={2}
            onChange={event => patch({ proposal: event.target.value })} /></label>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="sf-secondary" onClick={onSplit}>Subdividir item</button>
            {move && <><button type="button" className="sf-secondary" onClick={() => move(-1)}>Mover para cima</button>
              <button type="button" className="sf-secondary" onClick={() => move(1)}>Mover para baixo</button></>}
            <button type="button" className="sf-secondary text-danger" onClick={onRemove}>Remover item</button>
          </div>
        </div>}
      </td>
    </tr>
  </>;
}
