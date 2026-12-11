import { AppShell } from "@/components/app-shell";
import { ensureAuthenticated } from "@/app/actions";
import { requireUser } from "@/lib/auth";
import { getStudyGuideState } from "@/lib/study-guide";
import { prisma } from "@/lib/prisma";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  await ensureAuthenticated();
  const user = await requireUser();
  const state = await getStudyGuideState(user.id);
  // Leitura simples (sem criar registros) da data da prova do guia ativo, para a contagem regressiva do menu.
  const examDate = state.activeGuide
    ? await prisma.studyGuideSettings.findUnique({ where: { studyGuideId: state.activeGuide.id }, select: { examDate: true } }).then(row => row?.examDate ?? null).catch(() => null)
    : null;
  return (
    <AppShell
      examDate={examDate ? examDate.toISOString() : null}
      currentUser={{
        name: user.name,
        email: user.email,
      }}
      currentGuide={
        state.activeGuide
          ? {
              id: state.activeGuide.id,
              name: state.activeGuide.name,
              icon: state.activeGuide.icon,
              color: state.activeGuide.color,
            }
          : undefined
      }
      guideOptions={state.guides.map((guide) => ({
        id: guide.id,
        name: guide.name,
        icon: guide.icon,
        color: guide.color,
      }))}
    >
      {children}
    </AppShell>
  );
}
