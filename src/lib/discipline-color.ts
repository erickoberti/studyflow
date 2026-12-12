import type { CSSProperties } from "react";

/**
 * Cor fixa por matéria, usada em painel, ciclo, histórico e estatísticas.
 * Cada par tem um tom para o tema claro e um tom mais luminoso para o escuro.
 * A escolha é determinística: o mesmo nome sempre gera a mesma cor.
 */
const palette = [
  { light: "#2563eb", dark: "#60a5fa" }, // azul
  { light: "#e11d48", dark: "#fca5a5" }, // rosa-salmão
  { light: "#db2777", dark: "#f472b6" }, // rosa
  { light: "#0891b2", dark: "#22d3ee" }, // ciano
  { light: "#ea580c", dark: "#fb923c" }, // laranja
  { light: "#d97706", dark: "#fbbf24" }, // âmbar
  { light: "#059669", dark: "#34d399" }, // verde
  { light: "#0d9488", dark: "#2dd4bf" }, // verde-azulado
  { light: "#65a30d", dark: "#a3e635" }, // lima
  { light: "#64748b", dark: "#94a3b8" }, // ardósia
  { light: "#a16207", dark: "#e9d5a3" }, // areia
  { light: "#dc2626", dark: "#f87171" }, // vermelho
] as const;

const keywords: Array<[RegExp, number]> = [
  [/algoritmo|estrutura de dados|estruturas de dados/, 6],
  [/banco de dados|\bsql\b/, 0],
  [/engenharia de software|requisitos/, 1],
  [/portugu|lingua|redacao/, 2],
  [/desenvolvimento|programacao|\bpoo\b/, 3],
  [/seguranca/, 4],
  [/\brlm\b|raciocinio|matematica|logica/, 5],
  [/redes|telecom/, 7],
  [/gestao|governanca|itil|cobit|projetos/, 8],
  [/complementar|sistemas operacionais|arquitetura/, 9],
  [/ingles|idioma/, 10],
  [/legislacao|direito|etica/, 11],
];

const normalize = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function disciplineColor(name?: string | null) {
  const key = normalize(name ?? "").trim();
  if (!key) return palette[9];
  const match = keywords.find(([pattern]) => pattern.test(key));
  if (match) return palette[match[1]];
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return palette[hash % palette.length];
}

/** Variáveis CSS lidas pelas classes .sf-disc, .sf-disc-dot, .sf-disc-tag e .sf-disc-badge. */
export function disciplineColorStyle(name?: string | null): CSSProperties {
  const color = disciplineColor(name);
  return { "--disc": color.light, "--disc-dark": color.dark } as CSSProperties;
}

/** Até duas iniciais significativas: "Banco de Dados" → "BD". */
export function disciplineInitials(name?: string | null) {
  const words = (name ?? "").split(/\s+/).filter(word => word.length > 2 || /^[A-Z]{2,}$/.test(word));
  if (!words.length) return "·";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
