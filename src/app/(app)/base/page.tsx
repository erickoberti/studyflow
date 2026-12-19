import { PageTitle, Jump } from "@/components/horizon-resources";
import ui from "@/components/horizon-resources.module.css";
import shell from "@/components/official-shell.module.css";
import { DisciplineCatalog } from "@/components/discipline-catalog";
import { SubjectReferenceFields } from "@/components/subject-reference-fields";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { GuideSetupNotice } from "@/components/guide-setup-notice";
import Link from "next/link";
import {
  createDiscipline,
  createSubject,
  deleteAllGuideDisciplinesAction,
  deleteAllSubjectsAction,
  updateDiscipline,
  updateSubject,
  updateSubjectOrganization,
} from "@/app/actions";
import { ImportBaseForm } from "@/components/forms/import-base-form";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireActiveStudyGuide } from "@/lib/study-guide";

export default async function BasePage({
  searchParams,
}: {
  searchParams?: Promise<{
    page?: string;
    discipline?: string;
    tab?: string;
    import?: string;
    novo?: string;
    edit?: string;
    editSubject?: string;
    saved?: string;
  }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const tab = params?.tab === "disciplinas" ? "disciplinas" : "assuntos";
  const showImport = params?.import === "1";
  const showForm = params?.novo === "1";
  const editDisciplineId = tab === "disciplinas" ? params?.edit ?? "" : "";
  const editSubjectId = tab === "assuntos" ? params?.editSubject ?? "" : "";
  const saved = params?.saved ?? "";

  const [disciplines, subjectsRaw, positions] = await Promise.all([
    prisma.discipline.findMany({
      where: { userId: user.id, studyGuideId: guide.id },
      orderBy: [{ name: "asc" }],
    }),
    prisma.subject.findMany({
      where: { userId: user.id, studyGuideId: guide.id },
      include: {
        discipline: true, progress: true,
        programmedItems: { where: { program: { userId: user.id, studyGuideId: guide.id } }, select: { tecTopic: true, tecDiscipline: true, tecUrl: true, tecStatus: true, roundNumber: true, entry: { select: { orderIndex: true } } }, orderBy: { roundNumber: "asc" } },
        cycleEntries: {
          where: { userId: user.id, studyGuideId: guide.id },
          orderBy: { orderIndex: "asc" },
          take: 1,
        },
      },
    }),
    prisma.cycleEntry.findMany({
      where: { userId: user.id, studyGuideId: guide.id, active: true },
      select: { disciplineId: true, subject: { select: { disciplineId: true } } },
    }),
  ]);

  const subjects = [...subjectsRaw].sort((a, b) => {
    const orderA = a.cycleEntries[0]?.orderIndex ?? Number.MAX_SAFE_INTEGER;
    const orderB = b.cycleEntries[0]?.orderIndex ?? Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;
    return a.name.localeCompare(b.name);
  });

  const disciplineOrderMap = new Map<string, number>();
  for (const subject of subjects) {
    const order = subject.cycleEntries[0]?.orderIndex;
    if (order === undefined) continue;
    const current = disciplineOrderMap.get(subject.disciplineId);
    if (current === undefined || order < current) {
      disciplineOrderMap.set(subject.disciplineId, order);
    }
  }

  const sortedDisciplines = [...disciplines].sort((a, b) => {
    const orderA = a.sortOrder ?? disciplineOrderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const orderB = b.sortOrder ?? disciplineOrderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;
    return a.name.localeCompare(b.name);
  });

  const editingDiscipline = editDisciplineId
    ? sortedDisciplines.find((discipline) => discipline.id === editDisciplineId) ?? null
    : null;
  const editingSubject = editSubjectId ? subjects.find((subject) => subject.id === editSubjectId) ?? null : null;
  const isProgrammed = Boolean(editingSubject?.programmedItems.length);

  const showDisciplineEditor = tab === "disciplinas" && (showForm || Boolean(editingDiscipline));
  const showSubjectEditor = tab === "assuntos" && (showForm || Boolean(editingSubject));
  const subjectRedirectTo = editingSubject ? "/base?tab=assuntos&saved=subject-updated" : "/base?tab=assuntos&saved=subject-created";
  const successMessage =
    saved === "subject-created"
      ? "Assunto criado com sucesso."
      : saved === "subject-updated"
        ? "Assunto atualizado com sucesso."
        : "";

  return (
    <div className={`${shell.screen} ${ui.screen} ${ui.stack}`}>
      <GuideSetupNotice name={guide.name} {...guide._count} />
      <PageTitle action={<Jump href="/cadernos">Cadernos</Jump>}>Matérias e assuntos</PageTitle>
      <div className={ui.actions}>
        <Link href="/base?import=1" className={ui.outline}>Importar</Link>
        <Link href="/base?tab=assuntos&novo=1" className={ui.outline}>Novo assunto</Link>
        <Link href="/base?tab=disciplinas&novo=1" className={ui.solid}>＋ Nova matéria</Link>
      </div>

      {showImport ? (
        <section className="space-y-4">
          <h3 className="text-sm font-extrabold uppercase tracking-[0.12em] text-textSecondary">Importar cadastro-base</h3>
          <p className="mt-1 text-xs text-textSecondary">Baixe o modelo, preencha as colunas e envie o CSV.</p>
          <ImportBaseForm />
        </section>
      ) : null}

      {successMessage ? (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          {successMessage}
        </section>
      ) : null}

      <section className="space-y-4">
        <div className="space-y-6">
          {showDisciplineEditor ? (
            <div className="max-w-md">
              <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-primary/20 dark:bg-elevated">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {editingDiscipline ? "Editar matéria" : "Nova matéria"}
                </h3>
                <form action={editingDiscipline ? updateDiscipline : createDiscipline} className="mt-4 space-y-3">
                  {editingDiscipline ? <input type="hidden" name="disciplineId" value={editingDiscipline.id} /> : null}
                  <input
                    name="name"
                    placeholder="Nome da matéria"
                    aria-label="Nome da matéria"
                    required
                    defaultValue={editingDiscipline?.name ?? ""}
                    className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2.5 text-sm text-slate-900 dark:border-primary/30 dark:bg-backgroundDark dark:text-white"
                  />
                  <input
                    name="sortOrder"
                    type="number"
                    min={1}
                    placeholder="Ordem da matéria"
                    aria-label="Ordem da matéria"
                    defaultValue={editingDiscipline?.sortOrder ?? ""}
                    className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2.5 text-sm text-slate-900 dark:border-primary/30 dark:bg-backgroundDark dark:text-white"
                  />
                  <div className="flex gap-2">
                    <button className="flex-1 rounded-lg bg-primary py-2.5 text-sm font-bold text-white">
                      {editingDiscipline ? "Salvar matéria" : "Criar matéria"}
                    </button>
                    <Link
                      href="/base?tab=disciplinas"
                      className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-textSecondary dark:border-primary/30 dark:text-textSecondary"
                    >
                      Cancelar
                    </Link>
                  </div>
                </form>
              </section>
            </div>
          ) : null}

          {showSubjectEditor ? (
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-primary/20 dark:bg-elevated">
              <div className="flex flex-col gap-1 border-b border-slate-200 pb-3 dark:border-primary/15 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {editingSubject ? "Editar assunto" : "Novo assunto"}
                  </h3>
                  <p className="mt-1 text-xs text-textSecondary dark:text-textSecondary">
                    Escolha a matéria e informe o assunto, seu peso e as referências.
                  </p>
                </div>
                <Link
                  href="/base?tab=assuntos"
                  className="text-sm font-semibold text-textSecondary hover:text-slate-700 dark:text-textSecondary"
                >
                  Fechar
                </Link>
              </div>
              <form action={editingSubject ? isProgrammed ? updateSubjectOrganization : updateSubject : createSubject} className="mt-4 space-y-4">
                {editingSubject ? <input type="hidden" name="subjectId" value={editingSubject.id} /> : null}
                <input type="hidden" name="redirectTo" value={subjectRedirectTo} />
                <div className="grid gap-3 lg:grid-cols-[1.2fr_1fr_120px_120px]">
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase tracking-[0.14em] text-textSecondary dark:text-textSecondary" htmlFor="subject-name">
                      Assunto
                    </label>
                    <input
                      id="subject-name" disabled={isProgrammed} name="name"
                      placeholder="Título do assunto"
                      required
                      defaultValue={editingSubject?.name ?? ""}
                      className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2.5 text-sm text-slate-900 dark:border-primary/30 dark:bg-backgroundDark dark:text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase tracking-[0.14em] text-textSecondary dark:text-textSecondary" htmlFor="subject-disciplineId">
                      Matéria
                    </label>
                    <select
                      id="subject-disciplineId" disabled={isProgrammed} name="disciplineId"
                      required
                      defaultValue={editingSubject?.disciplineId ?? params?.discipline ?? disciplines.find((discipline) => discipline.active)?.id ?? disciplines[0]?.id}
                      className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2.5 text-sm text-slate-900 dark:border-primary/30 dark:bg-backgroundDark dark:text-white"
                    >
                      {disciplines.map((discipline) => (
                        <option key={discipline.id} value={discipline.id}>
                          {discipline.name}{discipline.active ? "" : " (inativa)"}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase tracking-[0.14em] text-textSecondary dark:text-textSecondary" htmlFor="subject-orderIndex">
                      Ordem (opcional)
                    </label>
                    <input
                      id="subject-orderIndex" disabled={isProgrammed} name="orderIndex"
                      type="number"
                      min={1}
                      placeholder="Ordem"
                      defaultValue={editingSubject?.cycleEntries[0]?.orderIndex ?? ""}
                      className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2.5 text-sm text-slate-900 dark:border-primary/30 dark:bg-backgroundDark dark:text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase tracking-[0.14em] text-textSecondary dark:text-textSecondary" htmlFor="subject-weight">
                      Peso
                    </label>
                    <input
                      id="subject-weight" disabled={isProgrammed} name="weight"
                      type="number"
                      min={1}
                      max={5}
                      defaultValue={editingSubject?.weight ?? 1}
                      className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2.5 text-sm text-slate-900 dark:border-primary/30 dark:bg-backgroundDark dark:text-white"
                    />
                  </div>
                </div>
                <p className="text-xs text-textSecondary">{isProgrammed ? "O conteúdo e a ordem deste assunto são definidos na matriz das voltas." : "Novos assuntos participam dos estudos da matéria. Preencha a ordem apenas para acrescentar ou mover uma posição do ciclo."}</p>
                <SubjectReferenceFields key={editingSubject?.id ?? "new"} initialReference={editingSubject?.tecReference} groupName={editingSubject?.groupName} programmed={isProgrammed} />
                <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase tracking-[0.14em] text-textSecondary dark:text-textSecondary" htmlFor="subject-notes">
                      Observações
                    </label>
                    <textarea
                      id="subject-notes" name="notes"
                      rows={2}
                      placeholder="Observações do assunto"
                      defaultValue={editingSubject?.notes ?? ""}
                      className="min-h-[68px] w-full rounded-lg border border-slate-300 bg-surface px-3 py-2.5 text-sm text-slate-900 dark:border-primary/30 dark:bg-backgroundDark dark:text-white"
                    />
                  </div>
                  <div className="flex items-end gap-2 self-stretch">
                    <button className="rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-white">
                      {editingSubject ? "Salvar assunto" : "Criar assunto"}
                    </button>
                    <Link
                      href="/base?tab=assuntos"
                      className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-textSecondary dark:border-primary/30 dark:text-textSecondary"
                    >
                      Cancelar
                    </Link>
                  </div>
                </div>
              </form>
            </section>
          ) : null}

          <DisciplineCatalog key={params?.discipline ?? "all"} initialDiscipline={params?.discipline} groups={sortedDisciplines.map(discipline => ({id:discipline.id,name:discipline.name,active:discipline.active,
            positions: positions.filter(entry => (entry.disciplineId ?? entry.subject?.disciplineId) === discipline.id).length,
            topics:subjects.filter(s=>s.disciplineId===discipline.id).map(s=>({id:s.id,name:s.name,weight:s.weight,notes:s.notes,groupName:s.groupName,tecReference:s.tecReference,programReferences:s.programmedItems.map(item=>({round:item.roundNumber,position:item.entry.orderIndex,topic:item.tecTopic,discipline:item.tecDiscipline,url:item.tecUrl,status:item.tecStatus})),active:s.active,questions:s.progress?.totalQuestions??0,percentage:s.progress?.averagePercentage??0,studied:Boolean(s.progress?.lastStudiedAt)}))}))} />
          <details className="mt-6 rounded-xl border p-4"><summary className="cursor-pointer text-sm">Gerenciar cadastro e exportação</summary><div className="flex flex-wrap gap-4 pt-4"><Link href="/api/export/csv" className="sf-secondary">Exportar</Link><Link href="/base?tab=assuntos&novo=1" className="sf-secondary">Novo assunto</Link><form action={deleteAllGuideDisciplinesAction}><input type="hidden" name="studyGuideId" value={guide.id} /><ConfirmSubmitButton message="Excluir todas as matérias e seus assuntos deste guia? Exporte um backup nas configurações antes de continuar." className="text-sm text-danger">Excluir todas disciplinas</ConfirmSubmitButton></form><form action={deleteAllSubjectsAction}><input type="hidden" name="studyGuideId" value={guide.id} /><ConfirmSubmitButton message="Excluir todos os assuntos deste guia? Exporte um backup nas configurações antes de continuar." className="text-sm text-danger">Excluir todos assuntos</ConfirmSubmitButton></form></div></details>        </div>
      </section>
    </div>
  );
}
