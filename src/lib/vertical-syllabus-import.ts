import { SaxesParser } from "saxes";
import { fromBufferPromise } from "yauzl";
import { join } from "node:path";
import { LIMIT_FILE, LIMIT_TEXT } from "./vertical-syllabus";
import type { SourceBlock } from "./vertical-syllabus-parser";

const MAX_PAGES = 250;
const MAX_XML = 8 * 1024 * 1024;
const PDF = "application/pdf";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export class ImportError extends Error {}

async function readPdf(bytes: Buffer) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const dataDirectory = join(process.cwd(), "node_modules", "pdfjs-dist");
  const loading = getDocument({
    data: Uint8Array.from(bytes), stopAtErrors: true, useSystemFonts: false, isEvalSupported: false,
    cMapUrl: join(dataDirectory, "cmaps") + "/",
    standardFontDataUrl: join(dataDirectory, "standard_fonts") + "/",
    wasmUrl: join(dataDirectory, "wasm") + "/",
  });
  const blocks: SourceBlock[] = [];
  const unread: number[] = [];
  const warnings: string[] = [];
  let total = 0;
  try {
    const pdf = await loading.promise;
    if (pdf.numPages > MAX_PAGES) warnings.push(`Extração limitada às primeiras ${MAX_PAGES} páginas. Consulte o PDF original.`);
    for (let page = 1; page <= Math.min(pdf.numPages, MAX_PAGES); page++) {
      try {
        const sheet = await pdf.getPage(page);
        try {
          const { items } = await sheet.getTextContent();
          const text = items.map(item => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("").trim();
          if (!/\p{L}/u.test(text)) unread.push(page);
          if (total + text.length > LIMIT_TEXT) {
            warnings.push(`Limite de texto atingido antes da página ${page}. Consulte o PDF original a partir dessa página.`);
            break;
          }
          total += text.length;
          blocks.push({ page, text });
        } finally {
          sheet.cleanup();
        }
      } catch {
        unread.push(page);
      }
    }
  } catch {
    warnings.push("O PDF não pôde ser lido. Confira se está protegido ou corrompido e revise o conteúdo manualmente.");
  } finally {
    await loading.destroy();
  }
  if (unread.length) warnings.push(`Páginas sem texto legível ou com falha de leitura: ${unread.join(", ")}. Revise-as no original.`);
  return { blocks, warnings };
}

async function readDocx(bytes: Buffer) {
  const zip = await fromBufferPromise(bytes, { lazyEntries: true, autoClose: false });
  const parts: Buffer[] = [];
  try {
    for await (const entry of zip.eachEntry()) {
      if (entry.fileName !== "word/document.xml") continue;
      if (entry.uncompressedSize > MAX_XML) throw new ImportError("O conteúdo interno do DOCX excede 8 MB.");
      const stream = await zip.openReadStreamPromise(entry);
      let size = 0;
      for await (const chunk of stream) {
        size += chunk.byteLength;
        if (size > MAX_XML) throw new ImportError("O conteúdo interno do DOCX excede 8 MB.");
        parts.push(chunk);
      }
      break;
    }
  } finally {
    if (zip.isOpen) zip.close();
  }
  if (!parts.length) throw new ImportError("O arquivo não contém um documento DOCX válido.");

  const parser = new SaxesParser({ xmlns: true });
  const word = new Set(["http://schemas.openxmlformats.org/wordprocessingml/2006/main", "http://purl.oclc.org/ooxml/wordprocessingml/main"]);
  const paragraphs: string[] = [];
  let hasDocument = false;
  let inText = false;
  let paragraph = "";
  let total = 0;
  let truncated = false;
  parser.on("doctype", () => { throw new ImportError("O XML interno do DOCX contém uma declaração inválida."); });
  parser.on("opentag", tag => {
    if (!word.has(tag.uri)) return;
    if (tag.local === "document") hasDocument = true;
    if (tag.local === "t") inText = true;
    if (tag.local === "br" || tag.local === "tab") paragraph += tag.local === "br" ? "\n" : " ";
  });
  parser.on("text", text => {
    if (inText && paragraph.length <= LIMIT_TEXT) paragraph += text.slice(0, LIMIT_TEXT + 1);
  });
  parser.on("closetag", tag => {
    if (!word.has(tag.uri)) return;
    if (tag.local === "t") inText = false;
    if (tag.local !== "p") return;
    total += paragraph.length + (paragraphs.length ? 1 : 0);
    if (total <= LIMIT_TEXT) paragraphs.push(paragraph);
    else truncated = true;
    paragraph = "";
  });
  parser.write(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts))).close();
  if (!hasDocument) throw new ImportError("O XML interno do DOCX não contém um documento válido.");
  const warnings = truncated ? ["Limite de texto do DOCX atingido. Consulte o trecho final no original."] : [];
  if (!/\p{L}/u.test(paragraphs.join(""))) warnings.push("O DOCX não contém texto legível. Consulte o original.");
  return { blocks: [{ text: paragraphs.join("\n") }], warnings };
}

export async function extractUpload(name: string, bytes: Buffer) {
  if (!bytes.length || bytes.length > LIMIT_FILE) throw new ImportError("Envie um arquivo de até 4 MB.");
  if (name.toLowerCase().endsWith(".pdf") && bytes.subarray(0, 5).toString() === "%PDF-") {
    return { ...await readPdf(bytes), mime: PDF };
  }
  if (name.toLowerCase().endsWith(".docx") && bytes.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]))) {
    try {
      return { ...await readDocx(bytes), mime: DOCX };
    } catch (error) {
      if (error instanceof ImportError) throw error;
      throw new ImportError("O arquivo DOCX é inválido ou está corrompido.");
    }
  }
  throw new ImportError("Formato inválido. Envie um PDF ou DOCX válido.");
}
