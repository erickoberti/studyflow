import assert from "node:assert/strict";
import test from "node:test";
import { CFB } from "xlsx";
import { coverageSummary, emptyItem, resolveCoverage, type CycleTarget } from "../src/lib/vertical-syllabus";
import { extractUpload, ImportError } from "../src/lib/vertical-syllabus-import";
import { verticalize } from "../src/lib/vertical-syllabus-parser";
import { syllabusPdf } from "./vertical-syllabus-fixture";

test("PDF mantém a página de origem, sinaliza página sem texto e não preenche lacunas", async () => {
  const pdf = syllabusPdf([["CONTEÚDO PROGRAMÁTICO", "PORTUGUÊS: Crase"], [], ["PORTUGUÊS: Pontuação"]]);
  const parsed = await extractUpload("edital.pdf", pdf);
  assert.deepEqual(verticalize(parsed.blocks, false).items.map(item => [item.topic, item.page]), [["Crase", 1], ["Pontuação", 3]]);
  assert.match(parsed.warnings.join(" "), /leitura: 2\b/);
});

test("DOCX lê texto com acentos e formato inválido é rejeitado", async () => {
  const document = `<?xml version="1.0" encoding="UTF-8"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body><w:p><w:r><w:t>PORTUGUÊS: Pontuação</w:t></w:r></w:p></w:body>
    </w:document>`;
  const zip = CFB.utils.cfb_new();
  CFB.utils.cfb_add(zip, "word/document.xml", Buffer.from(document));
  const file = Buffer.from(CFB.write(zip, { type: "buffer", fileType: "zip" }));
  assert.deepEqual((await extractUpload("edital.docx", file)).blocks, [{ text: "PORTUGUÊS: Pontuação" }]);
  await assert.rejects(extractUpload("edital.pdf", file), ImportError);
  await assert.rejects(extractUpload("edital.docx", Buffer.from("PK\x03\x04faixa")), ImportError);
  await assert.rejects(extractUpload("edital.txt", Buffer.from("arquivo")), ImportError);
});

test("texto colado reconhece diversos subassuntos e preserva nomes normalizados e texto de origem", () => {
  const { items, warnings, importance } = verticalize([{ text: "PORTUGUÊS (peso: 3) (10 questões):\n1. Sintaxe\n1.1 Concordância nominal\n1.2 Regência (peso 2,5) (4 questões)\n2. Pontuação; Crase" }], true);
  assert.deepEqual(items.map(item => [item.discipline, item.topic, item.subtopic]), [
    ["PORTUGUÊS", "Sintaxe", "Concordância nominal"], ["PORTUGUÊS", "Sintaxe", "Regência"],
    ["PORTUGUÊS", "Pontuação", ""], ["PORTUGUÊS", "Crase", ""],
  ]);
  assert.equal(items[1].original, "1.2 Regência (peso 2,5) (4 questões)");
  assert.equal(items[1].weight, 2.5);
  assert.equal(items[1].questions, 4);
  assert.equal(items[0].weight, null);
  assert.deepEqual(importance, [{ discipline: "PORTUGUÊS", weight: 3, questions: 10, original: "PORTUGUÊS (peso: 3) (10 questões)" }]);
  assert.deepEqual(warnings, []);
});

test("comparação semântica, vários vínculos, cobertura parcial, ausência e progresso independente", () => {
  const item = { ...emptyItem("fixture"), discipline: "Língua Portuguesa", topic: "Acento grave" };
  const target: CycleTarget = { key: "one", entryId: "e1", subjectId: "s1", position: 1, discipline: "Português", topic: "Crase", rounds: [], sessions: 1, questions: 20, correct: 15 };
  const targets = [target, { ...target, key: "two", entryId: "e2", position: 2 }];
  const covered = resolveCoverage(item, targets);
  const partial = resolveCoverage({ ...item, topic: "Crase e acentuação gráfica" }, targets);
  const completeCompound = resolveCoverage({ ...item, topic: "Crase e acentuação gráfica" }, [
    ...targets, { ...target, key: "three", topic: "Regras de acentuação" },
  ]);
  const absent = resolveCoverage({ ...item, topic: "Morfossintaxe" }, targets);
  const ambiguous = resolveCoverage({ ...item, discipline:"Raciocínio Lógico" }, targets);
  const manual = resolveCoverage({ ...item, manualLinks: [{ key: "two", status: "COVERED" }] }, targets);
  assert.deepEqual([covered.status, partial.status, completeCompound.status, absent.status, ambiguous.status], ["COVERED", "PARTIAL", "COVERED", "MISSING", "UNCERTAIN"]);
  assert.deepEqual(covered.links.map(link => link.target.position), [1, 2]);
  assert.deepEqual(manual.links.map(link => link.target.position), [2]);
  assert.deepEqual(resolveCoverage({ ...item, manualLinks: [] }, targets).status, "MISSING");
  assert.deepEqual(resolveCoverage({ ...item, manualLinks: [{ key: "old", status: "COVERED" }] }, targets).status, "UNCERTAIN");
  assert.deepEqual(coverageSummary([covered, partial, absent, ambiguous]), {
    counts: { COVERED: 1, PARTIAL: 1, MISSING: 1, UNCERTAIN: 1 },
    studied: 2, questions: 20, coveredPercent: 25, studiedPercent: 50, accuracy: 75,
  });
});
