import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { lockProgramGuide, finishProgramRound } from "@/lib/programmed-cycle-service";

const id = z.string().min(1).max(200);
const target = z.object({ studyGuideId: id, itemId: id, version: z.number().int().positive() });
export const adjustmentSchema = z.discriminatedUnion("action", [
  target.extend({ action: z.literal("manual") }).strict(),
  target.extend({ action: z.literal("link"), sessionId: id, updatedAt: z.string().datetime() }).strict(),
  target.extend({ action: z.literal("undo"), completionId: id }).strict(),
  target.extend({ action: z.literal("advance"), round: z.number().int().positive() }).strict(),
]);
export type Adjustment = z.infer<typeof adjustmentSchema>;

export function standaloneFilter(userId: string, studyGuideId: string) {
  return { userId, studyGuideId, scope: { in: ["SUBJECT", "GENERAL"] as ("SUBJECT" | "GENERAL")[] },
    cycleEntryId: null, programItemId: null, cyclePosition: null, cycleRound: null, programCompletion: null };
}

export class AdjustmentConflict extends Error {}
export async function adjustCycle(userId: string, guideId: string, input: Adjustment) {
  const stale = new AdjustmentConflict("A programação ou a sessão mudou. Atualize a página e revise a prévia.");
  if (input.studyGuideId !== guideId) throw stale;
  const scope = { userId, studyGuideId: guideId };
  return prisma.$transaction(async tx => {
    await lockProgramGuide(tx, userId, guideId);
    const item = await tx.cycleProgramItem.findFirst({
      where: { id: input.itemId, program: scope },
      include: { program: true, completion: true },
    });
    if (!item || item.program.version !== input.version || item.roundNumber > item.program.currentRound) throw stale;
    const { program, completion } = item;
    if (await tx.activeStudySession.count({ where: { ...scope, status: { in: ["ACTIVE", "PAUSED", "FINISHING"] } } }))
      throw new AdjustmentConflict("Encerre a sessão aberta antes de ajustar o ciclo.");

    if (input.action === "advance") {
      if (program.status !== "ACTIVE" || input.round !== program.currentRound || item.roundNumber !== input.round) throw stale;
      const count = await tx.cycleEntry.count({ where: scope });
      const done = await tx.cycleProgramItem.count({ where: { programId: program.id, roundNumber: input.round, completion: { isNot: null } } });
      if (!count || done !== count) throw new AdjustmentConflict("Ainda há posições pendentes nesta volta.");
      await finishProgramRound(tx, guideId, program, count);
      return;
    }
    if (input.action === "undo") {
      if (!completion || completion.id !== input.completionId || completion.kind === "CYCLE") throw stale;
      await tx.cycleProgramCompletion.delete({ where: { id: completion.id } });
    } else {
      if (completion) throw stale;
      if (input.action === "link") {
        const source = await tx.studySession.findFirst({ where: {
          ...standaloneFilter(userId, guideId), id: input.sessionId, updatedAt: new Date(input.updatedAt),
        }, select: { id: true } });
        if (!source) throw stale;
      }
      await tx.cycleProgramCompletion.create({ data: {
        itemId: item.id, kind: input.action === "manual" ? "MANUAL" : "LINKED",
        sourceSessionId: input.action === "link" ? input.sessionId : null,
      } });
    }
    // Invalidate other previews without moving the study cursor.
    await tx.cycleProgram.update({ where: { id: program.id }, data: { version: { increment: 1 } } });
  }, { isolationLevel: "Serializable" });
}
