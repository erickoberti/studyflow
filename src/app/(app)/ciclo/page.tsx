import { dayKeyInTimeZone, shiftDayKey } from "@/lib/daily-goals";
import { monday, startOfLocalDay } from "../semana/metrics";
import shell from "@/components/official-shell.module.css";
import styles from "./cycle-screen.module.css";
import Link from "next/link";
import { TecReference } from "@/components/study-ui";
import {
  addCycleEntry,
  deleteAllCycleEntries,
  deleteCycleEntry,
  duplicateCycleEntry,
  moveCycleEntry,
  setCyclePosition,
  toggleCycleEntry,
} from "@/app/actions";
import { requireUser } from "@/lib/auth";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { GuideSetupNotice } from "@/components/guide-setup-notice";
import { prisma } from "@/lib/prisma";
import { requireActiveStudyGuide } from "@/lib/study-guide";
import { getStudyGuideSettings } from "@/lib/study-guide-settings";
import { cycleService } from "@/lib/cycle-service";
import { getCycleProgram } from "@/lib/programmed-cycle-service";
import { ProgrammedCycleScreen } from "@/components/programmed-cycle-screen";
import { CycleHeader, CycleOverview, CycleSequenceItem } from "@/components/cycle-sequence";
import {
  ArrowRight,
  BookOpen,
  CircleCheckBig,
  Route,
  Download,
  Play,
  Plus,
  Trash2,
} from "lucide-react";

export default async function CicloPage({
  searchParams,
}: {
  searchParams?: Promise<{ novo?: string; ajuste?: string; todas?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const program = await getCycleProgram(user.id, guide.id);
  if (program) return <ProgrammedCycleScreen program={program} userId={user.id} studyGuideId={guide.id} adjustment={params?.ajuste} />;
  const scope = { userId: user.id, studyGuideId: guide.id };
  const schedule = await prisma.dailyGoalSettings.findFirst({ where: scope, select: { timeZone: true } });
  const timeZone = schedule?.timeZone ?? "America/Sao_Paulo";
  const today = dayKeyInTimeZone(new Date(), timeZone);
  const weekStart = startOfLocalDay(monday(today), timeZone);
  const tomorrow = startOfLocalDay(shiftDayKey(today, 1), timeZone);
  const [entries, subjects, aggregates, settings, cycleState, weeklyAggregate, currentCycle] = await Promise.all([
    prisma.cycleEntry.findMany({
      where: { userId: user.id, studyGuideId: guide.id },
      include: { subject: { include: { discipline: true } }, discipline: true },
      orderBy: { orderIndex: "asc" },
    }),
    prisma.subject.findMany({
      where: { userId: user.id, studyGuideId: guide.id, active: true, discipline: { active: true } },
      include: { discipline: true },
      orderBy: [{ discipline: { name: "asc" } }, { name: "asc" }],
    }),
    prisma.studySession.groupBy({
      by: ["cycleEntryId"],
      where: { userId: user.id, studyGuideId: guide.id },
      _sum: { questions: true, correct: true, estimatedMinutes: true },
      _max: { date: true },
    }),
    getStudyGuideSettings(user.id, guide.id),
    prisma.studyGuideCycleState.findUnique({ where: { studyGuideId: guide.id }, select: { currentOrderIndex: true, roundNumber: true } }),
    prisma.studySession.aggregate({
      where: { ...scope, date: { gte: weekStart, lt: tomorrow } }, _sum: { questions: true },
    }),
    cycleService.getCurrent(user.id, guide.id),
  ]);
  const cycleSuggestions = await cycleService.preview(user.id, guide.id, entries.length);

  const showAdd = params?.novo === "1";
  const suggestionByEntry = new Map(cycleSuggestions.map((item) => [item.entryId, item]));
  const displayEntries = entries.map((entry) => {
    const suggestion = suggestionByEntry.get(entry.id);
    return {
      ...entry,
      subject: {
        name: suggestion?.subject.name ?? (!entry.active ? entry.subject?.name : null) ?? "Sem assunto ativo",
        weight: suggestion?.subject.weight ?? entry.subject?.weight ?? 1,
        discipline: { name: suggestion?.discipline.name ?? entry.discipline?.name ?? entry.subject?.discipline.name ?? "Matéria" },
      },
    };
  });
  const currentOrder = currentCycle?.entry.orderIndex ?? null;
  const activeEntries = displayEntries.filter((entry) => entry.active && suggestionByEntry.has(entry.id));
  const currentIndex = activeEntries.findIndex((entry) => entry.orderIndex === currentOrder);
  const nextSuggestion = cycleSuggestions[1];
  const nextEntry = nextSuggestion ? displayEntries.find((entry) => entry.id === nextSuggestion.entryId) : null;
  const positionProgress = currentIndex < 0 ? 0 : currentIndex / activeEntries.length * 100;
  const lastStudiedAt = aggregates.find((item) => item.cycleEntryId === currentCycle?.entry.id)?._max.date;
  const adjustmentMessage =
    params?.ajuste === "ok"
      ? "Ponto do ciclo atualizado. A próxima sessão começará daqui."
      : params?.ajuste === "sessao-ativa"
        ? "Finalize ou cancele a sessão em andamento antes de alterar o ciclo."
        : params?.ajuste === "invalido"
          ? "Essa posição não está disponível neste guia."
          : null;
  const totalMinutes = aggregates.reduce((sum, aggregate) => sum + (aggregate._sum.estimatedMinutes ?? 0), 0);
  const totalQuestions = aggregates.reduce((sum, aggregate) => sum + (aggregate._sum.questions ?? 0), 0);
  const totalCorrect = aggregates.reduce((sum, aggregate) => sum + (aggregate._sum.correct ?? 0), 0);
  const weeklyGoal = Math.max(1, settings.weeklyQuestionsGoal);
  const weeklyQuestions = weeklyAggregate._sum.questions ?? 0;
  const weeklyProgress = Math.min(100, (weeklyQuestions / weeklyGoal) * 100);
  const accuracy = totalQuestions > 0 ? (totalCorrect / totalQuestions) * 100 : 0;
  const positions = displayEntries.map(entry => {
    const isCurrent = entry.active && entry.orderIndex === currentOrder;
    const isNext = entry.id === nextEntry?.id;
    const available = entry.active && suggestionByEntry.has(entry.id);
    return {
      position: entry.orderIndex, matter: entry.subject.discipline.name, subject: entry.subject.name,
      current: isCurrent, next: isNext, entryId: entry.id, minutes: available ? settings.sessionMinutes : 0,
      status: !entry.active ? "Pausada" : !available ? "Indisponível" : isCurrent ? "Agora" : isNext ? "A seguir" : currentOrder !== null && entry.orderIndex < currentOrder ? "Anterior" : "Na sequência",
    };
  });

  return (
    <div className={`${shell.screen} ${styles.screen}`}>
      <GuideSetupNotice name={guide.name} {...guide._count} />
      <CycleHeader round={cycleState?.roundNumber ?? 1} />
      {showAdd && subjects.length > 0 ? (
        <section className="rounded-xl border border-slate-200 bg-surface p-5 dark:border-white/5 dark:bg-panelDark">
          <form action={addCycleEntry} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="min-w-0 flex-1 text-sm font-semibold">
              Assunto
              <select
                name="subjectId"
                defaultValue={subjects[0]?.id}
                className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-primary dark:border-white/10 dark:bg-elevated dark:text-slate-100"
              >
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                  {subject.discipline.name} → {subject.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="h-11 rounded-lg bg-primary px-5 text-sm font-bold text-white">
              Adicionar
            </button>
          </form>
        </section>
      ) : null}

      {adjustmentMessage ? (
        <p
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-semibold ${
            params?.ajuste === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
              : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          }`}
        >
          {adjustmentMessage}
        </p>
      ) : null}

      <CycleOverview key={currentCycle?.entry.id} round={cycleState?.roundNumber ?? 1} positions={positions}>
      {currentCycle ? (
        <section className={styles.hero}>
          <div className={styles.currentStudy}>
            <div>
              <p className={styles.eyebrow}>Agora · posição #{currentCycle.entry.orderIndex}</p>
              <h2>{currentCycle.entry.discipline.name} <span>→ {currentCycle.subject.name}</span></h2>
              <div className={styles.heroFacts}>
                <span>{currentCycle.entry.discipline.questionGoal} questões</span>
                <span>~{settings.sessionMinutes} min · peso {currentCycle.subject.weight.toFixed(1)}</span>
                <span>Último estudo nesta posição: {lastStudiedAt ? lastStudiedAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "sem registro"}</span>
              </div>
            </div>
            <div className={styles.heroActions}>
            <Link
              href="/registro?modo=timer"
              className="sf-primary"
            >
              <Play size={17} fill="currentColor" /> Continuar estudo
            </Link>
            {nextEntry ? <form action={setCyclePosition}><input type="hidden" name="entryId" value={nextEntry.id}/><button className={styles.skip} aria-label="Pular para a próxima posição"><span className={styles.skipLabel}>Pular para a próxima</span><span className={styles.skipShort}>Pular</span><ArrowRight size={15}/></button></form> : null}
            </div>
          </div>
          <div className="px-5 pb-5"><TecReference reference={{ legacy: currentCycle.subject.tecReference }} /></div>
          <div className={styles.nextStudy}>
            <span>A seguir{nextSuggestion && nextSuggestion.orderIndex <= currentCycle.entry.orderIndex ? " · próxima volta" : ""}</span>
            <p>{nextEntry ? <>{nextEntry.subject.discipline.name} <span>→</span> {nextEntry.subject.name}</> : "Ao concluir, este roteiro recomeça com uma nova seleção de assunto."}</p>
          </div>
        </section>
      ) : entries.length > 0 ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 dark:border-amber-500/30 dark:bg-amber-500/10">
          <h2 className="text-lg font-semibold text-amber-900 dark:text-amber-100">O ciclo precisa de uma matéria ativa</h2>
          <p className="mt-1 text-sm text-amber-800/80 dark:text-amber-200/80">
            Verifique se as disciplinas e os assuntos deste guia estão ativos. Depois, volte aqui para continuar.
          </p>
          <Link href="/base" className="mt-4 inline-flex rounded-xl bg-amber-900 px-4 py-2.5 text-sm font-semibold text-white dark:bg-amber-200 dark:text-amber-950">
            Ver matérias
          </Link>
        </section>
      ) : null}

      </CycleOverview>
      {activeEntries.length > 0 ? <section className={styles.progress} aria-label="Percurso da volta">
        <div><strong>Posição {currentIndex + 1} de {activeEntries.length}</strong><span>{currentIndex} anteriores · {activeEntries.length - currentIndex - 1} a seguir</span></div>
        <div role="progressbar" aria-label="Percurso da volta" aria-valuemin={0} aria-valuemax={activeEntries.length} aria-valuenow={currentIndex} aria-valuetext={`${currentIndex} posições antes da atual; posição ${currentIndex + 1} de ${activeEntries.length}`}><i style={{width: `${positionProgress}%`}} /></div>
        <p>Percurso por posição; ao final, uma nova volta começa.</p>
      </section> : null}

      <section className={styles.trail} id="sequencia" aria-labelledby="cycle-sequence-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 id="cycle-sequence-title"><Route size={20}/> Sequência completa <span>({displayEntries.length})</span></h2><p className={styles.trailHint}>Assuntos previstos pela ordem e pelos pesos. A seleção se atualiza após cada estudo.</p></div>
          <details className="relative"><summary className="cursor-pointer text-xs text-textSecondary">Ações da trilha</summary><div className="absolute left-0 sm:left-auto sm:right-0 z-10 w-48 rounded-lg border bg-surface p-3">
            {entries.length > 0 ? (
              <form action={deleteAllCycleEntries}><input type="hidden" name="studyGuideId" value={guide.id} />
                <ConfirmSubmitButton
                  message="Excluir todas as posições do ciclo? O histórico de estudos será preservado."
                  className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-red-600 transition hover:bg-red-50 dark:border-red-900/60 dark:text-red-300 dark:hover:bg-red-950/40"
                >
                  <Trash2 size={16} />
                  Excluir todos
                </ConfirmSubmitButton>
              </form>
            ) : null}
          </div></details>
        </div>
        {displayEntries.length > 0 ? (
          <ol className={styles.sequence}>
            {displayEntries.map((entry, index) => {
              const aggregate = aggregates.find(item => item.cycleEntryId === entry.id);
              const questions = aggregate?._sum.questions ?? 0;
              const correct = aggregate?._sum.correct ?? 0;
              const isCurrent = entry.active && entry.orderIndex === currentOrder;
              const available = entry.active && suggestionByEntry.has(entry.id);
              return (
                <CycleSequenceItem key={entry.id} {...positions[index]}>
                  <p>{available ? `Peso ${entry.subject.weight.toFixed(1)} · ~${settings.sessionMinutes} min · ${entry.discipline?.questionGoal ?? settings.questionsPerSession} questões` : !entry.active ? "Fora da sequência ativa" : "Ative a matéria e cadastre um assunto para estudar"}</p>
                  {questions > 0 ? <p>Histórico: {questions} questões · {correct} acertos ({(correct / questions * 100).toFixed(0)}%)</p> : null}
                  <Link href={`/registros?posicao=${entry.id}`} className="sf-secondary">Ver histórico da posição</Link>
                  <div className={styles.positionActions} role="group" aria-label={`Gerenciar posição ${entry.orderIndex}`}>
                  <form className="cycle-continue" action={setCyclePosition}>
                    <input type="hidden" name="entryId" value={entry.id} />
                    <button
                      disabled={!available || isCurrent}
                      className="min-h-11 w-full rounded-control bg-elevated px-3 text-sm font-semibold text-primary disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 dark:disabled:border-slate-700 dark:disabled:bg-slate-800"
                    >
                      {isCurrent ? "Você continua daqui" : entry.active ? "Continuar daqui" : "Posição pausada"}
                    </button>
                  </form>
                      <form action={moveCycleEntry}><input type="hidden" name="entryId" value={entry.id} /><input type="hidden" name="direction" value="up" /><button className="min-h-11 rounded-control border px-3 text-sm">Subir</button></form>
                      <form action={toggleCycleEntry}><input type="hidden" name="entryId" value={entry.id} /><button className="min-h-11 rounded-control border px-3 text-sm">{entry.active ? "Pausar" : "Ativar"}</button></form>
                      <form action={duplicateCycleEntry}><input type="hidden" name="entryId" value={entry.id} /><button className="min-h-11 rounded-control border px-3 text-sm">Duplicar</button></form>
                      <form action={deleteCycleEntry}><input type="hidden" name="entryId" value={entry.id} /><ConfirmSubmitButton message="Excluir esta posição do ciclo? O histórico de estudos será preservado." className="min-h-11 rounded-control border border-rose-200 px-3 text-sm text-rose-700 dark:text-rose-300">Excluir</ConfirmSubmitButton></form>
                  </div>
                </CycleSequenceItem>
              );
            })}
          </ol>
        ) : (
          <div className="p-8 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary"><BookOpen size={21} /></span>
            <h4 className="mt-4 text-lg font-semibold">Seu ciclo ainda está vazio</h4>
            <p className="mx-auto mt-1 max-w-md text-sm text-textSecondary">Adicione matérias para começar ou monte o ciclo com as que já estão salvas em Guias. Detalhar assuntos é opcional.</p>
            <div className="mt-4 flex flex-col justify-center gap-2 sm:flex-row">
              <Link href="/base?import=1" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white">Importar planilha</Link>
              <Link href={guide._count.disciplines ? "/guias" : "/base?tab=disciplinas&novo=1"} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold dark:border-white/10">{guide._count.disciplines ? "Montar ciclo com minhas matérias" : "Adicionar matéria"}</Link>
            </div>
          </div>
        )}


      </section>

      <section className={styles.summary} aria-label="Histórico e meta semanal">
        <p><strong>{(totalMinutes / 60).toFixed(1)}h</strong> de estudo · <strong>{totalQuestions}</strong> questões · {accuracy.toFixed(1)}% de acertos</p>
        <p>Meta semanal: <strong>{weeklyQuestions}/{weeklyGoal}</strong> questões ({weeklyProgress.toFixed(0)}%)</p>
        <Link href="/estatisticas">Ver estatísticas <ArrowRight size={15}/></Link>
      </section>
      <details className="rounded-control border border-slate-200 bg-surface px-4 py-2 dark:border-white/5 dark:bg-panelDark">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-slate-700 dark:text-slate-200">Gerenciar ordem e pesos do ciclo</summary>
          <details className="mt-3 rounded-control bg-elevated px-3">
            <summary className="cursor-pointer list-none text-sm font-semibold text-primary">
              Já comecei este ciclo — escolher de onde continuar
            </summary>
            <p className="mt-2 text-sm text-textSecondary dark:text-textSecondary">
              Use isto se você já estudou algumas matérias antes de entrar no StudyFlow. O ajuste não cria sessões nem altera suas estatísticas.
            </p>
            <form action={setCyclePosition} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="min-w-0 flex-1 text-sm font-bold text-slate-700 dark:text-slate-200">
                Próxima matéria a estudar
                <select
                  name="entryId"
                  defaultValue={currentCycle?.entry.id}
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-surface px-3 text-sm dark:border-white/10 dark:bg-elevated"
                >
                  {activeEntries.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      #{entry.orderIndex} — {entry.subject.discipline.name} / {entry.subject.name}
                    </option>
                  ))}
                </select>
              </label>
              <button className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-5 text-sm font-semibold text-primary">
                <ArrowRight size={16} /> Continuar daqui
              </button>
            </form>
          </details>
        <div className="flex flex-wrap gap-2 border-t border-slate-200 py-3 text-sm dark:border-white/5">
          <Link href="/debug/ciclo?simular=200" className="inline-flex min-h-11 items-center gap-2 rounded-control border px-4 font-semibold"><CircleCheckBig size={16} /> Analisar novamente</Link>
          <Link href="/api/cycle/export?total=200" className="inline-flex min-h-11 items-center gap-2 rounded-control border px-4 font-semibold"><Download size={16} /> Exportar ciclo</Link>
          <Link href={`/ciclo?novo=${showAdd ? "0" : "1"}`} className="inline-flex min-h-11 items-center gap-2 rounded-control border px-4 font-semibold"><Plus size={16} /> {showAdd ? "Fechar" : "Adicionar posição"}</Link>
        </div>
      </details>


    </div>
  );
}
