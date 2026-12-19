import { prisma } from "@/lib/prisma";
import { getStudyGuideSettings } from "@/lib/study-guide-settings";
import ui from "@/components/horizon-resources.module.css";
import shell from "@/components/official-shell.module.css";
import visual from "@/components/resource-screens.module.css";
import { GuideManager } from "@/components/guide-manager";
import { GuideSetupNotice } from "@/components/guide-setup-notice";
import { requireUser } from "@/lib/auth";
import { getStudyGuidesWithDisciplines, STUDY_GUIDE_COLORS, STUDY_GUIDE_ICONS } from "@/lib/study-guide";

export default async function GuiasPage({ searchParams }: { searchParams: Promise<{ editar?: string; bloqueio?: string }> }) {
  const user = await requireUser();
  const state = await getStudyGuidesWithDisciplines(user.id);

  const { editar, bloqueio } = await searchParams;
  const editing = editar === "1";
  const warning = bloqueio === "guia"
    ? "O guia ativo mudou ou está indisponível. Confira a seleção antes de tentar novamente. Nada foi excluído."
    : bloqueio === "sessao"
      ? "Há uma sessão aberta neste guia. Volte a ele e finalize a sessão antes de excluir dados. Nada foi excluído."
      : null;
  const activeId = state.activeGuide?.id;
  const [seen, settings] = activeId ? await Promise.all([
    prisma.subjectProgress.count({ where: { userId: user.id, studyGuideId: activeId, lastStudiedAt: { not: null } } }),
    getStudyGuideSettings(user.id, activeId),
  ]) : [0, null] as const;

  const guides = state.guides.map((guide) => ({
    id: guide.id,
    name: guide.name,
    icon: guide.icon,
    color: guide.color,
    description: guide.description,
    disciplines: guide.disciplines.map((discipline) => ({
      id: discipline.id,
      name: discipline.name,
      category: discipline.category,
      active: discipline.active,
      subjectCount: discipline._count.subjects,
    })),
  }));

  return (
    <div className={`${shell.screen} ${visual.page} ${visual.guides} ${ui.screen} ${ui.stack}`}>
      {warning && <p role="alert" className="rounded-xl border p-4 text-sm">{warning}</p>}
      <GuideManager
        setupNotice={state.activeGuide ? <GuideSetupNotice
          name={state.activeGuide.name}
          {...state.activeGuide._count}
          studyGuideId={state.activeGuide.id}
          activeDisciplineNames={state.guides.find((guide) => guide.id === state.activeGuide?.id)?.disciplines.filter((discipline) => discipline.active).map((discipline) => discipline.name) ?? []}
        /> : null}
        key={String(activeId) + String(editing)}
        editing={editing}
        seen={seen}
        positions={state.activeGuide?._count.cycleEntries ?? 0}
        examDate={settings?.examDate?.toLocaleDateString("pt-BR", { timeZone: "UTC" })}
        weeklyGoal={settings?.weeklyQuestionsGoal}
        guides={guides}
        activeGuideId={state.activeGuide?.id ?? ""}
        iconOptions={STUDY_GUIDE_ICONS}
        colorOptions={STUDY_GUIDE_COLORS}
      />
    </div>
  );
}
