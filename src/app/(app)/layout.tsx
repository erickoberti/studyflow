import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/lib/auth";
import { getStudyGuideState } from "@/lib/study-guide";
import { prisma } from "@/lib/prisma";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const state = await getStudyGuideState(user.id);
  // Leitura simples (sem criar registros) da data da prova do guia ativo, para a contagem regressiva do menu.
  const now = new Date();
  const [examDate, reviewsDue] = state.activeGuide ? await Promise.all([
    prisma.studyGuideSettings.findUnique({ where: { studyGuideId: state.activeGuide.id }, select: { examDate: true } }).then(row => row?.examDate ?? null).catch(() => null),
    // Um assunto conta uma vez, como na tela Agora.
    prisma.reviewSchedule.findMany({ where: { userId: user.id, studyGuideId: state.activeGuide.id, status: "PENDING", dueAt: { lte: now } }, distinct: ["subjectId"], select: { id: true } }).then(rows => rows.length).catch(() => 0),
  ]) : [null, 0];
  const daysToExam = examDate ? Math.ceil((examDate.getTime() - now.getTime()) / 86_400_000) : null;
  const examCountdown = examDate && daysToExam !== null && daysToExam >= 0
    ? { days: daysToExam, date: new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" }).format(examDate) }
    : null;
  return (
    <AppShell
      examCountdown={examCountdown}
      reviewsDue={reviewsDue}
      currentUser={{
        id: user.id,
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
