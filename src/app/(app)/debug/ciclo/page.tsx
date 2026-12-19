import shell from "@/components/official-shell.module.css";
import styles from "./check.module.css";
import { getCycleProgram } from "@/lib/programmed-cycle-service";
import { getStudyGuideSettings } from "@/lib/study-guide-settings";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { ArrowLeft, CalendarClock, CheckCircle2, CircleAlert, Download, Gauge, Settings, Target } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireActiveStudyGuide } from "@/lib/study-guide";
import { getCycleDebug } from "@/lib/cycle-debug";

const simulationOptions = [20, 100, 200, 500];
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export default async function CycleDebugPage({ searchParams }: { searchParams?: Promise<{ simular?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const requestedTotal = Number(params?.simular ?? 200);
  const total = simulationOptions.includes(requestedTotal) ? requestedTotal : 200;
  const [debug, program, settings, entries] = await Promise.all([
    getCycleDebug(user.id, guide.id, total),
    getCycleProgram(user.id, guide.id),
    getStudyGuideSettings(user.id, guide.id),
    prisma.cycleEntry.findMany({
      where: { userId: user.id, studyGuideId: guide.id, active: true },
      orderBy: { orderIndex: "asc" },
      select: { disciplineId: true, subject: { select: { disciplineId: true } } },
    }),
  ]);
  const blocks = program
    ? program.items.filter(p => p.roundNumber === program.currentRound).map(p => ({ name: p.discipline.name, minutes: p.plannedMinutes ?? settings.sessionMinutes }))
    : entries.flatMap(p => {
        const group = debug.details.find(item => item.discipline.id === (p.disciplineId ?? p.subject?.disciplineId));
        return group?.subjects.length ? [{ name: group.discipline.name, minutes: settings.sessionMinutes }] : [];
      });
  const minutes = blocks.reduce((n, b) => n + b.minutes, 0);
  const names = [...new Set(blocks.map(b => b.name))];
  const projection = debug.questionProjection;
  const max = Math.max(1, ...debug.distribution.map((item) => item.count));

  return (
    <div className={`${shell.screen} ${styles.page} space-y-5`}>
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <Link href="/ciclo" className="inline-flex items-center gap-2 text-sm font-bold text-primary"><ArrowLeft size={16} /> Voltar ao ciclo</Link>

          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Verificar ciclo</h1>
          <p className="mt-1 text-sm text-textSecondary">Confira se todas as matérias aparecem e projete seu volume de questões até a prova.</p>
        </div>
          <div className="flex flex-wrap items-center gap-2">
            <a href={`/api/cycle/export?total=${total}`} className="inline-flex items-center gap-2 rounded-xl border border-primary/30 px-4 py-2 text-sm font-semibold text-primary">
              <Download size={16} /> Exportar análise
            </a>
            <Link href="/ciclo/configuracao" className="sf-secondary"><Settings size={15} /> Editar ciclo</Link>
          </div>
      </header>
      <section>
        <div className={styles.metrics}>
          <div>Carga por volta<b>{minutes} min</b></div>
          <div>Matérias<b>{names.length}</b></div>
          <div>Posições<b>{blocks.length}</b></div>
        </div>
        <h2>Distribuição da volta</h2>
        <p className="text-xs text-textSecondary">{guide.name}{program && " · volta " + program.currentRound}</p>
        {names.map((name, index) => {
          const load = blocks.filter(b => b.name === name).reduce((n, b) => n + b.minutes, 0);
          const ratio = minutes ? 100 * load / minutes : 0;
          return <div className={styles.bar} key={name}>
            <p><span>{name}</span><span>{load} min · {number.format(ratio)}%</span></p>
            <div><div style={{ background: "var(--g" + index % 5 + ")", width: ratio + "%" }} /></div>
          </div>;
        })}
        {!blocks.length && <p>Sem posições ativas neste guia.</p>}
      </section>

      <section className="rounded-3xl border border-slate-200 bg-surface p-5 dark:border-white/5 dark:bg-panelDark sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div><h2 className="text-xl font-semibold">Validação da sequência</h2><p className="mt-1 text-sm text-textSecondary">Simulação por pesos, independente da matriz de voltas. Sua posição e seu histórico ficam preservados.</p></div>
          <div className="flex flex-wrap gap-2">
            {simulationOptions.map((amount) => <Link key={amount} href={`/debug/ciclo?simular=${amount}`} className={total === amount ? "sf-primary" : "sf-secondary"} aria-current={total === amount ? "page" : undefined}>{amount} sessões</Link>)}
          </div>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <article className={`rounded-2xl p-5 ${debug.validator?.pass ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200" : "bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200"}`}>
            {debug.validator?.pass ? <CheckCircle2 size={24} /> : <CircleAlert size={24} />}
            <p className="mt-3 text-xs font-semibold uppercase tracking-wider">Resultado</p><p className="mt-1 text-2xl font-semibold">{debug.validator?.pass ? "Ciclo válido" : "Requer atenção"}</p><p className="mt-1 text-sm">{debug.validator?.messages[0]}</p>
          </article>
          <article className="rounded-2xl bg-slate-50 p-5 dark:bg-elevated">
            <Target className="text-primary" size={24} /><p className="mt-3 text-xs font-semibold uppercase tracking-wider text-textSecondary">Cobertura</p><p className="mt-1 text-2xl font-semibold">{debug.distribution.filter((item) => item.count > 0).length}/{debug.distribution.length} assuntos</p><p className="mt-1 text-sm text-textSecondary">{debug.allAppeared ? "Todos apareceram na sequência." : "Há assuntos que não apareceram."}</p>
          </article>
          <article className="rounded-2xl bg-slate-50 p-5 dark:bg-elevated">
            <Gauge className="text-primary" size={24} /><p className="mt-3 text-xs font-semibold uppercase tracking-wider text-textSecondary">Maior intervalo</p><p className="mt-1 text-2xl font-semibold">{debug.validator?.maxGap ?? 0} sessões</p><p className="mt-1 text-sm text-textSecondary">Maior distância entre duas aparições do mesmo assunto.</p>
          </article>
        </div>
      </section>

      <section className={styles.projection}>
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-textSecondary">Projeção até a prova</p><h2 className="mt-1 text-2xl font-semibold">Quanto ainda cabe no seu plano</h2><p className="mt-2 max-w-2xl text-sm text-textSecondary">O cálculo usa a meta diária configurada e soma o resultado às questões que você já registrou neste guia.</p></div>
          <CalendarClock size={30} className="shrink-0 text-textSecondary" />
        </div>
        {projection.examDate ? (
          <>
            <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <ProjectionMetric label="Dias restantes" value={number.format(projection.daysRemaining ?? 0)} />
              <ProjectionMetric label="Já realizadas" value={number.format(projection.completedQuestions)} />
              <ProjectionMetric label="Meta por dia" value={number.format(projection.dailyQuestionsGoal)} />
              <ProjectionMetric label="Questões adicionais" value={number.format(projection.additionalQuestions ?? 0)} emphasized />
              <ProjectionMetric label="Total projetado" value={number.format(projection.projectedTotal ?? 0)} emphasized />
            </div>
            <div className="mt-4 rounded-2xl bg-elevated p-4 text-sm text-textSecondary">
              <strong className="text-textPrimary">Conta:</strong> {projection.daysRemaining} dias × {projection.dailyQuestionsGoal} questões/dia = {number.format(projection.additionalQuestions ?? 0)} novas questões. Com as {number.format(projection.completedQuestions)} já feitas, a projeção chega a {number.format(projection.projectedTotal ?? 0)}.
              {projection.completedQuestions > 0 ? <span className="mt-2 block">Seu ritmo registrado é de {number.format(projection.currentDailyAverage)} questões/dia; mantido esse ritmo, seriam cerca de {number.format(projection.projectedAtCurrentPace ?? 0)} no total até a prova.</span> : null}
            </div>
          </>
        ) : (
          <div className="mt-6 rounded-2xl bg-elevated p-5"><h3 className="font-semibold">Defina a data da prova para ativar a projeção</h3><p className="mt-1 text-sm text-textSecondary">A meta diária já está em {projection.dailyQuestionsGoal} questões. Falta apenas informar quando será a prova.</p><Link href="/configuracoes" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-surface px-4 py-2.5 text-sm font-semibold text-primary"><Settings size={16} /> Abrir configurações</Link></div>
        )}
      </section>

      <section className={styles.columns}>
        <article className="rounded-3xl border border-slate-200 bg-surface p-5 dark:border-white/5 dark:bg-panelDark sm:p-6">
          <h2 className="text-lg font-semibold">Frequência por assunto</h2>
          <div className="mt-4 max-h-[32rem] space-y-4 overflow-auto pr-1">
            {debug.distribution.map((item) => <div key={`${item.discipline}-${item.subject}`}><div className="flex items-end justify-between gap-4 text-sm"><span><b className="block">{item.subject}</b><span className="text-xs text-textSecondary">{item.discipline}</span></span><b>{item.count}×</b></div><div className="mt-1.5 h-2.5 rounded-full bg-slate-100 dark:bg-elevated"><div className={`h-full rounded-full ${item.count ? "bg-primary" : "bg-rose-400"}`} style={{ width: `${item.count ? Math.max(3, item.count / max * 100) : 2}%` }} /></div></div>)}
          </div>
        </article>
        <article className="rounded-3xl border border-slate-200 bg-surface p-5 dark:border-white/5 dark:bg-panelDark sm:p-6">
          <h2 className="text-lg font-semibold">Sequência simulada</h2><p className="mt-1 text-sm text-textSecondary">Ordem prevista pela simulação por pesos.</p>
          <div className="mt-4 max-h-[32rem] overflow-auto rounded-2xl bg-slate-50 p-4 text-sm dark:bg-elevated">{debug.simulation.map((row) => <p key={row.session} className="border-b border-slate-200 py-2 last:border-0 dark:border-white/5"><b>#{row.session}</b> · {row.discipline} → {row.subject}</p>)}</div>
        </article>
      </section>
    </div>
  );
}

function ProjectionMetric({ label, value, emphasized = false }: { label: string; value: string; emphasized?: boolean }) {
  return <article className={`rounded-2xl p-4 ${emphasized ? "bg-surface text-primary" : "bg-surface/10"}`}><p className={`text-xs font-semibold uppercase tracking-wider ${emphasized ? "text-primary/70" : "text-textSecondary"}`}>{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p></article>;
}
