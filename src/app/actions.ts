"use server";

import { ActiveStudySessionStatus, Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions, requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { recalculateSubjectProgress } from "@/lib/subject-progress";
import {
  requireActiveStudyGuide,
  setActiveStudyGuide,
  STUDY_GUIDE_COLORS,
  STUDY_GUIDE_ICONS,
} from "@/lib/study-guide";
import { ensureStudyGuideSettings, upsertStudyGuideSettings } from "@/lib/study-guide-settings";
import { buildStudyGuideCycle, createStudyDiscipline, setStudyDisciplineActive } from "@/lib/discipline-setup";
import { getCycleProgram, setProgramPosition } from "@/lib/programmed-cycle-service";
import { formatTecReference } from "@/lib/tec-reference";

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
});

export async function registerUser(formData: FormData) {
  const parsed = registerSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? "").toLowerCase(),
    password: String(formData.get("password") ?? ""),
  });

  if (!parsed.success) {
    return { ok: false, message: "Dados inválidos." };
  }

  const exists = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (exists) {
    return { ok: false, message: "E-mail já cadastrado." };
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  await prisma.user.create({
    data: {
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
      settings: {
        create: {},
      },
    },
  });

  return { ok: true, message: "Conta criada com sucesso." };
}

export async function requestPasswordReset() {
  return { ok: false, message: "A recuperação de senha está temporariamente indisponível." };
}

export async function resetPassword() {
  return { ok: false, message: "A recuperação de senha está temporariamente indisponível." };
}

export async function signOutAction() {
  redirect("/api/auth/signout");
}

export async function createDiscipline(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const name = String(formData.get("name") ?? "").trim();
  const sortOrderRaw = String(formData.get("sortOrder") ?? "").trim();
  const sortOrder = sortOrderRaw ? Number(sortOrderRaw) : null;
  if (!name) return;

  await createStudyDiscipline(user.id, guide.id, { name, sortOrder: Number.isFinite(sortOrder) ? sortOrder : null });

  revalidatePath("/base");
  revalidatePath("/guias");
  revalidatePath("/dashboard");
  revalidatePath("/ciclo");
  revalidatePath("/registro");
}

export async function updateDiscipline(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const disciplineId = String(formData.get("disciplineId") ?? "");
  if (await prisma.cycleProgramItem.count({ where: { disciplineId: disciplineId, program: { userId: user.id, studyGuideId: guide.id } } })) redirect("/ciclo/configuracao");
  const name = String(formData.get("name") ?? "").trim();
  const sortOrderRaw = String(formData.get("sortOrder") ?? "").trim();
  const sortOrder = sortOrderRaw ? Number(sortOrderRaw) : null;

  if (!disciplineId || !name) return;

  await prisma.discipline.updateMany({
    where: { id: disciplineId, userId: user.id, studyGuideId: guide.id },
    data: {
      name,
      sortOrder: Number.isFinite(sortOrder) ? sortOrder : null,
    },
  });

  revalidatePath("/base");
  revalidatePath("/guias");
}

async function applySubjectCycleOrder(userId: string, studyGuideId: string, subjectId: string, requestedOrder: number | null) {
  if (requestedOrder && await prisma.cycleProgram.count({ where: { userId, studyGuideId } })) throw new Error("As 16 posições programadas são fixas. Use a matriz do ciclo.");
  if (!Number.isFinite(requestedOrder) || requestedOrder === null || requestedOrder <= 0) return;

  const entry = await prisma.cycleEntry.findFirst({
    where: { userId, studyGuideId, subjectId },
    orderBy: { orderIndex: "asc" },
  });

  const lastEntry = await prisma.cycleEntry.findFirst({
    where: { userId, studyGuideId },
    orderBy: { orderIndex: "desc" },
    select: { orderIndex: true },
  });

  const currentMax = Math.max(1, lastEntry?.orderIndex ?? 1);
  const targetOrder = Math.min(Math.max(1, requestedOrder), entry ? currentMax : currentMax + 1);
  const safetyOffset = currentMax + 1000;

  if (entry) {
    if (targetOrder === entry.orderIndex) return;

    await prisma.$transaction(async (tx) => {
      await tx.cycleEntry.update({
        where: { id: entry.id },
        data: { orderIndex: -1 },
      });

      if (targetOrder < entry.orderIndex) {
        await tx.cycleEntry.updateMany({
          where: {
            userId,
            studyGuideId,
            orderIndex: { gte: targetOrder, lt: entry.orderIndex },
          },
          data: { orderIndex: { increment: safetyOffset } },
        });

        await tx.cycleEntry.updateMany({
          where: {
            userId,
            studyGuideId,
            orderIndex: { gte: targetOrder + safetyOffset, lt: entry.orderIndex + safetyOffset },
          },
          data: { orderIndex: { decrement: safetyOffset - 1 } },
        });
      } else {
        await tx.cycleEntry.updateMany({
          where: {
            userId,
            studyGuideId,
            orderIndex: { gt: entry.orderIndex, lte: targetOrder },
          },
          data: { orderIndex: { increment: safetyOffset } },
        });

        await tx.cycleEntry.updateMany({
          where: {
            userId,
            studyGuideId,
            orderIndex: { gt: entry.orderIndex + safetyOffset, lte: targetOrder + safetyOffset },
          },
          data: { orderIndex: { decrement: safetyOffset + 1 } },
        });
      }

      await tx.cycleEntry.update({
        where: { id: entry.id },
        data: { orderIndex: targetOrder },
      });
    });
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.cycleEntry.updateMany({
      where: {
        userId,
        studyGuideId,
        orderIndex: { gte: targetOrder },
      },
      data: { orderIndex: { increment: safetyOffset } },
    });

    await tx.cycleEntry.create({
      data: {
        userId,
        studyGuideId,
        subjectId,
        orderIndex: targetOrder,
        active: true,
      },
    });

    await tx.cycleEntry.updateMany({
      where: {
        userId,
        studyGuideId,
        orderIndex: { gte: targetOrder + safetyOffset },
      },
      data: { orderIndex: { decrement: safetyOffset - 1 } },
    });
  });
}

export async function createSubject(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const redirectTo = String(formData.get("redirectTo") ?? "").trim();
  const disciplineId = String(formData.get("disciplineId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const weight = Number(formData.get("weight") ?? 1);
  const orderIndexRaw = String(formData.get("orderIndex") ?? "").trim();
  const orderIndex = orderIndexRaw ? Number(orderIndexRaw) : null;
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const groupName = formData.has("groupName") ? String(formData.get("groupName") ?? "").trim().slice(0, 300) || null : undefined;
  const tecReference = formData.has("tecStatus")
    ? formatTecReference(String(formData.get("tecReference") ?? ""), String(formData.get("tecUrl") ?? ""), String(formData.get("tecStatus") ?? "SUGGESTED"))
    : String(formData.get("tecReference") ?? "").trim() || null;
  if (!name || !disciplineId) return;

  const discipline = await prisma.discipline.findFirst({
    where: { id: disciplineId, userId: user.id, studyGuideId: guide.id },
    select: { id: true },
  });
  if (!discipline) return;

  const existing = await prisma.subject.findFirst({
    where: { userId: user.id, studyGuideId: guide.id, disciplineId, name },
    select: { id: true },
  });

  let subject;

  if (existing) {
    subject = await prisma.subject.update({
      where: { id: existing.id },
      data: {
        weight: Number.isFinite(weight) ? weight : 1,
        notes,
        tecReference,
        groupName,
        active: true,
      },
    });
  } else {
    try {
      subject = await prisma.subject.create({
        data: {
          userId: user.id,
          studyGuideId: guide.id,
          disciplineId,
          name,
          weight,
          notes,
          tecReference,
          groupName,

          active: true,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const duplicated = await prisma.subject.findFirst({
          where: { userId: user.id, studyGuideId: guide.id, disciplineId, name },
          select: { id: true },
        });

        if (!duplicated) {
          throw error;
        }

        subject = await prisma.subject.update({
          where: { id: duplicated.id },
          data: {
            weight: Number.isFinite(weight) ? weight : 1,
            notes,
            tecReference,
            groupName,
            active: true,
          },
        });
      } else {
        throw error;
      }
    }
  }

  await applySubjectCycleOrder(user.id, guide.id, subject.id, orderIndex);

  revalidatePath("/base");
  revalidatePath("/ciclo");
  revalidatePath("/registro");
  revalidatePath("/dashboard");
  revalidatePath("/guias");

  if (redirectTo) {
    redirect(redirectTo);
  }
}

async function normalizeCycleEntryOrder(tx: Prisma.TransactionClient, userId: string, studyGuideId: string) {
  const entries = await tx.cycleEntry.findMany({
    where: { userId, studyGuideId },
    orderBy: { orderIndex: "asc" },
    select: { id: true, orderIndex: true },
  });

  await Promise.all(
    entries.map((entry, index) => {
      const nextOrder = index + 1;
      if (entry.orderIndex === nextOrder) return Promise.resolve();
      return tx.cycleEntry.update({
        where: { id: entry.id },
        data: { orderIndex: nextOrder },
      });
    }),
  );
}

export async function updateSubjectOrganization(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const parsed = z.object({ subjectId: z.string().min(1), groupName: z.string().trim().max(300), notes: z.string().trim().max(10000) }).safeParse({ subjectId: formData.get("subjectId"), groupName: formData.get("groupName") ?? "", notes: formData.get("notes") ?? "" });
  if (!parsed.success) return;
  await prisma.subject.updateMany({ where: { id: parsed.data.subjectId, userId: user.id, studyGuideId: guide.id }, data: { groupName: parsed.data.groupName || null, notes: parsed.data.notes || null } });
  revalidatePath("/base");
  revalidatePath("/registro");
  redirect("/base?tab=assuntos&saved=subject-updated");
}

export async function updateSubject(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const redirectTo = String(formData.get("redirectTo") ?? "").trim();
  const subjectId = String(formData.get("subjectId") ?? "");
  if (await prisma.cycleProgramItem.count({ where: { subjectId: subjectId, program: { userId: user.id, studyGuideId: guide.id } } })) redirect("/ciclo/configuracao");
  const disciplineId = String(formData.get("disciplineId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const weight = Number(formData.get("weight") ?? 1);
  const orderIndexRaw = String(formData.get("orderIndex") ?? "").trim();
  const orderIndex = orderIndexRaw ? Number(orderIndexRaw) : null;
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const groupName = formData.has("groupName") ? String(formData.get("groupName") ?? "").trim().slice(0, 300) || null : undefined;
  const tecReference = formData.has("tecStatus")
    ? formatTecReference(String(formData.get("tecReference") ?? ""), String(formData.get("tecUrl") ?? ""), String(formData.get("tecStatus") ?? "SUGGESTED"))
    : String(formData.get("tecReference") ?? "").trim() || null;

  if (!subjectId || !disciplineId || !name) return;

  const discipline = await prisma.discipline.findFirst({
    where: { id: disciplineId, userId: user.id, studyGuideId: guide.id },
    select: { id: true },
  });
  if (!discipline) return;

  const sourceSubject = await prisma.subject.findFirst({
    where: { id: subjectId, userId: user.id, studyGuideId: guide.id },
    select: { id: true },
  });
  if (!sourceSubject) return;

  let targetSubjectId = subjectId;
  const conflicting = await prisma.subject.findFirst({
    where: {
      userId: user.id,
      studyGuideId: guide.id,
      disciplineId,
      name,
      id: { not: subjectId },
    },
    select: { id: true },
  });

  if (conflicting) {
    targetSubjectId = conflicting.id;

    await prisma.subject.update({
      where: { id: conflicting.id },
      data: {
        weight: Number.isFinite(weight) ? weight : 1,
        notes,
        tecReference,
        groupName,
        active: true,
      },
    });
  } else {
    try {
      await prisma.subject.update({
        where: { id: sourceSubject.id, userId: user.id, studyGuideId: guide.id },
        data: {
          disciplineId,
          name,
          weight: Number.isFinite(weight) ? weight : 1,
          notes,
          tecReference,
          groupName,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const duplicated = await prisma.subject.findFirst({
          where: {
            userId: user.id,
            studyGuideId: guide.id,
            disciplineId,
            name,
            id: { not: subjectId },
          },
          select: { id: true },
        });

        if (!duplicated) {
          throw error;
        }

        targetSubjectId = duplicated.id;

        await prisma.subject.update({
          where: { id: duplicated.id },
          data: {
            weight: Number.isFinite(weight) ? weight : 1,
            notes,
            tecReference,
            groupName,
            active: true,
          },
        });
      } else {
        throw error;
      }
    }
  }

  await applySubjectCycleOrder(user.id, guide.id, targetSubjectId, orderIndex);

  revalidatePath("/base");
  revalidatePath("/ciclo");
  revalidatePath("/registro");

  if (redirectTo) {
    redirect(redirectTo);
  }
}

// A confirmação se refere ao guia exibido naquela aba. Serialize as exclusões
// por conta e impeça novas referências ao guia entre a checagem e a remoção.
async function withRemovalGuard(
  userId: string,
  guideId: string,
  remove: (tx: Prisma.TransactionClient) => Promise<void>,
  expectedActiveId: string = guideId,
) {
  const blocked = await prisma.$transaction(async (tx) => {
    const [owner] = await tx.$queryRaw<{ activeStudyGuideId: string | null }[]>`
      SELECT "activeStudyGuideId" FROM "User" WHERE "id" = ${userId} FOR UPDATE
    `;
    if (!expectedActiveId || owner?.activeStudyGuideId !== expectedActiveId) return "guia";
    const [target] = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "StudyGuide" WHERE "id" = ${guideId} AND "userId" = ${userId} FOR UPDATE
    `;
    if (!target) return "guia";
    const session = await tx.activeStudySession.findFirst({
      where: {
        userId, studyGuideId: guideId,
        status: { in: [ActiveStudySessionStatus.ACTIVE, ActiveStudySessionStatus.PAUSED, ActiveStudySessionStatus.FINISHING] },
      },
      select: { id: true },
    });
    if (session) return "sessao";
    await remove(tx);
    return null;
  });
  if (blocked) redirect("/guias?bloqueio=" + blocked);
}

export async function deleteSubjectAction(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const subjectId = String(formData.get("subjectId") ?? "");
  if (await prisma.cycleProgramItem.count({ where: { subjectId: subjectId, program: { userId: user.id, studyGuideId: guide.id } } })) redirect("/ciclo/configuracao");
  if (!subjectId) return;

  const subject = await prisma.subject.findFirst({
    where: { id: subjectId, userId: user.id, studyGuideId: guide.id },
    select: { id: true },
  });
  if (!subject) return;

  await withRemovalGuard(user.id, guide.id, async (tx) => {
    await tx.subject.delete({
      where: { id: subject.id },
    });
    await normalizeCycleEntryOrder(tx, user.id, guide.id);
  });

  revalidatePath("/base");
  revalidatePath("/ciclo");
  revalidatePath("/registro");
  revalidatePath("/guias");
}

export async function deleteAllSubjectsAction(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  if (formData.get("studyGuideId") !== guide.id) redirect("/guias?bloqueio=guia");
  if (await getCycleProgram(user.id, guide.id)) redirect("/ciclo/configuracao");

  await withRemovalGuard(user.id, guide.id, async (tx) => {
    await tx.subject.deleteMany({
      where: { userId: user.id, studyGuideId: guide.id },
    });
    await normalizeCycleEntryOrder(tx, user.id, guide.id);
  });

  revalidatePath("/base");
  revalidatePath("/ciclo");
  revalidatePath("/registro");
  revalidatePath("/guias");
}

export async function addCycleEntry(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  if (await getCycleProgram(user.id, guide.id)) redirect("/ciclo/configuracao");
  const subjectId = String(formData.get("subjectId") ?? "");
  if (!subjectId) return;

  const subject = await prisma.subject.findFirst({
    where: { id: subjectId, userId: user.id, studyGuideId: guide.id },
    select: { id: true, disciplineId: true },
  });
  if (!subject) return;

  const last = await prisma.cycleEntry.findFirst({
    where: { userId: user.id, studyGuideId: guide.id },
    orderBy: { orderIndex: "desc" },
  });

  await prisma.cycleEntry.create({
    data: {
      userId: user.id,
      studyGuideId: guide.id,
      subjectId,
      disciplineId: subject.disciplineId,
      orderIndex: (last?.orderIndex ?? 0) + 1,
      active: true,
    },
  });

  revalidatePath("/ciclo");
  revalidatePath("/registro");
}

export async function duplicateCycleEntry(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  if (await getCycleProgram(user.id, guide.id)) redirect("/ciclo/configuracao");
  const entryId = String(formData.get("entryId") ?? "");
  if (!entryId) return;

  const entry = await prisma.cycleEntry.findFirst({
    where: { id: entryId, userId: user.id, studyGuideId: guide.id },
    include: { subject: { select: { disciplineId: true } } },
  });
  if (!entry) return;

  await prisma.$transaction(async (tx) => {
    await tx.cycleEntry.updateMany({
      where: { userId: user.id, studyGuideId: guide.id, orderIndex: { gt: entry.orderIndex } },
      data: { orderIndex: { increment: 1 } },
    });

    await tx.cycleEntry.create({
      data: {
        userId: user.id,
        studyGuideId: guide.id,
        subjectId: entry.subjectId,
        disciplineId: entry.disciplineId ?? entry.subject?.disciplineId,
        orderIndex: entry.orderIndex + 1,
        active: entry.active,
      },
    });
  });

  revalidatePath("/ciclo");
  revalidatePath("/registro");
}

export async function moveCycleEntry(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  if (await getCycleProgram(user.id, guide.id)) redirect("/ciclo/configuracao");
  const entryId = String(formData.get("entryId") ?? "");
  const direction = String(formData.get("direction") ?? "");

  const entry = await prisma.cycleEntry.findFirst({ where: { id: entryId, userId: user.id, studyGuideId: guide.id } });
  if (!entry) return;

  const swapOrder = direction === "up" ? entry.orderIndex - 1 : entry.orderIndex + 1;
  if (swapOrder < 1) return;

  const swap = await prisma.cycleEntry.findFirst({
    where: { userId: user.id, studyGuideId: guide.id, orderIndex: swapOrder },
  });

  if (!swap) return;

  const tempOrderIndex = -entry.orderIndex;

  await prisma.$transaction(async (tx) => {
    // Avoid unique collision on (userId, orderIndex) while swapping.
    await tx.cycleEntry.update({
      where: { id: entry.id },
      data: { orderIndex: tempOrderIndex },
    });

    await tx.cycleEntry.update({
      where: { id: swap.id },
      data: { orderIndex: entry.orderIndex },
    });

    await tx.cycleEntry.update({
      where: { id: entry.id },
      data: { orderIndex: swap.orderIndex },
    });
  });

  revalidatePath("/ciclo");
  revalidatePath("/registro");
}

export async function toggleCycleEntry(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  if (await getCycleProgram(user.id, guide.id)) redirect("/ciclo/configuracao");
  const entryId = String(formData.get("entryId") ?? "");

  const entry = await prisma.cycleEntry.findFirst({ where: { id: entryId, userId: user.id, studyGuideId: guide.id } });
  if (!entry) return;

  await prisma.cycleEntry.update({
    where: { id: entry.id },
    data: { active: !entry.active },
  });

  revalidatePath("/ciclo");
  revalidatePath("/registro");
}

export async function deleteCycleEntry(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  if (await getCycleProgram(user.id, guide.id)) redirect("/ciclo/configuracao");
  const entryId = String(formData.get("entryId") ?? "");

  const entry = await prisma.cycleEntry.findFirst({ where: { id: entryId, userId: user.id, studyGuideId: guide.id } });
  if (!entry) return;

  await withRemovalGuard(user.id, guide.id, async (tx) => {
    if (entry.subjectId) {
      await tx.studySession.updateMany({
        where: { cycleEntryId: entry.id, userId: user.id, studyGuideId: guide.id, subjectId: null },
        data: { subjectId: entry.subjectId },
      });
    }
    await tx.studySession.updateMany({
      where: { cycleEntryId: entry.id, userId: user.id, studyGuideId: guide.id },
      data: { cycleEntryId: null },
    });
    await tx.cycleEntry.delete({ where: { id: entry.id } });
    await tx.cycleEntry.updateMany({
      where: { userId: user.id, studyGuideId: guide.id, orderIndex: { gt: entry.orderIndex } },
      data: { orderIndex: { decrement: 1 } },
    });
    if (entry.subjectId) await recalculateSubjectProgress(tx, user.id, guide.id, [entry.subjectId]);
  });

  revalidatePath("/ciclo");
  revalidatePath("/registro");
}

export async function setCyclePosition(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const entryId = String(formData.get("entryId") ?? "");
  if (await getCycleProgram(user.id, guide.id)) {
    const result = await setProgramPosition(user.id, guide.id, entryId);
    if (result === "session-active") redirect("/ciclo?ajuste=sessao-ativa");
    if (result !== "ok") redirect("/ciclo?ajuste=invalido");
    revalidatePath("/ciclo"); revalidatePath("/registro"); revalidatePath("/dashboard");
    redirect("/ciclo");
  }

  const openSession = await prisma.activeStudySession.findFirst({
    where: {
      userId: user.id,
      studyGuideId: guide.id,
      status: {
        in: [
          ActiveStudySessionStatus.ACTIVE,
          ActiveStudySessionStatus.PAUSED,
          ActiveStudySessionStatus.FINISHING,
        ],
      },
    },
    select: { id: true },
  });

  if (openSession) {
    redirect("/ciclo?ajuste=sessao-ativa");
  }

  const entry = await prisma.cycleEntry.findFirst({
    where: { id: entryId, userId: user.id, studyGuideId: guide.id, active: true },
    include: { subject: { select: { disciplineId: true } } },
  });

  const disciplineId = entry?.disciplineId ?? entry?.subject?.disciplineId;
  if (!entry || !disciplineId) {
    redirect("/ciclo?ajuste=invalido");
  }

  await prisma.$transaction(async (tx) => {
    if (!entry.disciplineId) {
      await tx.cycleEntry.update({
        where: { id: entry.id },
        data: { disciplineId },
      });
    }

    await tx.studyGuideCycleState.upsert({
      where: { studyGuideId: guide.id },
      create: {
        userId: user.id,
        studyGuideId: guide.id,
        currentOrderIndex: entry.orderIndex,
      },
      update: {
        currentOrderIndex: entry.orderIndex,
        version: { increment: 1 },
      },
    });
  });

  revalidatePath("/ciclo");
  revalidatePath("/registro");
  revalidatePath("/dashboard");
  redirect("/ciclo?ajuste=ok");
}

export async function deleteAllCycleEntries(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  if (formData.get("studyGuideId") !== guide.id) redirect("/guias?bloqueio=guia");
  if (await getCycleProgram(user.id, guide.id)) redirect("/ciclo/configuracao");

  await withRemovalGuard(user.id, guide.id, async (tx) => {
    const entries = await tx.cycleEntry.findMany({
      where: { userId: user.id, studyGuideId: guide.id, subjectId: { not: null } },
      select: { id: true, subjectId: true },
    });
    for (const entry of entries) {
      await tx.studySession.updateMany({
        where: { cycleEntryId: entry.id, userId: user.id, studyGuideId: guide.id, subjectId: null },
        data: { subjectId: entry.subjectId },
      });
    }
    await tx.studySession.updateMany({
      where: { userId: user.id, studyGuideId: guide.id, cycleEntryId: { not: null } },
      data: { cycleEntryId: null },
    });
    await tx.cycleEntry.deleteMany({
      where: { userId: user.id, studyGuideId: guide.id },
    });
    await recalculateSubjectProgress(tx, user.id, guide.id, entries.map((entry) => entry.subjectId ?? ""));
  });

  revalidatePath("/ciclo");
  revalidatePath("/registro");
}

export async function updateSettings(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);

  await ensureStudyGuideSettings(user.id, guide.id);

  const examDateValue = String(formData.get("examDate") ?? "");
  const examDate = examDateValue ? new Date(`${examDateValue}T12:00:00.000Z`) : null;
  await upsertStudyGuideSettings(user.id, guide.id, {
    targetPercentage: Number(formData.get("targetPercentage") ?? 80),
    dailyQuestionsGoal: Number(formData.get("dailyQuestionsGoal") ?? 30),
    weeklyQuestionsGoal: Number(formData.get("weeklyQuestionsGoal") ?? 200),
    weightPriorityBias: Number(formData.get("weightPriorityBias") ?? 1.25),
    examDate: examDate && !Number.isNaN(examDate.getTime()) ? examDate : null,
    sessionMinutes: Math.max(1, Number(formData.get("sessionMinutes") ?? 60)),
    questionsPerSession: Math.max(1, Number(formData.get("questionsPerSession") ?? 20)),
  });

  await prisma.userSettings.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      targetPercentage: Number(formData.get("targetPercentage") ?? 80),
      dailyQuestionsGoal: Number(formData.get("dailyQuestionsGoal") ?? 30),
      weeklyQuestionsGoal: Number(formData.get("weeklyQuestionsGoal") ?? 200),
      weightPriorityBias: Number(formData.get("weightPriorityBias") ?? 1.25),
      theme: String(formData.get("theme") ?? "system"),
    },
    update: {
      targetPercentage: Number(formData.get("targetPercentage") ?? 80),
      dailyQuestionsGoal: Number(formData.get("dailyQuestionsGoal") ?? 30),
      weeklyQuestionsGoal: Number(formData.get("weeklyQuestionsGoal") ?? 200),
      weightPriorityBias: Number(formData.get("weightPriorityBias") ?? 1.25),
      theme: String(formData.get("theme") ?? "system"),
    },
  });

  revalidatePath("/configuracoes");
  revalidatePath("/dashboard");
  revalidatePath("/planejamento");
}

export async function ensureAuthenticated() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect("/auth/login");
  }
}

export async function createStudyGuideAction(formData: FormData) {
  const user = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim() || null;
  const icon = String(formData.get("icon") ?? "book-open");
  const color = String(formData.get("color") ?? "#6366f1");

  if (!name) return;

  const guide = await prisma.studyGuide.create({
    data: {
      userId: user.id,
      name,
      icon: STUDY_GUIDE_ICONS.includes(icon as (typeof STUDY_GUIDE_ICONS)[number]) ? icon : "book-open",
      color: STUDY_GUIDE_COLORS.includes(color as (typeof STUDY_GUIDE_COLORS)[number]) ? color : "#6366f1",
      description,
    },
  });

  await ensureStudyGuideSettings(user.id, guide.id);

  await prisma.user.update({
    where: { id: user.id },
    data: { activeStudyGuideId: guide.id },
  });

  revalidatePath("/", "layout");
  redirect("/guias");
}

export async function selectStudyGuideAction(formData: FormData) {
  const user = await requireUser();
  const studyGuideId = String(formData.get("studyGuideId") ?? "");
  if (!studyGuideId) return;

  const ok = await setActiveStudyGuide(user.id, studyGuideId);
  if (!ok) return;

  revalidatePath("/", "layout");
  redirect("/guias");
}

export async function updateStudyGuideAction(formData: FormData) {
  const user = await requireUser();
  const activeGuide = await requireActiveStudyGuide(user.id);
  const studyGuideId = String(formData.get("studyGuideId") ?? activeGuide.id);
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim() || null;
  const icon = String(formData.get("icon") ?? activeGuide.icon);
  const color = String(formData.get("color") ?? activeGuide.color);

  if (!name) return;

  const guide = await prisma.studyGuide.findFirst({
    where: { id: studyGuideId, userId: user.id },
  });

  if (!guide) return;

  await prisma.studyGuide.update({
    where: { id: guide.id },
    data: {
      name,
      description,
      icon: STUDY_GUIDE_ICONS.includes(icon as (typeof STUDY_GUIDE_ICONS)[number]) ? icon : activeGuide.icon,
      color: STUDY_GUIDE_COLORS.includes(color as (typeof STUDY_GUIDE_COLORS)[number]) ? color : activeGuide.color,
    },
  });

  revalidatePath("/guias");
  revalidatePath("/dashboard");
  revalidatePath("/base");
  revalidatePath("/ciclo");
  revalidatePath("/registro");
}

export async function resetStudyGuideAction(formData: FormData) {
  const user = await requireUser();
  const activeGuide = await requireActiveStudyGuide(user.id);
  const studyGuideId = String(formData.get("studyGuideId") ?? "");
  if (studyGuideId !== activeGuide.id) redirect("/guias?bloqueio=guia");
  if (await getCycleProgram(user.id, studyGuideId)) redirect("/ciclo/configuracao");

  const guide = await prisma.studyGuide.findFirst({
    where: { id: studyGuideId, userId: user.id },
    select: { id: true },
  });

  if (!guide) return;

  await withRemovalGuard(user.id, guide.id, async (tx) => {
    await tx.studySession.deleteMany({
      where: { userId: user.id, studyGuideId: guide.id },
    });
    await tx.cycleEntry.deleteMany({
      where: { userId: user.id, studyGuideId: guide.id },
    });
    await tx.subject.deleteMany({
      where: { userId: user.id, studyGuideId: guide.id },
    });
    await tx.discipline.deleteMany({
      where: { userId: user.id, studyGuideId: guide.id },
    });
  });

  revalidatePath("/guias");
  revalidatePath("/dashboard");
  revalidatePath("/base");
  revalidatePath("/ciclo");
  revalidatePath("/registro");
  redirect("/guias");
}

export async function deleteStudyGuideAction(formData: FormData) {
  const user = await requireUser();
  const guideId = String(formData.get("studyGuideId") ?? "");
  if (!guideId) return;

  const expectedActiveId = String(formData.get("expectedActiveId") ?? "");
  await withRemovalGuard(user.id, guideId, async (tx) => {
    const fallback = await tx.studyGuide.findFirst({
      where: { userId: user.id, id: { not: guideId } },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (!fallback) return;
    if (expectedActiveId === guideId) {
      await tx.user.update({
        where: { id: user.id },
        data: { activeStudyGuideId: fallback.id },
      });
    }
    await tx.studyGuide.delete({ where: { id: guideId } });
  }, expectedActiveId);

  revalidatePath("/guias");
  revalidatePath("/dashboard");
  revalidatePath("/base");
  revalidatePath("/ciclo");
  revalidatePath("/registro");
  redirect("/guias");
}

export async function createGuideDisciplineAction(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const name = String(formData.get("name") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim() || null;

  if (!name) return;

  await createStudyDiscipline(user.id, guide.id, { name, sortOrder: null, category });

  revalidatePath("/guias");
  revalidatePath("/base");
  revalidatePath("/dashboard");
  revalidatePath("/ciclo");
  revalidatePath("/registro");
}

export async function buildStudyGuideCycleAction(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  if (formData.get("studyGuideId") !== guide.id) return;
  await buildStudyGuideCycle(user.id, guide.id);
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function updateGuideDisciplineAction(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const disciplineId = String(formData.get("disciplineId") ?? "");
  if (await prisma.cycleProgramItem.count({ where: { disciplineId: disciplineId, program: { userId: user.id, studyGuideId: guide.id } } })) redirect("/ciclo/configuracao");
  const name = String(formData.get("name") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim() || null;

  if (!disciplineId || !name) return;

  await prisma.discipline.updateMany({
    where: { id: disciplineId, userId: user.id, studyGuideId: guide.id },
    data: { name, category },
  });

  revalidatePath("/guias");
  revalidatePath("/base");
}

export async function setGuideDisciplineActiveAction(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const disciplineId = String(formData.get("disciplineId") ?? "");
  const active = formData.get("active");
  if (!disciplineId || (active !== "true" && active !== "false")) return;
  await setStudyDisciplineActive(user.id, guide.id, disciplineId, active === "true");

  revalidatePath("/guias");
  revalidatePath("/base");
  revalidatePath("/registro");
  revalidatePath("/ciclo");
  revalidatePath("/dashboard");
}

export async function deleteGuideDisciplineAction(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  if (await getCycleProgram(user.id, guide.id)) redirect("/ciclo/configuracao");
  const disciplineId = String(formData.get("disciplineId") ?? "");
  if (!disciplineId) return;

  const discipline = await prisma.discipline.findFirst({
    where: { id: disciplineId, userId: user.id, studyGuideId: guide.id },
    select: { id: true },
  });
  if (!discipline) return;

  await withRemovalGuard(user.id, guide.id, async (tx) => {
    await tx.discipline.delete({
      where: { id: discipline.id },
    });
    await normalizeCycleEntryOrder(tx, user.id, guide.id);
  });

  revalidatePath("/guias");
  revalidatePath("/base");
  revalidatePath("/registro");
  revalidatePath("/ciclo");
}

export async function deleteAllGuideDisciplinesAction(formData: FormData) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  if (formData.get("studyGuideId") !== guide.id) redirect("/guias?bloqueio=guia");
  if (await getCycleProgram(user.id, guide.id)) redirect("/ciclo/configuracao");

  await withRemovalGuard(user.id, guide.id, async (tx) => {
    await tx.discipline.deleteMany({
      where: { userId: user.id, studyGuideId: guide.id },
    });
    await normalizeCycleEntryOrder(tx, user.id, guide.id);
  });

  revalidatePath("/guias");
  revalidatePath("/base");
  revalidatePath("/registro");
  revalidatePath("/ciclo");
}

