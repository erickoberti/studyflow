import { randomUUID } from "node:crypto";
import { LIMIT_ITEMS, emptyItem, normalize, type DisciplineImportance, type SyllabusItem } from "./vertical-syllabus";

export type SourceBlock = { text: string; page?: number };
const syllabusHeading = /^(?:anexo\s+[\divxlcdm]+\s*(?:[-–—:.]\s*)?)?(?:\d+(?:\.\d+)*[.)]?\s+)?(?:dos?\s+)?conte[uú]dos? program[aá]ticos?\b/i;
const sourceSection = /^(?:anexo\s+[\divxlcdm]+|conhecimentos\s+(?:b[aá]sicos|gerais|espec[ií]ficos))\b/i;
const disciplineNames = /^(?:l[ií]ngua\s|direito\s|portugu[eê]s$|inform[aá]tica$|matem[aá]tica$|racioc[ií]nio l[oó]gico|administr[aã][cç][aã]o\s|contabilidade\b)/i;
const amountPattern = /\s*\(\s*(?:(peso)\s*:?\s*(\d+(?:[.,]\d+)?)|(\d+)\s+quest(?:ões|ão))\s*\)/gi;
const topicText = (text: string) => text.replace(amountPattern, "").replace(/[;.]$/, "").trim();

function reportedAmounts(raw: string) {
  const amounts = [...raw.matchAll(amountPattern)];
  const weight = amounts.find(amount => amount[1])?.[2];
  const questions = amounts.find(amount => amount[3])?.[3];
  return {
    weight: weight && Number(weight.replace(",", ".")) <= 1_000_000 ? Number(weight.replace(",", ".")) : null,
    questions: questions && Number(questions) <= 100_000 ? Number(questions) : null,
  };
}

export function verticalize(blocks: SourceBlock[], pastedContent: boolean) {
  const items: SyllabusItem[] = [];
  const warnings: string[] = [];
  const importance = new Map<string, DisciplineImportance>();
  const lines = blocks.flatMap(block => block.text.split(/\r?\n/).map(original => ({ original, page: block.page })));
  const hasHeading = lines.some(line => syllabusHeading.test(line.original.trim()) && line.original.trim().length < 140);
  let inSyllabus = !hasHeading;
  let firstHeadingFound = false;
  let section = "";
  let discipline = "";
  let parent = "";
  let parentCode = "";
  let parentRow: SyllabusItem | undefined;
  let sourceOrder = 0;
  let limited = false;
  const add = (raw: string, topic: string, subtopic: string, page?: number) => {
    if (!topic || !normalize(subtopic || topic)) return;
    if (items.length >= LIMIT_ITEMS || topic.length > 1500 || subtopic.length > 1500) {
      limited = true;
      return;
    }
    items.push({
      ...emptyItem(randomUUID()), topic, subtopic, discipline: discipline || "Sem disciplina identificada",
      original: raw, originalOrder: sourceOrder++, page: page ?? null, section,
      ...reportedAmounts(raw),
    });
  };
  for (const { original, page } of lines) {
    const line = original.trim();
    if (!line || /^\d+$/.test(line)) continue;
    if (syllabusHeading.test(line) && line.length < 140) {
      firstHeadingFound = inSyllabus = true;
      section = line;
      discipline = parent = parentCode = "";
      parentRow = undefined;
      continue;
    }
    if (sourceSection.test(line) && line.length < 140 && !line.includes(";")) {
      if (/^anexo/i.test(line) && firstHeadingFound) inSyllabus = false;
      section = line;
      discipline = parent = parentCode = "";
      parentRow = undefined;
      continue;
    }
    if (!inSyllabus) continue;
    const heading = line.match(/^(?:disciplina\s*:\s*)?((?:[^:;()]|\([^()]{1,80}\)){2,120}):\s*(.*)$/i);
    const uppercaseHeading = line.length <= 90 && /^[\p{Lu}][\p{Lu}\p{M}\s/&()–-]+$/u.test(topicText(line));
    const explicitHeading = heading && (!discipline || /^disciplina\s*:/i.test(line) || !heading[2]
      || disciplineNames.test(topicText(heading[1])) || heading[1] === heading[1].toUpperCase());
    let content = line;
    if (explicitHeading || uppercaseHeading) {
      const title = (explicitHeading ? heading[1] : line).replace(/^disciplina\s*:\s*/i, "");
      discipline = topicText(title);
      const amounts = reportedAmounts(title);
      if ((amounts.weight !== null || amounts.questions !== null) && importance.size < LIMIT_ITEMS) {
        const key = normalize(discipline);
        const old = importance.get(key);
        if (old && (old.weight !== amounts.weight || old.questions !== amounts.questions)) {
          warnings.push(`Há valores diferentes para ${discipline}. Confira a importância da disciplina com o original.`);
        } else if (!old) {
          importance.set(key, { discipline, original: title, ...amounts });
        }
      }
      parent = parentCode = "";
      parentRow = undefined;
      content = explicitHeading ? heading[2] : "";
    }
    const fragments = content.split(/;|(?<=\S)\s+(?=\d+(?:\.\d+)+\.?\s+\p{L}|\d+[.)]\s+\p{L})/u);
    let inlineChildren = false;
    for (const piece of fragments) {
      const raw = piece.trim();
      const numbered = raw.match(/^(\d+(?:\.\d+)*)(?:[.)])?\s+(.+)$/);
      const code = numbered?.[1] ?? "";
      const label = numbered?.[2] ?? raw.replace(/^[-•–]\s+/, "");
      const hierarchy = label.match(/^([^:]{2,250}):\s*(.+)$/);
      if (hierarchy) {
        parent = topicText(hierarchy[1]);
        parentCode = code;
        parentRow = undefined;
        inlineChildren = true;
        add(raw, parent, topicText(hierarchy[2]), page);
      } else if (parent && ((code && parentCode && code.startsWith(parentCode + ".")) || (!code && inlineChildren))) {
        // A numbered heading that only groups children should not inflate the denominator.
        if (parentRow && items.at(-1) === parentRow && parentRow.weight === null && parentRow.questions === null) items.pop();
        parentRow = undefined;
        add(raw, parent, topicText(label), page);
      } else {
        parent = topicText(label);
        parentCode = code;
        inlineChildren = false;
        const before = items.length;
        add(raw, parent, "", page);
        parentRow = code && items.length > before ? items.at(-1) : undefined;
      }
    }
  }
  if (!hasHeading && !pastedContent) warnings.push("Seção de conteúdo programático não identificada. Confira os trechos extraídos com o original.");
  if (!items.length) warnings.push("Nenhum assunto foi reconhecido. Consulte o original e adicione os itens manualmente.");
  if (items.some(item => item.discipline === "Sem disciplina identificada")) warnings.push("Há trechos sem disciplina identificada.");
  if (limited) warnings.push("Alguns trechos excederam o limite de itens ou de tamanho por assunto. Consulte o original.");
  return { items, warnings: [...new Set(warnings)], importance: [...importance.values()] };
}
