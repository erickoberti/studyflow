import { studyDayKey } from "@/lib/study-insights";

export const STUDY_TIME_ZONE = "America/Sao_Paulo";

function zonedParts(value: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: STUDY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((item) => item.type === type)?.value);
  return { year: part("year"), month: part("month"), day: part("day"), hour: part("hour"), minute: part("minute"), second: part("second") };
}

export function formatSaoPauloStudyInput(value: Date) {
  const parts = zonedParts(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return { date: `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`, time: `${pad(parts.hour)}:${pad(parts.minute)}` };
}

function saoPauloInstant(date: string, time: string) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(time);
  if (!dateMatch || !timeMatch) throw new Error("Informe uma data e um horário válidos.");

  const desired = {
    year: Number(dateMatch[1]), month: Number(dateMatch[2]), day: Number(dateMatch[3]),
    hour: Number(timeMatch[1]), minute: Number(timeMatch[2]), second: 0,
  };
  if (desired.month < 1 || desired.month > 12 || desired.day < 1 || desired.day > 31 || desired.hour > 23 || desired.minute > 59)
    throw new Error("Informe uma data e um horário válidos.");

  const desiredAsUtc = Date.UTC(desired.year, desired.month - 1, desired.day, desired.hour, desired.minute, 0);
  let instant = new Date(desiredAsUtc);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const actual = zonedParts(instant);
    const actualAsUtc = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second);
    instant = new Date(instant.getTime() + desiredAsUtc - actualAsUtc);
  }

  const confirmed = zonedParts(instant);
  if (Object.entries(desired).some(([key, value]) => confirmed[key as keyof typeof confirmed] !== value))
    throw new Error("A data informada não existe no fuso horário de São Paulo.");
  return instant;
}

export function parseSaoPauloStudyDate(date: string, time: string, now = new Date()) {
  const instant = saoPauloInstant(date, time);
  if (instant.getTime() > now.getTime() + 60_000) throw new Error("A sessão não pode ser registrada em uma data futura.");
  return instant;
}

// Editing answers sends only a local calendar day. Keep the precise original instant
// when that day is unchanged, including during past daylight saving transitions.
export function editedStudyDate(original: Date, day: string) {
  const local = formatSaoPauloStudyInput(original);
  if (day === local.date) return new Date(original.getTime());
  // A day-only edit may move a late evening session to today before that hour.
  const moved = saoPauloInstant(day, local.time);
  moved.setUTCSeconds(original.getUTCSeconds(), original.getUTCMilliseconds());
  return moved;
}

// A historical entry only supplies a day. Use local noon for the history timestamp.
export function finishStudyDate(day: string, recordedAt: Date) {
  const today = studyDayKey(recordedAt);
  if (day === today) return recordedAt;
  if (day > today) throw new Error("A data do estudo não pode ser futura.");
  return parseSaoPauloStudyDate(day, "12:00", recordedAt);
}

export function reviewCutoffForStudyDay(day: string, recordedAt: Date) {
  if (day === studyDayKey(recordedAt)) return recordedAt;
  return new Date(parseSaoPauloStudyDate(day, "23:59", recordedAt).getTime() + 59_999);
}
