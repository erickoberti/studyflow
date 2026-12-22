"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import type { Adjustment } from "@/lib/cycle-adjustment";

type Slot = {
  id: string; round: number; position: number; subject: string; subjectId: string;
  credit: { id: string; kind: string; sourceSessionId: string | null } | null;
};
type Session = { id: string; label: string; subjectId: string | null; updatedAt: string; linked: boolean };
type Props = {
  slots: Slot[]; sessions: Session[]; currentRound: number; totalRounds: number;
  cursor?: number; version: number; studyGuideId: string; finished: boolean;
};

export function CycleAdjustment({ slots, sessions, currentRound, totalRounds, cursor, version, studyGuideId, finished }: Props) {
  const router = useRouter();
  const [selected, select] = useState("");
  const [source, choose] = useState("");
  const [preview, show] = useState<Adjustment | null>(null);
  const [pending, transition] = useTransition();
  const [error, report] = useState("");
  const item = slots.find(s => s.id === selected);
  const linked = sessions.find(s => s.id === (item?.credit?.sourceSessionId ?? source));
  const current = slots.filter(s => s.round === currentRound);
  const canAdvance = !finished && current.length > 0 && current.every(s => s.credit);
  const last = currentRound === totalRounds;
  const round = slots.filter(s => s.round === item?.round);
  const done = round.filter(s => s.credit).length;
  const base = { version, studyGuideId };
  const available = sessions.filter(s => !s.linked);
  const action = preview?.action;
  const field = "block w-full min-w-0 rounded-xl border bg-surface p-3 text-sm text-textPrimary";
  function submit(change: Adjustment) {
    report("");
    transition(async () => {
      try {
        const result = await fetch("/api/cycle/adjustment", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change),
        });
        const body = await result.json();
        if (!result.ok || !body.ok) throw new Error(body.message || "Confira o ciclo antes de tentar novamente.");
        toast.success(change.action === "undo" ? "Conclusão retirada. Histórico preservado." :
          change.action === "advance" ? "Programação atualizada." : "Conclusão salva. Ponto atual preservado.");
        router.refresh();
      } catch (e) {
        report(e instanceof Error ? e.message : "Confira a conexão e atualize o ciclo.");
      }
    });
  }

  return <details className="min-w-0 rounded-2xl border bg-surface p-4" open={canAdvance || undefined}>
    <summary className="cursor-pointer font-semibold text-primary">Ajustar conclusões {canAdvance && "· Volta completa"}</summary>
    <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 text-sm">
      {!preview && <>
        {canAdvance && <button className="sf-secondary" onClick={() => show({ ...base, itemId: current[0].id, action: "advance", round: currentRound })}>
          {last ? "Revisar encerramento" : "Revisar avanço de volta"}
        </button>}
        <p>Escolha uma posição para concluir ou desfazer um ajuste. O histórico de estudos fica intacto.</p>
        <label>Volta e posição
          <select className={field} value={selected} onChange={e => { select(e.target.value); choose(""); }}>
            <option value="">Selecione uma posição</option>
            {slots.map(s => <option key={s.id} value={s.id} disabled={s.credit?.kind === "CYCLE"}>
              V{s.round} · #{s.position} · {s.subject} · {s.credit ? s.credit.kind === "CYCLE" ? "Concluída pelo ciclo" : s.credit.kind === "LINKED" ? "Vinculada" : "Manual" : "Pendente"}
            </option>)}
          </select>
        </label>
        {item && (item.credit ?
          <button className="sf-secondary" onClick={() => show({ ...base, itemId: item.id, action: "undo", completionId: item.credit!.id })}>Revisar retirada da conclusão</button>
          : <>
            <label>Como concluir
              <select className={field} value={source} onChange={e => choose(e.target.value)}>
                <option value="">Manualmente, sem sessão</option>
                {available.map(s => <option key={s.id} value={s.id}>Vincular · {s.label}</option>)}
              </select>
            </label>
            {!available.length && <p>Não há sessões avulsas disponíveis neste guia.</p>}
            <button className="sf-secondary" onClick={() => show(linked
              ? { ...base, itemId: item.id, action: "link", sessionId: linked.id, updatedAt: linked.updatedAt }
              : { ...base, itemId: item.id, action: "manual" })}>Ver prévia</button>
          </>)}
      </>}
      {preview && <div className="grid min-w-0 gap-2 break-words rounded-xl border p-4" aria-live="polite">
        <strong>Prévia do ajuste</strong>
        {action === "advance" ? <p>{last ? "A programação será encerrada na última posição." :
          `A volta ${currentRound + 1} começará na posição #1.`} Esta ação muda o ponto atual.</p> :
          item && <>
            <p>Volta {item.round} · #{item.position} · {item.subject}</p>
            <p>{action === "undo" ? "Retirar a conclusão" : action === "manual" ? "Concluir manualmente" : "Concluir com a sessão avulsa"} · {done} → {done + (action === "undo" ? -1 : 1)} de {round.length} concluídas.</p>
            {linked && <p>{linked.label}</p>}
            {action === "link" && linked?.subjectId !== item.subjectId && <strong>O assunto é diferente ou geral. Confira se esse estudo cobre a posição.</strong>}
            <p>Sem alterações em sessões, tempo ou questões. {finished ? "A programação permanece encerrada." : `Você permanece na volta ${currentRound}, posição #${cursor}.`}</p>
            {action === "link" && <p>A sessão continua avulsa e só pode comprovar uma posição. Para liberá-la, desfaça o vínculo.</p>}
          </>}
        <div className="flex flex-wrap gap-2">
          <button className="sf-secondary" disabled={pending} onClick={() => { show(null); report(""); }}>Cancelar</button>
          <button className="rounded-xl bg-primary px-4 py-2 font-semibold text-white" disabled={pending} onClick={() => submit(preview)}>
            {pending ? "Salvando…" : action === "undo" ? "Desfazer conclusão" : action === "advance" ? last ? "Encerrar programação" : "Avançar volta" : "Confirmar conclusão"}
          </button>
        </div>
      </div>}
      {error && <p role="alert">{error}</p>}
    </div>
  </details>;
}
