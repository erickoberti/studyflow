import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCycleTargets, ownedGuide } from "@/lib/vertical-syllabus-service";

export default async function SyllabusPositionPage({ searchParams }: { searchParams: Promise<{ guia?: string; vinculo?: string; edital?: string }> }) {
  const { guia, vinculo, edital } = await searchParams;
  const user = await requireUser();
  if (typeof guia !== "string" || typeof vinculo !== "string" || guia.length > 100 || vinculo.length > 210) notFound();
  const [guide, account] = await Promise.all([
    ownedGuide(user.id, guia), prisma.user.findUnique({ where: { id: user.id }, select: { activeStudyGuideId: true } }),
  ]);
  if (!guide) notFound();
  const target = (await getCycleTargets(user.id, guide.id)).find(item => item.key === vinculo);
  if (!target) notFound();
  return <div className="space-y-4">
    <Link href={typeof edital === "string" ? `/editais?edital=${encodeURIComponent(edital)}` : "/editais"} className="sf-secondary">Voltar ao edital</Link>
    <article className="rounded-card border bg-surface p-5">
      <p className="text-sm text-textSecondary">{guide.name}</p>
      <h1 className="text-2xl font-semibold">Posição {target.position} · {target.topic}</h1>
      <p className="mt-2">{target.discipline} · {target.rounds.length ? `Voltas ${target.rounds.join(", ")}` : "Assunto disponível na rotação por peso"}</p>
      <p className="mt-2 text-sm text-textSecondary">{target.sessions} sessões registradas para esse assunto no guia</p>
      {account?.activeStudyGuideId === guide.id && <div className="mt-4 flex flex-wrap gap-2">
        <Link className="sf-secondary" href={`/ciclo#cycle-position-${target.position}`}>Abrir posição no ciclo ativo</Link>
        <Link className="sf-secondary" href={`/registros?assunto=${target.subjectId}`}>Ver histórico do assunto</Link>
      </div>}
    </article>
  </div>;
}
