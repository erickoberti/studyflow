import assert from "node:assert/strict";
import { monday, startOfLocalDay, sum, percent } from "../src/app/(app)/semana/metrics";
import { dayKeyInTimeZone } from "../src/lib/daily-goals";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

const root = process.cwd();
const source = (path: string) => readFileSync(resolve(root, path), "utf8");

test("métricas diárias preservam minutos e o registro usa o recorte de hoje", () => {
  assert.match(source("src/lib/analytics.ts"), /estimatedMinutes/);
  assert.match(source("src/app/(app)/registro/page.tsx"), /todayData\?\.estimatedMinutes/);
});

test("ciclo usa cursor persistido e recorte da semana corrente", () => {
  const page = source("src/app/(app)/ciclo/page.tsx");
  assert.match(page, /studyGuideCycleState\.findUnique/);
  assert.match(page, /currentOrderIndex/);
  assert.match(page, /date:\s*\{\s*gte:\s*weekStart/);
});

test("dashboard da fase 5 usa agregados sem carregar o domínio completo", () => {
  const service = source("src/lib/phase-five-service.ts");
  const dashboard = service.slice(service.indexOf("export async function getPhaseFiveDashboard"));
  assert.doesNotMatch(dashboard, /getPhaseFiveData\(/);
  assert.match(dashboard, /mockExam\.aggregate/);
});

test("estados globais e observabilidade sanitizada estão instalados", () => {
  for (const file of [
    "src/app/(app)/loading.tsx",
    "src/app/(app)/error.tsx",
    "src/app/global-error.tsx",
    "src/app/not-found.tsx",
    "src/app/api/client-errors/route.ts",
    "src/lib/logger.ts",
  ]) assert.ok(existsSync(resolve(root, file)), `${file} deve existir`);

  const endpoint = source("src/app/api/client-errors/route.ts");
  assert.match(endpoint, /getServerSession/);
  assert.match(endpoint, /status: 401/);
  assert.doesNotMatch(endpoint, /stack/);
});

test("migrations versionadas permanecem aditivas", () => {
  const migrationsRoot = resolve(root, "prisma/migrations");
  for (const directory of readdirSync(migrationsRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
    const sqlPath = resolve(migrationsRoot, directory.name, "migration.sql");
    if (!existsSync(sqlPath)) continue;
    const sql = readFileSync(sqlPath, "utf8");
    assert.doesNotMatch(sql, /\b(?:DROP\s+(?:TABLE|COLUMN)|TRUNCATE|DELETE\s+FROM)\b/i, `${directory.name} deve ser aditiva`);
  }
});

test("artefatos legados removidos não voltaram ao produto", () => {
  for (const file of ["prisma/init.sql", "public/icons/icon-192.svg", "public/icons/icon-512.svg"])
    assert.equal(existsSync(resolve(root, file)), false, `${file} deve permanecer removido`);
});

test("a semana usa a segunda-feira do guia, inclusive no domingo à noite de Brasília", () => {
  const date = new Date("2026-12-21T01:00:00Z");
  const zone = "America/Sao_Paulo";
  const first = monday(dayKeyInTimeZone(date, zone));
  assert.equal(first, "2026-12-14");
  assert.equal(startOfLocalDay(first, zone).toISOString(), "2026-12-14T03:00:00.000Z");
  assert.equal(monday(dayKeyInTimeZone(date, "UTC")), "2026-12-21");
  assert.equal(startOfLocalDay("2026-12-21", "Asia/Kolkata").toISOString(), "2026-12-20T18:30:00.000Z");
});

test("semana e desempenho preservam os totais das amostras de tamanhos diferentes", () => {
  const data = sum([{ questions: 20, correct: 16, estimatedMinutes: 15 }, { questions: 5, correct: 4, estimatedMinutes: 10 }]);
  assert.equal(percent(data.correct, data.questions), "80%");
  assert.equal(data.estimatedMinutes, 25);
  assert.equal(percent(1 + 18, 2 + 18), "95%");
  assert.equal(percent(0, 0), "—");
});

test("remoções em massa exigem o guia que a aba exibiu", () => {
  const actions = source("src/app/actions.ts");
  for (const [page, name] of [
    ["base", "deleteAllSubjectsAction"],
    ["base", "deleteAllGuideDisciplinesAction"],
    ["ciclo", "deleteAllCycleEntries"],
  ]) {
    const pageSource = source("src/app/(app)/" + page + "/page.tsx");
    assert.ok(pageSource.includes('<form action={' + name + '}><input type="hidden" name="studyGuideId" value={guide.id}'));
    const code = actions.split("export async function " + name + "(")[1].split("export async function")[0];
    assert.ok(code.includes('formData.get("studyGuideId") !== guide.id'));
    assert.ok(code.includes("await withRemovalGuard(user.id, guide.id"));
  }
});

test("remoção verifica dono e sessão aberta antes da mutação e preserva guia ativo ao remover outro", () => {
  const actions = source("src/app/actions.ts");
  const guard = actions.split("async function withRemovalGuard(")[1].split("export async function")[0];
  assert.ok(guard.includes("owner?.activeStudyGuideId !== expectedActiveId"));
  assert.ok(guard.includes("FOR UPDATE"));
  for (const status of ["ACTIVE", "PAUSED", "FINISHING"]) assert.ok(guard.includes("ActiveStudySessionStatus." + status));
  assert.ok(guard.indexOf('if (session) return "sessao"') > guard.indexOf("tx.activeStudySession.findFirst"));
  assert.ok(guard.indexOf("await remove(tx)") > guard.indexOf('if (session) return "sessao"'));
  const deletion = actions.split("export async function deleteStudyGuideAction(")[1].split("export async function")[0];
  assert.ok(deletion.includes("if (!fallback) return;"));
  assert.ok(deletion.includes("if (expectedActiveId === guideId)"));
  assert.equal(source("src/components/guide-manager.tsx").split('name="expectedActiveId"').length, 3);
});

test("comandos de estudo de uma aba antiga falham antes da gravação no guia novo", () => {
  const panel = source("src/components/study/active-study-panel.tsx");
  const post = source("src/app/api/active-study-session/route.ts").split("export async function POST")[1];
  assert.ok(panel.includes("...body, studyGuideId, operationId:"));
  assert.ok(post.includes("studyGuideId !== value.guideId"));
  const blocked = post.indexOf("status: 409", post.indexOf("studyGuideId !== value.guideId"));
  assert.ok(blocked > 0 && blocked < post.indexOf("await execute(") && blocked < post.indexOf("await claimOfflineOperation("));
});
