import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { encode } from "next-auth/jwt";
import { syllabusPdf } from "../tests/vertical-syllabus-fixture";

const url = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
test.skip(process.env.VERTICAL_SYLLABUS_E2E !== "true" || url?.hostname !== "127.0.0.1" || url?.pathname !== "/studyflow_program_test",
  "Usa exclusivamente uma base PostgreSQL local de testes.");

test("importa, compara, edita e reabre dois editais sem gravar no ciclo", async ({ page, context }) => {
  test.setTimeout(120_000);
  const db = new PrismaClient();
  const user = await db.user.create({ data: { name: "Pessoa de teste", email: `${randomUUID()}@example.test`, passwordHash: "test-only" } });
  try {
    const guide = await db.studyGuide.create({ data: { userId: user.id, name: "Ciclo de Português" } });
    await db.user.update({ where: { id: user.id }, data: { activeStudyGuideId: guide.id } });
    const scope = { userId: user.id, studyGuideId: guide.id };
    const discipline = await db.discipline.create({ data: { ...scope, name: "Português" } });
    const subject = await db.subject.create({ data: { ...scope, disciplineId: discipline.id, name: "Crase" } });
    await db.cycleEntry.createMany({ data: [1, 2].map(orderIndex => ({ ...scope, disciplineId: discipline.id, subjectId: subject.id, orderIndex })) });
    const originalEntries = await db.cycleEntry.findMany({ where: scope, orderBy: { orderIndex: "asc" } });
    const originalState = await db.studyGuideCycleState.create({ data: { ...scope, currentOrderIndex: 2, roundNumber: 3 } });
    const session = await db.studySession.create({ data: { ...scope, subjectId: subject.id, cycleEntryId: originalEntries[0].id,
      scope: "CYCLE", cyclePosition: 1, cycleRound: 2, date: new Date("2026-11-01"), questions: 20, correct: 15, wrong: 5, percentage: 75,
    } });
    const token = await encode({ secret: process.env.NEXTAUTH_SECRET!, token: { id: user.id, sub: user.id, email: user.email } });
    await context.addCookies([{ name: "next-auth.session-token", value: token, url: "http://127.0.0.1:3100" }]);

    await page.goto("/editais");
    await page.getByLabel("Concurso", { exact: true }).fill("Concurso de teste");
    await page.getByLabel("Versão ou retificação").fill("Retificação 2");
    await page.getByRole("radio", { name: "Texto colado" }).check();
    const source = "LÍNGUA PORTUGUESA:\n1. Crase\n2. Crase e pontuação\n3. Morfologia";
    await page.getByLabel("Conteúdo programático").fill(source);
    await page.getByRole("button", { name: "Importar e verticalizar" }).click();
    await expect(page).toHaveURL(/\?edital=/, { timeout: 30_000 });
    const firstUrl = page.url();
    const firstId = new URL(firstUrl).searchParams.get("edital")!;
    await expect(page.getByRole("heading", { name: "Cobertura e progresso" })).toBeVisible();
    await expect(page.getByText("Aproveitamento · 20 questões")).toBeVisible();
    await expect(page.getByText("75%", { exact: true })).toBeVisible();
    await expect(page.getByRole("row").filter({ hasText: "Crase e pontuação" })).toContainText("Parcial");
    await expect(page.getByRole("row").filter({ hasText: "Morfologia" })).toContainText("Ausente");

    await page.getByRole("button", { name: /▸ Crase Extração/ }).click();
    await expect(page.getByRole("link", { name: /Posição 1.*Crase/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Posição 2.*Crase/ })).toBeVisible();
    await page.getByRole("button", { name: "Remover vínculo" }).first().click();
    await page.getByLabel("Observações").fill("Revisar regras de crase.");
    await page.getByRole("button", { name: "Salvar edital" }).click();
    await expect(page.getByRole("button", { name: "Salvar edital" })).toBeDisabled();
    await expect(page.getByText("Edital salvo", { exact: true })).toBeVisible();
    await page.reload();
    await page.getByRole("button", { name: /▸ Crase Extração/ }).click();
    await expect(page.getByRole("link", { name: /Posição 1.*Crase/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Posição 2.*Crase/ })).toBeVisible();
    await expect(page.getByLabel("Observações")).toHaveValue("Revisar regras de crase.");
    expect((await (await page.request.get(`/api/editais?arquivo=${firstId}`)).text()).replace(/\r\n/g, "\n")).toBe(source);

    await page.getByRole("button", { name: "O que falta estudar?" }).click();
    await page.getByRole("button", { name: /Morfologia/ }).click();
    await page.getByLabel("Proposta de estudo").selectOption("SESSION");
    await page.getByLabel("Detalhes da proposta").fill("Revisar classes de palavras.");
    await page.getByRole("button", { name: "Salvar edital" }).click();
    await expect(page.getByText("Edital salvo", { exact: true })).toBeVisible();

    await page.getByRole("link", { name: "Importar outro edital" }).click();
    await page.getByLabel("Concurso", { exact: true }).fill("Segundo concurso");
    await page.getByLabel(/Arquivo original/).setInputFiles({ name: "inválido.pdf", mimeType: "application/pdf", buffer: Buffer.from("texto sem PDF") });
    await page.getByRole("button", { name: "Importar e verticalizar" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Formato inválido" })).toBeVisible();
    const pdf = syllabusPdf([["CONTEÚDO PROGRAMÁTICO", "PORTUGUÊS: Crase"], []]);
    await page.getByLabel(/Arquivo original/).setInputFiles({ name: "segundo.pdf", mimeType: "application/pdf", buffer: pdf });
    await page.getByRole("button", { name: "Importar e verticalizar" }).click();
    await expect(page.getByText(/Páginas sem texto legível.*2/)).toBeVisible({ timeout: 30_000 });
    const secondId = new URL(page.url()).searchParams.get("edital")!;
    expect(secondId).not.toEqual(firstId);
    expect(await (await page.request.get(`/api/editais?arquivo=${secondId}`)).body()).toEqual(pdf);
    await page.getByLabel("Edital selecionado").selectOption(firstId);
    await expect(page).toHaveURL(firstUrl);
    await expect(page.getByRole("row").filter({ hasText: "Morfologia" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);

    const saved = await db.verticalSyllabus.findMany({ where: { userId: user.id }, include: { items: true } });
    expect(saved.map(item => item.studyGuideId)).toEqual([guide.id, guide.id]);
    expect(saved.find(item => item.id === firstId)?.items.find(item => item.topic === "Morfologia")?.proposal).toBe("Revisar classes de palavras.");
    expect(await db.cycleEntry.findMany({ where: scope, orderBy: { orderIndex: "asc" } })).toEqual(originalEntries);
    expect(await db.studyGuideCycleState.findUnique({ where: { studyGuideId: guide.id } })).toEqual(originalState);
    expect(await db.studySession.findMany({ where: scope })).toEqual([session]);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).activeStudyGuideId).toBe(guide.id);
  } finally {
    await db.user.delete({ where: { id: user.id } });
    await db.$disconnect();
  }
});
