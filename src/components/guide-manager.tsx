"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { Landscape } from "@/app/(app)/dashboard/agora-art";
import { Entry, Jump, Meter, PageTitle, PanelTitle } from "./horizon-resources";
import ui from "./horizon-resources.module.css";
import { ArrowRight, BookOpen, ChevronRight, Map, Repeat2, Settings, Target, PencilLine, Plus, Rows3, Trash2, X } from "lucide-react";
import {
  createGuideDisciplineAction,
  createStudyGuideAction,
  deleteGuideDisciplineAction,
  deleteStudyGuideAction,
  resetStudyGuideAction,
  selectStudyGuideAction,
  setGuideDisciplineActiveAction,
  updateGuideDisciplineAction,
  updateStudyGuideAction,
} from "@/app/actions";
import { ConfirmSubmitButton } from "./confirm-submit-button";
import { StudyGuideIcon } from "@/components/study-guide-icon";

type GuideDiscipline = {
  id: string;
  name: string;
  category: string | null;
  active: boolean;
  subjectCount: number;
};

type GuideItem = {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string | null;
  disciplines: GuideDiscipline[];
};

function DisciplineActiveButton({ discipline }: { discipline: GuideDiscipline }) {
  const { pending } = useFormStatus();
  const label = discipline.active ? "Pausar" : "Ativar";
  return (
    <button
      type="submit"
      formAction={setGuideDisciplineActiveAction}
      disabled={pending}
      aria-label={`${label} ${discipline.name}`}
      title={discipline.active ? "Retirar esta matéria do ciclo temporariamente, preservando o histórico." : "Incluir esta matéria nos estudos do ciclo."}
      className="min-h-11 rounded-md border border-primary/20 px-3 py-1 text-xs font-semibold text-primary disabled:cursor-wait disabled:opacity-60"
    >
      {pending ? "Salvando…" : label}
    </button>
  );
}

function GuidePreview({
  name,
  description,
  icon,
  color,
  disciplines,
}: {
  name: string;
  description?: string | null;
  icon: string;
  color: string;
  disciplines: GuideDiscipline[];
}) {
  const activeCount = disciplines.filter((item) => item.active).length;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-sm dark:border-white/5 dark:bg-panelDark">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-white/5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-textSecondary">Preview</span>
        <div className="flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-surface/20" />
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-surface/20" />
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-surface/20" />
        </div>
      </div>

      <div className="p-6 text-center">
        <div
          className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl ring-8"
          style={{
            backgroundColor: `${color}12`,
            color,
            boxShadow: `0 0 0 8px ${color}10`,
          }}
        >
          <StudyGuideIcon icon={icon} className="h-7 w-7" />
        </div>

        <h3 className="mt-5 text-2xl font-semibold leading-tight tracking-tight text-slate-900 dark:text-white">
          {name || "Novo guia"}
        </h3>
        <p className="mx-auto mt-3 max-w-[280px] text-sm text-textSecondary dark:text-textSecondary">
          {description || "Defina o foco deste guia e mantenha as matérias organizadas em um só lugar."}
        </p>

        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-textSecondary">
            <span>Matérias</span>
            <span className="text-primary">{disciplines.length} total</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-surface/10">
            <div
              className="h-2 rounded-full transition-all"
              style={{
                width: disciplines.length ? `${(activeCount / disciplines.length) * 100}%` : "0%",
                backgroundColor: color,
              }}
            />
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {disciplines.slice(0, 4).map((discipline) => (
            <span
              key={discipline.id}
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-textSecondary dark:border-white/10 dark:bg-surface/5 dark:text-textSecondary"
            >
              {discipline.name}
            </span>
          ))}
          {!disciplines.length ? (
            <span className="rounded-full border border-dashed border-slate-300 px-3 py-1 text-[11px] font-semibold text-textSecondary dark:border-white/10">
              Sem matérias
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function GuideEditor({
  mode,
  guide,
  iconOptions,
  colorOptions,
  selectedIcon,
  selectedColor,
  onIconChange,
  onColorChange,
  name,
  description,
  onNameChange,
  onDescriptionChange,
}: {
  mode: "create" | "edit";
  guide?: GuideItem | null;
  iconOptions: readonly string[];
  colorOptions: readonly string[];
  selectedIcon: string;
  selectedColor: string;
  onIconChange: (value: string) => void;
  onColorChange: (value: string) => void;
  name: string;
  description: string;
  onNameChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm dark:border-white/5 dark:bg-panelDark">
      <div className="mb-4 flex items-center gap-2">
        <div className="rounded-xl bg-primary/10 p-2 text-primary">
          <PencilLine className="h-4 w-4" />
        </div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          {mode === "create" ? "Novo guia" : "Guia atual"}
        </h2>
      </div>

      <div className="guide-editor-fields grid grid-cols-12 items-start gap-4">
        <div className="col-span-12 xl:col-span-8 space-y-3">
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.14em] text-textSecondary">Nome do guia</label>
            <input
              name="name"
              value={name}
              onChange={(event) => onNameChange(event.target.value)}
              placeholder="Ex.: Analista de TI - UERJ"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold outline-none focus:border-primary dark:border-white/10 dark:bg-elevated dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.14em] text-textSecondary">Descrição</label>
            <textarea
              name="description"
              value={description}
              onChange={(event) => onDescriptionChange(event.target.value)}
              placeholder="Sem descrição cadastrada."
              rows={2}
              className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none focus:border-primary dark:border-white/10 dark:bg-elevated dark:text-white"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-white/10 dark:bg-surface/5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-surface px-3 py-1 text-[11px] font-semibold text-textSecondary dark:border-white/10 dark:bg-panelDark dark:text-textSecondary">
                <StudyGuideIcon icon={selectedIcon} className="h-3.5 w-3.5" />
                Ícone selecionado
              </span>
              <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-surface px-3 py-1 text-[11px] font-semibold text-textSecondary dark:border-white/10 dark:bg-panelDark dark:text-textSecondary">
                <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: selectedColor }} />
                {selectedColor}
              </span>
            </div>
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-textSecondary">
              {mode === "create" ? "Novo guia" : guide ? "Guia principal" : ""}
            </span>
          </div>
        </div>

        <div className="col-span-12 xl:col-span-4">
          <div className="grid grid-cols-[minmax(0,1fr)_112px] gap-3">
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.14em] text-textSecondary">Ícone</label>
              <div className="grid grid-cols-4 gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-2.5 dark:border-white/10 dark:bg-elevated">
                {iconOptions.map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    aria-label={`Ícone ${icon}`} aria-pressed={selectedIcon === icon} onClick={() => onIconChange(icon)}
                    className={`flex h-12 w-full items-center justify-center rounded-xl border transition ${
                      selectedIcon === icon
                        ? "border-primary bg-primary text-white"
                        : "border-slate-200 bg-surface text-textSecondary hover:border-primary/30 dark:border-white/10 dark:bg-panelDark dark:text-textSecondary"
                    }`}
                  >
                    <StudyGuideIcon icon={icon} className="h-4.5 w-4.5" />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.14em] text-textSecondary">Cor</label>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center dark:border-white/10 dark:bg-elevated">
                <div className="grid grid-cols-2 gap-2">
                  {colorOptions.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={`Cor ${color}`} aria-pressed={selectedColor === color} onClick={() => onColorChange(color)}
                      className={`mx-auto h-9 w-9 rounded-full border-2 transition ${
                        selectedColor === color ? "border-slate-900 ring-2 ring-primary dark:border-white" : "border-transparent"
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
                <span className="mt-3 block text-[10px] font-medium text-textSecondary">{selectedColor}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function GuideManager({
  guides,
  activeGuideId,
  editing, seen, positions, examDate, weeklyGoal, setupNotice,
  iconOptions,
  colorOptions,
}: {
  guides: GuideItem[];
  activeGuideId: string;
  setupNotice: ReactNode;
  editing: boolean;
  seen: number;
  positions: number;
  examDate?: string;
  weeklyGoal?: number;
  iconOptions: readonly string[];
  colorOptions: readonly string[];
}) {
  const activeGuide = useMemo(
    () => guides.find((guide) => guide.id === activeGuideId) ?? guides[0] ?? null,
    [activeGuideId, guides],
  );

  const [showEditor, setShowEditor] = useState(editing || !guides.length);
  const [mode, setMode] = useState<"create" | "edit">(guides.length === 0 ? "create" : "edit");
  const [selectedIcon, setSelectedIcon] = useState(activeGuide?.icon ?? iconOptions[0] ?? "book-open");
  const [selectedColor, setSelectedColor] = useState(activeGuide?.color ?? colorOptions[0] ?? "#6366f1");
  const [draftName, setDraftName] = useState(activeGuide?.name ?? "");
  const [draftDescription, setDraftDescription] = useState(activeGuide?.description ?? "");
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newIcon, setNewIcon] = useState(iconOptions[0] ?? "book-open");
  const [newColor, setNewColor] = useState(colorOptions[0] ?? "#6366f1");

  useEffect(() => {
    if (!activeGuide) return;
    setSelectedIcon(activeGuide.icon);
    setSelectedColor(activeGuide.color);
    setDraftName(activeGuide.name);
    setDraftDescription(activeGuide.description ?? "");
    if (mode !== "create") {
      setMode("edit");
    }
  }, [activeGuide, mode]);

  const previewGuide =
    mode === "create"
      ? {
          name: newName,
          description: newDescription,
          icon: newIcon,
          color: newColor,
          disciplines: [] as GuideDiscipline[],
        }
      : {
          name: draftName || activeGuide?.name || "",
          description: draftDescription || activeGuide?.description || "",
          icon: selectedIcon,
          color: selectedColor,
          disciplines: activeGuide?.disciplines ?? [],
        };


  const total = activeGuide?.disciplines.reduce((sum, item) => sum + item.subjectCount, 0) ?? 0;
  const others = guides.filter(item => item.id !== activeGuideId);
  return (
    <div className={ui.stack}>
      <PageTitle action={<button className={showEditor ? ui.outline : ui.solid} type="button"
        onClick={() => { setShowEditor(!showEditor); if (!showEditor) setMode("create"); }}>
        {showEditor ? <><X size={16}/> Fechar</> : <><Plus size={16}/> Novo guia</>}
      </button>}>Guias de estudo</PageTitle>
      {(!showEditor || mode === "edit") && setupNotice}
      {!showEditor && <>
        {activeGuide && activeGuideId && <section className={ui.hero}>
          <Landscape />
          <div>
            <span className={ui.chip}><StudyGuideIcon icon={activeGuide.icon} className="size-4"/> Guia ativo</span>
            <h2>{activeGuide.name}</h2>
            {activeGuide.description && <p>{activeGuide.description}</p>}
            <div className={ui.actions}>
              <Link href="/dashboard" className={ui.primary}>Estudar <ArrowRight size={16}/></Link>
              <button className={ui.outline} onClick={() => { setMode("edit"); setShowEditor(true); }}><PencilLine size={15}/> Editar guia</button>
            </div>
          </div>
        </section>}
        <div className={activeGuideId ? ui.guideGrid : ui.stack}>
          {activeGuide && activeGuideId && <section className={ui.panel + " " + ui.index}>
            <PanelTitle action={<Jump href="/base">Gerenciar</Jump>}>Matérias do guia</PanelTitle>
            <div className={ui.heading + " my-3"}><span className={ui.caption}>{seen} de {total} assuntos vistos</span><strong>{total ? Math.round(seen * 100 / total) + "%" : "—"}</strong></div>
            <Meter label="Assuntos vistos" value={seen} max={total}/>
            {activeGuide.disciplines.map((item, index) => <Entry key={item.id} icon={BookOpen} tone={index}
              title={item.name} detail={item.subjectCount + " assuntos" + (item.active ? "" : " · Pausada")} href={"/base?discipline=" + item.id}/>)}
            {!total && <Entry icon={BookOpen} title="Adicionar conteúdo" href="/base" />}
          </section>}
          <div className={ui.stack}>
            <section className={ui.panel}>
              <PanelTitle>Trocar de guia</PanelTitle>
              {others.map(item => <form key={item.id} action={selectStudyGuideAction} className="border-b border-[var(--bd)]">
                <input type="hidden" name="studyGuideId" value={item.id}/>
                <button className={ui.entry}>
                  <span className={ui.symbol} style={{ color:item.color, backgroundColor:item.color + "16" }}><StudyGuideIcon icon={item.icon} className="size-5"/></span>
                  <span className={ui.label}><strong>{item.name}</strong><small>{item.disciplines.length} matérias</small></span><ChevronRight size={16}/>
                </button>
              </form>)}
              <p className={ui.caption + " mt-3"}>{others.length ? "Cada guia tem seu próprio ciclo e histórico." : "Crie outro guia para manter ciclos e históricos separados."}</p>
            </section>
            {activeGuideId && <section className={ui.panel + " " + ui.index}>
              <PanelTitle>Plano atual</PanelTitle>
              <Entry icon={Repeat2} title="Ciclo" detail={positions + " posições cadastradas"} href="/ciclo"/>
              <Entry icon={Map} tone={2} title="Planejamento" detail={examDate ? "Prova em " + examDate : "Data a definir"} href="/planejamento"/>
              <Entry icon={Target} tone={1} title="Metas" detail={weeklyGoal == null ? undefined : weeklyGoal + " questões por semana"} href="/metas"/>
              <Entry icon={Settings} tone={4} title="Configurações" detail="Preferências deste guia" href="/configuracoes"/>
            </section>}
          </div>
        </div>
      </>}
      {showEditor && <div className="guide-main-grid grid grid-cols-12 gap-5">
        <div className="col-span-12 lg:col-span-8 space-y-5">
          {mode === "create" ? (
            <form action={createStudyGuideAction} className="space-y-5">
              <input type="hidden" name="icon" value={newIcon} />
              <input type="hidden" name="color" value={newColor} />
              <GuideEditor
                mode="create"
                iconOptions={iconOptions}
                colorOptions={colorOptions}
                selectedIcon={newIcon}
                selectedColor={newColor}
                onIconChange={setNewIcon}
                onColorChange={setNewColor}
                name={newName}
                description={newDescription}
                onNameChange={setNewName}
                onDescriptionChange={setNewDescription}
              />
              <div className="flex justify-end">
                <button className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-white">Criar guia</button>
              </div>
            </form>
          ) : activeGuide ? (
            <>
            <form action={updateStudyGuideAction} className="space-y-5">
              <input type="hidden" name="studyGuideId" value={activeGuide.id} />
              <input type="hidden" name="icon" value={selectedIcon} />
              <input type="hidden" name="color" value={selectedColor} />
              <GuideEditor
                mode="edit"
                guide={activeGuide}
                iconOptions={iconOptions}
                colorOptions={colorOptions}
                selectedIcon={selectedIcon}
                selectedColor={selectedColor}
                onIconChange={setSelectedIcon}
                onColorChange={setSelectedColor}
                name={draftName}
                description={draftDescription}
                onNameChange={setDraftName}
                onDescriptionChange={setDraftDescription}
              />
              <div className="guide-save-actions flex justify-end">
                <button type="submit" className={ui.solid}>Salvar guia</button>
              </div>
            </form>
            <details className="guide-danger">
              <summary>Opções do guia</summary>
              <div className="flex flex-wrap items-center gap-3">
                <form action={resetStudyGuideAction}>
                  <input type="hidden" name="studyGuideId" value={activeGuide.id} />
                  <button type="button" className="rounded-xl border border-amber-400 px-4 py-2 text-sm font-semibold"
                    onClick={event => {
                      if (window.confirm(`Zerar o guia "${activeGuide.name}"? Isso apaga disciplinas, assuntos, ciclos e registros, mas mantém o guia.`)) {
                        event.currentTarget.form?.requestSubmit();
                      }
                    }}>
                    Zerar guia
                  </button>
                </form>
                {guides.length > 1 && <form action={deleteStudyGuideAction}>
                  <input type="hidden" name="expectedActiveId" value={activeGuideId} />
                  <input type="hidden" name="studyGuideId" value={activeGuide.id} />
                  <ConfirmSubmitButton className="rounded-xl border border-red-400 px-4 py-2 text-sm font-semibold text-danger"
                    message={`Excluir o guia "${activeGuide.name}"? Essa ação remove os dados vinculados a ele.`}>
                    Excluir guia
                  </ConfirmSubmitButton>
                </form>}
              </div>
            </details>
            </>
          ) : null}

          {mode === "edit" && activeGuide && activeGuideId ? (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-sm dark:border-white/5 dark:bg-panelDark">
              <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between dark:border-white/5">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-primary/10 p-2 text-primary">
                    <Rows3 className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold leading-none text-slate-900 dark:text-white">Disciplinas do guia</h2>
                    <p className="mt-1 text-xs text-textSecondary">Cada matéria entra no ciclo com Estudo geral. Detalhar os assuntos é opcional.</p>
                  </div>
                </div>

                <form action={createGuideDisciplineAction} className="flex flex-wrap items-center gap-2">
                  <input
                    name="name"
                    placeholder="Nova matéria"
                    className="w-40 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm outline-none focus:border-primary dark:border-white/10 dark:bg-elevated dark:text-white"
                  />
                  <input
                    name="category"
                    placeholder="Descrição curta"
                    className="w-40 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm outline-none focus:border-primary dark:border-white/10 dark:bg-elevated dark:text-white"
                  />
                  <button className="inline-flex items-center gap-1 rounded-lg bg-primary px-4 py-1.5 text-sm font-bold text-white">
                    <Plus className="h-4 w-4" />
                    Adicionar
                  </button>
                </form>
              </div>

              {activeGuide.disciplines.filter(item => item.subjectCount === 0).map(item => (
                <form hidden key={item.id} id={`excluir-materia-${item.id}`} action={deleteGuideDisciplineAction}>
                  <input type="hidden" name="disciplineId" value={item.id} />
                </form>
              ))}
              <div className="guide-discipline-list space-y-2 bg-slate-50/40 p-2 dark:bg-transparent">
                {activeGuide.disciplines.length ? (
                  activeGuide.disciplines.map((discipline) => (
                    <form
                      key={discipline.id}
                      action={updateGuideDisciplineAction}
                      className="grid grid-cols-12 items-center gap-3 rounded-xl border border-slate-200 bg-surface p-3 transition hover:border-primary/30 hover:shadow-sm dark:border-white/10 dark:bg-elevated"
                    >
                      <input type="hidden" name="disciplineId" value={discipline.id} />
                      <input type="hidden" name="active" value={String(!discipline.active)} />
                      <div className="col-span-12 lg:col-span-3">
                        <input
                          name="name"
                          defaultValue={discipline.name}
                          className="w-full border-none bg-transparent p-0 text-sm font-semibold text-slate-700 outline-none focus:ring-0 dark:text-white"
                        />
                        <p className="mt-1 text-xs text-textSecondary">{discipline.active ? "Matéria ativa" : "Matéria pausada"}</p>
                      </div>

                      <div className="col-span-12 lg:col-span-3">
                        <input
                          name="category"
                          defaultValue={discipline.category ?? ""}
                          placeholder="Descrição"
                          className="w-full border-none bg-transparent p-0 text-xs text-textSecondary outline-none focus:ring-0 dark:text-textSecondary"
                        />
                      </div>

                      <div className="col-span-12 text-center lg:col-span-2">
                        {discipline.subjectCount > 0 ? (
                          <Link href={`/base?tab=assuntos&novo=1&discipline=${discipline.id}`} className="inline-flex min-h-11 items-center rounded-md border border-primary/20 px-2 py-1 text-xs font-medium text-primary">
                            Detalhar assuntos ({discipline.subjectCount})
                          </Link>
                        ) : (
                          <Link href={`/base?tab=assuntos&novo=1&discipline=${discipline.id}`} className="inline-flex min-h-11 items-center rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">
                            Adicionar assuntos
                          </Link>
                        )}
                      </div>

                      <div className="col-span-12 flex flex-wrap items-center justify-end gap-2 lg:col-span-4">
                        <button type="submit" className="rounded-md bg-primary/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-primary">
                          Salvar
                        </button>
                        <DisciplineActiveButton discipline={discipline} />
                        <button
                          type="button"
                          form={`excluir-materia-${discipline.id}`}
                          title={discipline.subjectCount > 0 ? "A matéria possui assuntos vinculados." : "Excluir matéria"}
                          disabled={discipline.subjectCount > 0}
                          onClick={(event) => {
                            if (discipline.subjectCount === 0 && window.confirm(`Excluir a disciplina "${discipline.name}"? Essa ação não pode ser desfeita.`)) {
                              event.currentTarget.form?.requestSubmit();
                            }
                          }}
                          className="rounded-md bg-red-50 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-red-500/10 dark:text-red-300"
                        >
                          Excluir
                        </button>
                      </div>
                    </form>
                  ))
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-sm text-textSecondary dark:border-white/10 dark:text-textSecondary">
                    Este guia ainda não tem matérias. Adicione a primeira acima.
                  </div>
                )}
              </div>
            </section>
          ) : null}
        </div>

        <div className="col-span-12 lg:col-span-4 space-y-5">
          <GuidePreview
            name={previewGuide.name}
            description={previewGuide.description}
            icon={previewGuide.icon}
            color={previewGuide.color}
            disciplines={previewGuide.disciplines}
          />
          {mode === "edit" && guides.length > 1 ? (
            <details className="rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm dark:border-white/5 dark:bg-panelDark"><summary className="cursor-pointer text-sm font-semibold text-textSecondary">Gerenciar exclusão de guias</summary>
              <div className="mb-4 flex items-center gap-2">
                <Trash2 className="h-4 w-4 text-red-500" />
                <h4 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-800 dark:text-white">Excluir guia</h4>
              </div>
              <div className="space-y-2">
                {guides.map((guide) => (
                  <form key={guide.id} action={deleteStudyGuideAction}>
                  <input type="hidden" name="expectedActiveId" value={activeGuideId} />
                    <input type="hidden" name="studyGuideId" value={guide.id} />
                    <ConfirmSubmitButton
                      message={`Excluir o guia "${guide.name}"? Essa ação remove os dados vinculados a ele.`}
                      className="flex w-full items-center justify-between rounded-xl border border-red-200 bg-red-50 px-3 py-3 text-left text-sm font-semibold text-red-700 transition hover:bg-red-100 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span
                          className="flex h-9 w-9 items-center justify-center rounded-xl"
                          style={{ backgroundColor: `${guide.color}16`, color: guide.color }}
                        >
                          <StudyGuideIcon icon={guide.icon} className="h-4 w-4" />
                        </span>
                        <span className="truncate">{guide.name}</span>
                      </span>
                      <Trash2 className="h-4 w-4 shrink-0" />
                    </ConfirmSubmitButton>
                  </form>
                ))}
              </div>
            </details>
          ) : null}
        </div>
      </div>}
    </div>
  );
}
