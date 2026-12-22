import { Prisma } from "@prisma/client";
import { LIMIT_FILE, importanceSchema, itemSchema } from "./vertical-syllabus";

export const BACKUP_FORMAT = "studyflow-server-backup";
export const BACKUP_VERSION = 1;

// Parent records precede their children. Authentication and sync-ledger records are excluded.
export const BACKUP_MODELS = [
  "StudyGuide", "Discipline", "Subject", "CycleEntry", "UserSettings",
  "StudyGuideSettings", "StudyGuideCycleState", "CycleProgram", "CycleProgramItem", "ActiveStudySession", "StudySession", "CycleProgramCompletion",
  "ReviewSchedule", "SubjectProgress", "MockExam", "MockExamDisciplineResult",
  "SyllabusProgress", "DailyGoalSettings", "ManualDailyGoal", "ManualDailyGoalCheck",
  "DailyReflection", "VerticalSyllabus", "VerticalSyllabusItem",
] as const;

export type BackupModel = typeof BACKUP_MODELS[number];
type Row = Record<string, unknown>;
export type BackupData = Record<BackupModel, Row[]>;

export class InvalidBackupError extends Error {}

const models = new Map(Prisma.dmmf.datamodel.models.map((model) => [model.name, model]));
const enums = new Map(Prisma.dmmf.datamodel.enums.map((item) => [item.name, new Set(item.values.map((value) => value.name))]));

const references: Partial<Record<BackupModel, Record<string, BackupModel>>> = {
  Discipline: { studyGuideId: "StudyGuide" },
  Subject: { studyGuideId: "StudyGuide", disciplineId: "Discipline" },
  CycleEntry: { studyGuideId: "StudyGuide", subjectId: "Subject", disciplineId: "Discipline" },
  StudyGuideSettings: { studyGuideId: "StudyGuide" },
  StudyGuideCycleState: { studyGuideId: "StudyGuide" },
  CycleProgram: { studyGuideId: "StudyGuide" },
  CycleProgramItem: { programId: "CycleProgram", entryId: "CycleEntry", disciplineId: "Discipline", subjectId: "Subject" },
  CycleProgramCompletion: { itemId: "CycleProgramItem", sourceSessionId: "StudySession" },
  ActiveStudySession: { studyGuideId: "StudyGuide", cycleEntryId: "CycleEntry", disciplineId: "Discipline", subjectId: "Subject", programItemId: "CycleProgramItem" },
  StudySession: { studyGuideId: "StudyGuide", cycleEntryId: "CycleEntry", subjectId: "Subject", activeStudySessionId: "ActiveStudySession", programItemId: "CycleProgramItem" },
  ReviewSchedule: { studyGuideId: "StudyGuide", subjectId: "Subject", sourceSessionId: "StudySession" },
  SubjectProgress: { studyGuideId: "StudyGuide", subjectId: "Subject" },
  MockExam: { studyGuideId: "StudyGuide" },
  MockExamDisciplineResult: { mockExamId: "MockExam", disciplineId: "Discipline" },
  SyllabusProgress: { studyGuideId: "StudyGuide", subjectId: "Subject" },
  DailyGoalSettings: { studyGuideId: "StudyGuide" },
  ManualDailyGoal: { studyGuideId: "StudyGuide" },
  ManualDailyGoalCheck: { studyGuideId: "StudyGuide", manualGoalId: "ManualDailyGoal" },
  DailyReflection: { studyGuideId: "StudyGuide" },
  VerticalSyllabus: { studyGuideId: "StudyGuide" },
  VerticalSyllabusItem: { syllabusId: "VerticalSyllabus" },
};

function isObject(value: unknown): value is Row {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validScalar(value: unknown, type: string, isList: boolean): boolean {
  if (isList) return Array.isArray(value) && value.every((item) => validScalar(item, type, false));
  if (enums.has(type)) return typeof value === "string" && enums.get(type)!.has(value);
  switch (type) {
    case "String": return typeof value === "string";
    case "Boolean": return typeof value === "boolean";
    case "Int": return typeof value === "number" && Number.isSafeInteger(value);
    case "Float": case "Decimal": return typeof value === "number" && Number.isFinite(value);
    case "DateTime": return typeof value === "string" && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value;
    case "Json": return value !== undefined;
    case "Bytes": return typeof value === "string" && value.length <= Math.ceil(LIMIT_FILE / 3) * 4
      && Buffer.from(value, "base64").length <= LIMIT_FILE && Buffer.from(value, "base64").toString("base64") === value;
    default: return false;
  }
}

export function backupSelect(modelName: BackupModel) {
  const model = models.get(modelName);
  if (!model) throw new Error(`Modelo indisponível: ${modelName}`);
  return Object.fromEntries(model.fields.filter((field) => field.kind !== "object").map((field) => [field.name, true]));
}

export function backupOwnerFilter(name: BackupModel, userId: string) {
  if (name === "CycleProgramItem") return { program: { userId } };
  if (name === "CycleProgramCompletion") return { item: { program: { userId } } };
  if (name === "MockExamDisciplineResult") return { mockExam: { userId } };
  if (name === "VerticalSyllabusItem") return { syllabus: { userId } };
  return { userId };
}

export function validateBackup(raw: unknown, userId: string): { data: BackupData; activeStudyGuideId: string | null } {
  if (!isObject(raw) || raw.format !== BACKUP_FORMAT || raw.version !== BACKUP_VERSION) {
    throw new InvalidBackupError("Formato ou versão de backup incompatível.");
  }
  if (raw.accountId !== userId) throw new InvalidBackupError("O backup pertence a outra conta.");
  if (typeof raw.exportedAt !== "string" || Number.isNaN(Date.parse(raw.exportedAt))) throw new InvalidBackupError("Data de exportação inválida.");
  if (!isObject(raw.data)) throw new InvalidBackupError("Backup incompleto.");
  const sourceData = { ...raw.data };
  for (const name of ["CycleProgram", "CycleProgramItem", "CycleProgramCompletion", "VerticalSyllabus", "VerticalSyllabusItem"]) sourceData[name] ??= [];
  if (Object.keys(sourceData).length !== BACKUP_MODELS.length) throw new InvalidBackupError("Backup incompleto.");
  if (raw.activeStudyGuideId !== null && typeof raw.activeStudyGuideId !== "string") throw new InvalidBackupError("Guia ativo inválido.");

  const data = {} as BackupData;
  const ids = new Map<BackupModel, Set<string>>();
  for (const name of BACKUP_MODELS) {
    const rows = sourceData[name];
    if (!Array.isArray(rows)) throw new InvalidBackupError(`Dados ausentes: ${name}.`);
    const fields = models.get(name)!.fields.filter((field) => field.kind !== "object");
    const allowed = new Set(fields.map((field) => field.name));
    const seen = new Set<string>();
    data[name] = rows.map((value) => {
      if (isObject(value) && (name === "StudySession" || name === "ActiveStudySession")) {
        const additions = name === "StudySession" ? ["programItemId", "subjectNameSnapshot", "disciplineNameSnapshot", "tecReferenceSnapshot"] : ["programItemId"];
        value = { ...value };
        for (const field of additions) if (!(field in value)) value[field] = null;
      }
      if (isObject(value) && name === "CycleProgramCompletion") value = { kind: "CYCLE", ...value };
      if (isObject(value) && name === "CycleProgramItem") {
        value = { plannedMinutes: null, minimumQuestions: null, ...value };
      }
      if (!isObject(value) || Object.keys(value).length !== fields.length || Object.keys(value).some((key) => !allowed.has(key))) {
        throw new InvalidBackupError(`Registro inválido em ${name}.`);
      }
      for (const field of fields) {
        const item = value[field.name];
        if (item === null ? field.isRequired : !validScalar(item, field.type, field.isList)) {
          throw new InvalidBackupError(`Campo inválido: ${name}.${field.name}.`);
        }
      }
      if (name === "VerticalSyllabusItem" && !itemSchema.safeParse(value).success) throw new InvalidBackupError("Item de edital inválido.");
      if (name === "VerticalSyllabus" && !importanceSchema.safeParse(value.importance).success) throw new InvalidBackupError("Pesos do edital inválidos.");
      if ("userId" in value && value.userId !== userId) throw new InvalidBackupError(`Conta incompatível em ${name}.`);
      const id = value.id as string;
      if (!id || seen.has(id)) throw new InvalidBackupError(`ID repetido ou vazio em ${name}.`);
      seen.add(id);
      return value;
    });
    ids.set(name, seen);
  }

  if (raw.activeStudyGuideId && !ids.get("StudyGuide")!.has(raw.activeStudyGuideId)) throw new InvalidBackupError("Guia ativo ausente.");
  for (const name of BACKUP_MODELS) {
    for (const row of data[name]) {
      for (const [field, target] of Object.entries(references[name] ?? {})) {
        const id = row[field];
        if (id !== null && !ids.get(target)!.has(id as string)) throw new InvalidBackupError(`Referência ausente: ${name}.${field}.`);
      }
      if (name === "MockExamDisciplineResult") continue;
      const guideId = row.studyGuideId;
      if (typeof guideId === "string" && !ids.get("StudyGuide")!.has(guideId)) throw new InvalidBackupError(`Guia ausente em ${name}.`);
    }
  }
  const programs = new Map(data.CycleProgram.map(row => [row.id, row]));
  const items = new Map(data.CycleProgramItem.map(row => [row.id, row]));
  const subjectById = new Map(data.Subject.map(row => [row.id, row]));
  const matterById = new Map(data.Discipline.map(row => [row.id, row]));
  const entryById = new Map(data.CycleEntry.map(row => [row.id, row]));
  const sessionById = new Map(data.StudySession.map(row => [row.id, row]));
  for (const item of data.CycleProgramItem) {
    const guideId = programs.get(item.programId)?.studyGuideId;
    if (!guideId || subjectById.get(item.subjectId)?.studyGuideId !== guideId || matterById.get(item.disciplineId)?.studyGuideId !== guideId || entryById.get(item.entryId)?.studyGuideId !== guideId || subjectById.get(item.subjectId)?.disciplineId !== item.disciplineId) throw new InvalidBackupError("Programação vinculada a outro guia ou matéria.");
    if (item.plannedMinutes !== null && (Number(item.plannedMinutes) < 1 || Number(item.plannedMinutes) > 1440) || item.minimumQuestions !== null && (Number(item.minimumQuestions) < 0 || Number(item.minimumQuestions) > Number(item.questionGoal))) throw new InvalidBackupError("Metas de estudo inválidas.");
  }
  for (const program of data.CycleProgram) {
    if (!Number.isInteger(program.totalRounds) || Number(program.totalRounds) < 4 || Number(program.totalRounds) > 40 || Number(program.totalRounds) % 4 !== 0 || Number(program.currentRound) < 1 || Number(program.currentRound) > Number(program.totalRounds)) throw new InvalidBackupError("Quantidade de voltas inválida.");
    const positionCount = data.CycleEntry.filter(entry => entry.studyGuideId === program.studyGuideId).length;
    if (!positionCount || data.CycleProgramItem.filter(item => item.programId === program.id).length !== Number(program.totalRounds) * positionCount) throw new InvalidBackupError("Programação incompleta.");
    for (let round = 1; round <= Number(program.totalRounds); round++) {
      const roundItems = data.CycleProgramItem.filter(item => item.programId === program.id && item.roundNumber === round);
      const positions = roundItems.map(item => entryById.get(item.entryId)?.orderIndex).sort((a, b) => Number(a) - Number(b));
      if (positions.length !== positionCount || positions.some((position, index) => position !== index + 1)) throw new InvalidBackupError(`A programação precisa das ${positionCount} posições em cada volta.`);
    }
  }
  const completedItems = new Set<unknown>();
  const creditedSessions = new Set<unknown>();
  for (const completion of data.CycleProgramCompletion) {
    const item = items.get(completion.itemId);
    const source = sessionById.get(completion.sourceSessionId);
    if (!item || completedItems.has(item.id)) throw new InvalidBackupError("Posição inválida ou repetida.");
    completedItems.add(item.id);
    if (completion.kind === "MANUAL" && completion.sourceSessionId === null) continue;
    if (!source || creditedSessions.has(source.id) || source.studyGuideId !== programs.get(item.programId)?.studyGuideId)
      throw new InvalidBackupError("Sessão ausente, repetida ou de outro guia.");
    creditedSessions.add(source.id);
    if (completion.kind === "LINKED" && (source.scope === "SUBJECT" || source.scope === "GENERAL")
      && source.cycleEntryId === null && source.programItemId === null && source.cyclePosition === null && source.cycleRound === null) continue;
    if (completion.kind !== "CYCLE" || source.scope !== "CYCLE" || source.cycleEntryId !== item.entryId || source.programItemId && source.programItemId !== item.id) throw new InvalidBackupError("Conclusão incompatível com a sessão original.");
  }
  return { data, activeStudyGuideId: raw.activeStudyGuideId as string | null };
}

export function restoreRows(data: BackupData, name: BackupModel) {
  const fields = new Map(models.get(name)!.fields.map(field => [field.name, field.type]));
  return data[name].map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => {
    const type = fields.get(key);
    if (type === "Json" && value === null) return [key, Prisma.DbNull];
    if (type === "DateTime" && value !== null) return [key, new Date(value as string)];
    if (type === "Bytes" && value !== null) return [key, Buffer.from(value as string, "base64")];
    return [key, value];
  })));
}
