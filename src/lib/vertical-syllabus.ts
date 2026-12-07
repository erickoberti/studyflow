import { z } from "zod";

export const LIMIT_FILE = 4 * 1024 * 1024;
export const LIMIT_TEXT = 240_000;
export const LIMIT_ITEMS = 800;
export const coverageLabels = {
  COVERED: "Coberto",
  PARTIAL: "Parcial",
  MISSING: "Ausente",
  UNCERTAIN: "A confirmar",
} as const;
export const coverageSchema = z.enum(["COVERED", "PARTIAL", "MISSING", "UNCERTAIN"]);
export type Coverage = z.infer<typeof coverageSchema>;
export const metadataSchema = z.object({
  contest: z.string().trim().min(1).max(200),
  agency: z.string().trim().max(200),
  board: z.string().trim().max(200),
  role: z.string().trim().max(200),
  year: z.number().int().min(1900).max(2200),
  examDate: z.union([z.literal(""), z.iso.date()]),
  revision: z.string().trim().max(150),
  studyGuideId: z.string().max(100),
});
export type SyllabusMetadata = z.infer<typeof metadataSchema>;
const weightSchema = z.number().finite().min(0).max(1_000_000).nullable();
const questionsSchema = z.number().int().min(0).max(100_000).nullable();
export const importanceSchema = z.array(z.object({
  discipline: z.string().trim().min(1).max(250),
  weight: weightSchema,
  questions: questionsSchema,
  original: z.string().max(500),
})).max(LIMIT_ITEMS);
export type DisciplineImportance = z.infer<typeof importanceSchema>[number];
export const linkSchema = z.object({
  key: z.string().min(1).max(210),
  status: z.enum(["COVERED", "PARTIAL", "UNCERTAIN"]),
});
export const itemSchema = z.object({
  id: z.uuid(),
  discipline: z.string().trim().min(1).max(250),
  topic: z.string().trim().min(1).max(1500),
  subtopic: z.string().trim().max(1500),
  original: z.string().max(LIMIT_TEXT),
  originalOrder: z.number().int().min(0).max(LIMIT_TEXT),
  page: z.number().int().min(1).max(10000).nullable(),
  section: z.string().max(500),
  weight: weightSchema,
  questions: questionsSchema,
  notes: z.string().max(3000),
  reviewed: z.boolean(),
  reviewMarked: z.boolean(),
  priority: z.number().int().min(1).max(3).nullable(),
  proposalKind: z.enum(["", "POSITION", "SESSION"]),
  proposal: z.string().max(3000),
  coverage: coverageSchema.nullable(),
  manualLinks: z.array(linkSchema).max(120).nullable(),
}).refine(item => new Set(item.manualLinks?.map(link => link.key)).size === (item.manualLinks?.length ?? 0));
export type SyllabusItem = z.infer<typeof itemSchema>;
export type Decision = z.infer<typeof linkSchema>;
export const saveSchema = z.object({
  id: z.string().min(1).max(100),
  version: z.number().int().positive(),
  metadata: metadataSchema,
  importance: importanceSchema,
  items: z.array(itemSchema).max(LIMIT_ITEMS),
}).refine(data => new Set(data.items.map(item => item.id)).size === data.items.length);

export function emptyItem(id: string): SyllabusItem {
  return {
    id, discipline: "Sem disciplina identificada", topic: "", subtopic: "",
    original: "", originalOrder: 0, page: null, section: "", weight: null, questions: null,
    notes: "", reviewed: false, reviewMarked: false, priority: null,
    proposalKind: "", proposal: "", coverage: null, manualLinks: null,
  };
}

const equivalents: Record<string, string> = {
  "lingua portuguesa": "portugues",
  "nocoes de informatica": "informatica",
  "raciocinio logico matematico": "raciocinio logico",
  "lei geral de protecao de dados": "lgpd",
  "lei de acesso a informacao": "lai",
  "protocolo de transferencia de hipertexto": "http",
  "redes de computadores": "redes",
  "banco de dados relacionais": "bancos de dados relacionais",
  "modelo relacional": "modelagem relacional",
  "normalizacao de banco de dados": "normalizacao de dados",
  "regras de acentuacao": "acentuacao grafica",
  "acento grave": "crase",
};

export function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const canonical = (value: string) => {
  const name = normalize(value);
  return equivalents[name] ?? name;
};
const stop = new Set(["de", "da", "do", "dos", "das", "e", "a", "o", "em", "para", "no", "na"]);
const tokens = (value: string) => canonical(value).split(" ").filter(word => word && !stop.has(word));
const genericSubtopics = new Set(["conceitos", "principios", "fundamentos", "introducao", "regras", "classificacao", "generalidades"]);

export type CycleTarget = {
  key: string;
  entryId: string;
  subjectId: string;
  position: number;
  discipline: string;
  topic: string;
  rounds: number[];
  sessions: number;
  questions: number;
  correct: number;
};

export function cycleTargetKey(entryId: string, subjectId: string) {
  return [entryId, subjectId].join(":");
}

function compareTopic(topic: string, target: string, segments: string[]): Decision["status"] | null {
  if (canonical(topic) === canonical(target)) return "COVERED";
  if (segments.includes(canonical(target))) return "PARTIAL";
  const words = tokens(topic);
  const targetWords = tokens(target);
  if (!words.length || !targetWords.length) return null;
  if (targetWords.length >= 2 && targetWords.length < words.length
    && targetWords.every(word => words.includes(word))) return "PARTIAL";
  const shared = words.filter(word => word.length > 2 && targetWords.includes(word)).length;
  return shared > 0 && shared / Math.max(words.length, targetWords.length) >= 0.5 ? "UNCERTAIN" : null;
}

export function resolveCoverage(item: SyllabusItem, targets: CycleTarget[], targetIndex = new Map(targets.map(target => [target.key, target]))) {
  const topic = item.subtopic || item.topic;
  const parts = topic.split(/\s+e\s+|[;,]/i).map(canonical).filter(Boolean);
  const segments = parts.length > 1 ? parts : [];
  const discipline = canonical(item.discipline);
  const genericChild = Boolean(item.subtopic) && genericSubtopics.has(canonical(topic));
  const decisions = item.manualLinks ?? targets.flatMap(target => {
    const qualified = item.subtopic && canonical(item.topic + " " + item.subtopic) === canonical(target.topic);
    const match = qualified ? "COVERED" : compareTopic(topic, target.topic, segments);
    if (!match) return [];
    const certainContext = discipline === canonical(target.discipline) && (!genericChild || qualified);
    return [{ key: target.key, status: certainContext ? match : "UNCERTAIN" as const }];
  });
  const links = decisions.flatMap(link => {
    const target = targetIndex.get(link.key);
    return target ? [{ ...link, target }] : [];
  });
  const stale = decisions.length - links.length;
  const partialTopics = new Set(links.filter(link => link.status === "PARTIAL").map(link => canonical(link.target.topic)));
  const allSegmentsCovered = !item.manualLinks && segments.length > 1 && segments.every(segment => partialTopics.has(segment));
  const inferred = links.some(link => link.status === "COVERED") || allSegmentsCovered ? "COVERED"
    : links.some(link => link.status === "PARTIAL") ? "PARTIAL"
      : links.length || stale ? "UNCERTAIN" : "MISSING";
  const status: Coverage = (item.coverage === "COVERED" || item.coverage === "PARTIAL") && (inferred === "MISSING" || inferred === "UNCERTAIN")
    ? "UNCERTAIN" : stale && item.coverage === "COVERED" && inferred === "PARTIAL" ? "UNCERTAIN"
      : item.coverage ?? inferred;
  const studied = (status === "COVERED" || status === "PARTIAL")
    ? links.filter(link => link.status !== "UNCERTAIN" && link.target.sessions > 0).map(link => link.target)
    : [];
  return { status, links, studied, stale };
}

export type CoverageResult = ReturnType<typeof resolveCoverage>;

export function coverageSummary(rows: CoverageResult[]) {
  const counts = { COVERED: 0, PARTIAL: 0, MISSING: 0, UNCERTAIN: 0 };
  const studiedSubjects = new Map<string, CycleTarget>();
  let studied = 0;
  for (const row of rows) {
    counts[row.status]++;
    if (row.studied.length) studied++;
    for (const target of row.studied) studiedSubjects.set(target.subjectId, target);
  }
  const questions = [...studiedSubjects.values()].reduce((total, target) => total + target.questions, 0);
  const correct = [...studiedSubjects.values()].reduce((total, target) => total + target.correct, 0);
  return {
    counts, studied, questions,
    coveredPercent: rows.length ? 100 * counts.COVERED / rows.length : 0,
    studiedPercent: rows.length ? 100 * studied / rows.length : 0,
    accuracy: questions ? 100 * correct / questions : null,
  };
}

export function suggestedPriority(item: SyllabusItem, status: Coverage) {
  return item.priority ?? ({ MISSING: 1, PARTIAL: 2, UNCERTAIN: 2, COVERED: 3 }[status]);
}
