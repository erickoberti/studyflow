import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { ReviewStatus } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getActiveStudyGuideForUser } from "@/lib/study-guide";

const schema = z.object({ id: z.string(), action: z.enum(["complete", "postpone", "dismiss"]) });
export async function POST(request: Request) {
  const session = await getServerSession(authOptions); if (!session?.user?.id) return NextResponse.json({ message: "Não autenticado." }, { status: 401 });
  const guide = await getActiveStudyGuideForUser(session.user.id); if (!guide) return NextResponse.json({ message: "Selecione um guia ativo." }, { status: 409 });
  const parsed = schema.safeParse(await request.json()); if (!parsed.success) return NextResponse.json({ message: "Dados inválidos." }, { status: 400 });
  const review = await prisma.reviewSchedule.findFirst({ where: { id: parsed.data.id, userId: session.user.id, studyGuideId: guide.id, status: ReviewStatus.PENDING } });
  if (!review) return NextResponse.json({ message: "Revisão indisponível." }, { status: 404 });
  const now = new Date();
  const { count } = await prisma.reviewSchedule.updateMany({
    where: { id: review.id, userId: session.user.id, studyGuideId: guide.id, status: ReviewStatus.PENDING, dueAt: review.dueAt },
    data: parsed.data.action === "complete" ? { status: ReviewStatus.COMPLETED, completedAt: now }
      : parsed.data.action === "postpone" ? { dueAt: new Date(Math.max(now.getTime(), review.dueAt.getTime()) + 86_400_000) }
      : { status: ReviewStatus.DISMISSED, dismissedAt: now },
  });
  if (!count) return NextResponse.json({ message: "A revisão mudou. Atualize a página." }, { status: 409 });
  return NextResponse.json({ ok: true });
}
