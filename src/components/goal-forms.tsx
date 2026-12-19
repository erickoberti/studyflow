"use client";

import { useEffect, useState } from "react";
import { Settings2 } from "lucide-react";
import ui from "./horizon-resources.module.css";
import { useFormStatus } from "react-dom";
import { addManualDailyGoal, saveDailyReflection, toggleManualDailyGoal, updateDailyGoalSettings } from "@/app/goals-actions";
import type { DailyGoalsData } from "@/lib/daily-goals-service";

const weekdays = [[1, "Seg"], [2, "Ter"], [3, "Qua"], [4, "Qui"], [5, "Sex"], [6, "Sáb"], [7, "Dom"]] as const;

function Submit({ children }: { children: React.ReactNode }) { const { pending } = useFormStatus(); return <button disabled={pending} className="min-h-11 rounded-control bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary/90 disabled:cursor-wait disabled:opacity-60">{pending ? "Salvando…" : children}</button>; }

function openGoalSettings() {
  const panel = document.getElementById("ajustar-plano");
  if (!(panel instanceof HTMLDetailsElement)) return;
  panel.open = true;
  panel.querySelector("summary")?.focus({ preventScroll:true });
  panel.scrollIntoView({ block:"start" });
}

export function GoalSettingsButton() {
  useEffect(() => {
    const followAnchor = () => {
      if (window.location.hash === "#ajustar-plano") openGoalSettings();
    };
    followAnchor();
    window.addEventListener("hashchange", followAnchor);
    return () => window.removeEventListener("hashchange", followAnchor);
  }, []);
  return <button type="button" onClick={openGoalSettings} aria-controls="ajustar-plano" className={ui.outline}>
    <Settings2 size={16} aria-hidden /> Ajustar metas
  </button>;
}

export function GoalSettingsForm({ data }: { data: DailyGoalsData }) {
  const [dailyMinutes, setDailyMinutes] = useState(data.weekdayTargets.target.minutes);
  const [weeklyQuestions, setWeeklyQuestions] = useState(data.plan.weeklyQuestions);
  const examDate = data.plan.examDate ? data.plan.examDate.toISOString().slice(0, 10) : "";
  const presets = [{ label: "Leve", detail: "Para criar constância", minutes: 45, questions: 100 }, { label: "Equilibrada", detail: "Boa evolução semanal", minutes: 90, questions: 200 }, { label: "Intensa", detail: "Para maior disponibilidade", minutes: 150, questions: 350 }];
  return <form action={updateDailyGoalSettings} className="space-y-6">
    <div><p className="text-sm font-semibold">Escolha um ponto de partida</p><p className="mt-1 text-sm text-textSecondary dark:text-textSecondary">Você pode selecionar uma sugestão e ajustar os números abaixo.</p><div className="mt-3 grid gap-2 sm:grid-cols-3">{presets.map((preset) => <button key={preset.label} type="button" onClick={() => { setDailyMinutes(preset.minutes); setWeeklyQuestions(preset.questions); }} className={`min-h-11 rounded-card border p-3 text-left transition-colors ${dailyMinutes === preset.minutes && weeklyQuestions === preset.questions ? "border-primary bg-primary/10" : "border-slate-200 hover:border-primary/40 dark:border-white/10"}`}><span className="block font-semibold">{preset.label}</span><span className="mt-1 block text-xs text-textSecondary dark:text-textSecondary">{preset.detail}</span><span className="mt-2 block text-sm font-semibold text-primary dark:text-primarySoft">{preset.minutes} min/dia · {preset.questions} questões/semana</span></button>)}</div></div>
    <fieldset><legend className="text-sm font-semibold">Em quais dias você pretende estudar?</legend><p className="mt-1 text-xs text-textSecondary dark:text-textSecondary">Dias não selecionados serão tratados como descanso e não quebrarão sua sequência.</p><div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-7">{weekdays.map(([value, label]) => <label key={value} className="flex min-h-12 cursor-pointer items-center justify-center rounded-control border border-slate-200 text-sm font-semibold has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:checked]:text-primary has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary dark:border-white/10 dark:has-[:checked]:text-primarySoft"><input className="sr-only" type="checkbox" name="activeWeekdays" value={value} defaultChecked={data.settings.activeWeekdays.includes(value)} />{label}</label>)}</div></fieldset>
    <div className="grid gap-4 md:grid-cols-3">
      <label className="rounded-2xl border border-slate-200 p-4 dark:border-white/10"><span className="text-sm font-semibold">Tempo por dia</span><span className="mt-1 block text-xs text-textSecondary">Vale para qualquer atividade.</span><span className="mt-3 flex items-center gap-2"><input name="dailyMinutes" type="number" min={10} max={720} step={5} value={dailyMinutes} onChange={(event) => setDailyMinutes(Math.max(10, Number(event.target.value) || 10))} className="h-12 min-w-0 flex-1 rounded-xl border border-slate-300 bg-transparent px-3 text-lg font-semibold dark:border-white/10" /><b className="text-sm">min</b></span></label>
      <label className="rounded-2xl border border-slate-200 p-4 dark:border-white/10"><span className="text-sm font-semibold">Questões por semana</span><span className="mt-1 block text-xs text-textSecondary">O sistema distribui entre seus dias.</span><input name="weeklyQuestions" type="number" min={0} max={5000} step={10} value={weeklyQuestions} onChange={(event) => setWeeklyQuestions(Math.max(0, Number(event.target.value) || 0))} className="mt-3 h-12 w-full rounded-xl border border-slate-300 bg-transparent px-3 text-lg font-semibold dark:border-white/10" /></label>
      <label className="rounded-2xl border border-slate-200 p-4 dark:border-white/10"><span className="text-sm font-semibold">Data da prova</span><span className="mt-1 block text-xs text-textSecondary">Opcional; ajuda no planejamento.</span><input name="examDate" type="date" defaultValue={examDate} className="mt-3 h-12 w-full rounded-xl border border-slate-300 bg-transparent px-3 font-bold dark:border-white/10" /></label>
    </div>
    <fieldset>
      <legend className="text-sm font-semibold">Tempo no fim de semana</legend>
      <p className="mt-1 text-xs text-textSecondary">Deixe em branco para usar o tempo por dia. Só os dias selecionados entram na meta semanal.</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {([
          ["saturdayMinutes", "Sábado", data.saturdayTargets.target.minutes],
          ["sundayMinutes", "Domingo", data.sundayTargets.target.minutes],
        ] as const).map(([name, label, minutes]) => <label key={name} className="text-sm font-semibold">
          {label} (min)
          <input name={name} type="number" min={10} max={720} placeholder={String(dailyMinutes)}
            defaultValue={minutes === data.weekdayTargets.target.minutes ? "" : minutes}
            className="mt-1 block w-full rounded-xl border border-slate-300 bg-transparent px-3 dark:border-white/10" />
        </label>)}
      </div>
    </fieldset>
    <Submit>Salvar minhas metas</Submit>
  </form>;
}

export function ManualGoals({ data }: { data: DailyGoalsData }) { return <div className="space-y-3">{data.manualGoals.map((goal) => <form action={toggleManualDailyGoal} key={goal.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-white/10"><input type="hidden" name="goalId" value={goal.id} /><input type="hidden" name="dayKey" value={data.today.dayKey} /><button aria-label={goal.checkedToday ? `Desmarcar ${goal.title}` : `Concluir ${goal.title}`} className={`grid h-6 w-6 place-items-center rounded-md border ${goal.checkedToday ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300"}`}>{goal.checkedToday ? "✓" : ""}</button><span className={goal.checkedToday ? "text-textSecondary line-through" : "font-semibold"}>{goal.title}</span><span className="ml-auto text-[10px] font-semibold uppercase text-textSecondary">{goal.tier === "MINIMUM" ? "Mínimo" : "Meta"}</span></form>)}<form action={addManualDailyGoal} className="flex flex-col gap-2 sm:flex-row"><input required minLength={2} maxLength={100} name="title" placeholder="Meta manual personalizada" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 dark:border-white/10" /><select name="tier" className="rounded-xl border border-slate-200 bg-surface px-3 py-2.5 dark:border-white/10 dark:bg-panelDark"><option value="MAIN">Meta principal</option><option value="MINIMUM">Mínimo</option></select><Submit>Adicionar</Submit></form></div>; }

export function ReflectionForm({ data }: { data: DailyGoalsData }) { return <form action={saveDailyReflection} className="space-y-4"><input type="hidden" name="dayKey" value={data.today.dayKey} /><fieldset><legend className="text-sm font-semibold">Como foi o dia?</legend><div className="mt-2 flex flex-wrap gap-2">{[["LEVE", "Leve"], ["BOM", "Bom"], ["DIFICIL", "Difícil"]].map(([value, label]) => <label key={value} className="rounded-xl border border-slate-200 px-4 py-2 text-sm dark:border-white/10"><input className="mr-2 accent-primary" type="radio" name="mood" value={value} defaultChecked={data.reflection?.mood === value} />{label}</label>)}</div></fieldset><label className="block text-sm font-semibold">O que funcionou?<textarea name="whatWorked" maxLength={500} defaultValue={data.reflection?.whatWorked ?? ""} className="mt-1 min-h-20 w-full rounded-xl border border-slate-200 bg-transparent p-3 dark:border-white/10" /></label><label className="block text-sm font-semibold">O que ajustar amanhã?<textarea name="adjustTomorrow" maxLength={500} defaultValue={data.reflection?.adjustTomorrow ?? ""} className="mt-1 min-h-20 w-full rounded-xl border border-slate-200 bg-transparent p-3 dark:border-white/10" /></label><Submit>{data.reflection ? "Atualizar fechamento" : "Encerrar o dia"}</Submit><p className="text-xs text-textSecondary">O fechamento não bloqueia novos estudos.</p></form>; }
