import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { BACKUP_FORMAT, BACKUP_MODELS, BACKUP_VERSION, backupSelect, restoreRows, validateBackup } from "../src/lib/backup";
import { emptyItem } from "../src/lib/vertical-syllabus";

function emptyBackup() {
  return {
    format: BACKUP_FORMAT, version: BACKUP_VERSION, accountId: "user-1",
    exportedAt: "2026-10-02T12:00:00.000Z", activeStudyGuideId: null as string | null,
    data: Object.fromEntries(BACKUP_MODELS.map((name) => [name, []])) as Record<string, Record<string, unknown>[]>,
  };
}

test("backup cobre os modelos de dados da conta sem autenticação nem ledger", () => {
  assert.ok(BACKUP_MODELS.includes("StudySession"));
  assert.ok(BACKUP_MODELS.includes("DailyReflection"));
  assert.ok(BACKUP_MODELS.includes("MockExamDisciplineResult"));
  assert.ok(!BACKUP_MODELS.some((name) => ["User", "PasswordResetToken", "OfflineOperation"].includes(name)));
  assert.ok(!Object.keys(backupSelect("StudyGuide")).includes("user"));
  const owned = Prisma.dmmf.datamodel.models.filter((model) => model.fields.some((field) => field.name === "userId") && !["PasswordResetToken", "OfflineOperation"].includes(model.name)).map((model) => model.name).sort();
  assert.deepEqual([...BACKUP_MODELS].filter((name) => !["MockExamDisciplineResult", "CycleProgramItem", "CycleProgramCompletion", "VerticalSyllabusItem"].includes(name)).sort(), owned);
});

test("backup vazio versionado é válido e formatos antigos ou incompletos são recusados", () => {
  const backup = emptyBackup();
  assert.equal(validateBackup(backup, "user-1").data.StudyGuide.length, 0);
  assert.throws(() => validateBackup({ ...backup, version: 2 }, "user-1"), /incompatível/);
  assert.throws(() => validateBackup({ ...backup, data: { StudyGuide: [] } }, "user-1"), /incompleto/);
  assert.throws(() => validateBackup(backup, "user-2"), /outra conta/);
});

test("backup recusa campos inesperados, referências quebradas e datas inválidas", () => {
  const backup = emptyBackup();
  const guide = {
    id: "guide-1", userId: "user-1", name: "Guia", icon: "book-open", color: "#6366f1", description: null,
    createdAt: "2026-10-02T12:00:00.000Z", updatedAt: "2026-10-02T12:00:00.000Z",
  };
  backup.data.StudyGuide.push({ ...guide, passwordHash: "secret" });
  assert.throws(() => validateBackup(backup, "user-1"), /Registro inválido/);
  backup.data.StudyGuide[0] = { ...guide, createdAt: "invalid" };
  assert.throws(() => validateBackup(backup, "user-1"), /Campo inválido/);
  backup.data.StudyGuide[0] = guide;
  backup.activeStudyGuideId = "missing";
  assert.throws(() => validateBackup(backup, "user-1"), /Guia ativo ausente/);
  backup.activeStudyGuideId = "guide-1";
  const restored = validateBackup(backup, "user-1");
  assert.deepEqual(restored.activeStudyGuideId, "guide-1");
  assert.ok(restoreRows(restored.data, "StudyGuide")[0].createdAt instanceof Date);
});

test("backup anterior sem programação continua aceito sem criar sessões ou posições", () => {
  const backup = emptyBackup();
  delete backup.data.CycleProgram;
  delete backup.data.CycleProgramItem;
  delete backup.data.CycleProgramCompletion;
  const data = validateBackup(backup, "user-1").data;
  assert.deepEqual(data.CycleProgram, []);
  assert.deepEqual(data.CycleProgramItem, []);
  assert.deepEqual(data.StudySession, []);
  assert.deepEqual(data.CycleEntry, []);
});

test("backup de editais recupera o arquivo original e mantém vínculos nulos", () => {
  const backup = emptyBackup();
  const bytes = Buffer.from("PDF de teste");
  const date = "2026-12-07T12:00:00.000Z";
  backup.data.VerticalSyllabus.push({
    id: "edital-1", userId: "user-1", studyGuideId: null,
    contest: "Concurso", agency: "", board: "", role: "", year: 2026, examDate: null, revision: "",
    sourceText: "", sourceName: "edital.pdf", sourceType: "application/pdf", sourceFile: bytes.toString("base64"),
    warnings: [], importance: [], version: 1, createdAt: date, updatedAt: date,
  });
  backup.data.VerticalSyllabusItem.push({
    ...emptyItem("b9595fd7-8337-4fb4-8c3f-28dc488f21ea"),
    syllabusId: "edital-1", manualOrder: 0, topic: "Crase",
  });
  const { data } = validateBackup(backup, "user-1");
  assert.deepEqual(restoreRows(data, "VerticalSyllabus")[0].sourceFile, bytes);
  assert.equal(restoreRows(data, "VerticalSyllabusItem")[0].manualLinks, Prisma.DbNull);
});
