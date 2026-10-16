import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { inspectPdf } from "../rick-pdf-render";
import { itemIsCorrect } from "./content";
import { worksheetPageSpecs } from "./pages";
import {
  assertProductionArtAllowed,
  attemptLiveTptSamplesUpload,
  isBlockedArtProvider,
  isPdfBuffer,
  runTptSamplesPipeline,
  runTrademarkScreen,
  TPT_MIN_CONTENT_PAGES,
} from "./index";

test("art policy blocks premium cloud providers", () => {
  assert.equal(isBlockedArtProvider("openai"), true);
  assert.throws(() =>
    assertProductionArtAllowed({
      provenance: "ollama_local",
      provider: "openai",
      model: "gpt-4o",
    }),
  );
  assertProductionArtAllowed({ provenance: "self_made" });
});

test("trademark screen blocks watch terms", () => {
  const blocked = runTrademarkScreen({ title: "Disney Fraction Worksheets" });
  assert.equal(blocked.status, "BLOCKED");
});

test("pipeline creates 3 TPT drafts and one gate batch", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "tps-test-"));
  const run = await runTptSamplesPipeline({
    outputRoot: dir,
    taskId: "rt_6667ed33de12",
    now: new Date("2026-10-16T19:00:00.000Z"),
  });
  assert.equal(run.draftCount, 3);
  assert.equal(run.roadmapItem, "income-tpt-samples");
  assert.equal(run.safety.tptUpload, "DISABLED");
  assert.ok(existsSync(path.join(dir, "human-gate-batch.json")));
  const batch = JSON.parse(
    readFileSync(path.join(dir, "human-gate-batch.json"), "utf8"),
  );
  assert.equal(batch.batch.member_gate_ids.length, 3);
  const kinds = new Set(run.drafts.map((d) => d.productKind));
  assert.ok(kinds.has("worksheets"));
  assert.ok(kinds.has("homeschool_pack"));
  assert.ok(kinds.has("flashcards"));
  for (const d of run.drafts) {
    const printable = readFileSync(
      path.join(dir, "drafts", d.draftId, "printable-pack.pdf"),
    );
    assert.ok(isPdfBuffer(printable));
    const report = inspectPdf(printable);
    assert.deepEqual(report.errors, []);
    assert.equal(report.pageCount, d.pages.filter((p) => p.role !== "answer_key").length);
    assert.ok(d.contentPageCount >= TPT_MIN_CONTENT_PAGES);
    assert.equal(d.quality.status, "PASS");
    assert.ok(
      existsSync(path.join(dir, "drafts", d.draftId, "tpt/listing-draft.json")),
    );
    assert.equal(d.trademark.status, "PASS");
  }
});

test("live TPT upload refused", async () => {
  await assert.rejects(
    () => attemptLiveTptSamplesUpload("x"),
    /blocked live action/,
  );
});

test("every default pack meets the buyer bar and ships real files", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "tps-bar-"));
  const run = await runTptSamplesPipeline({ outputRoot: dir, now: new Date("2026-10-16T19:00:00.000Z") });
  for (const d of run.drafts) {
    assert.equal(d.quality.checks.find((c) => c.id === "buyer_bar")?.pass, true);
    for (const rel of d.previewImageRelPaths) assert.ok(statSync(path.join(dir, "drafts", d.draftId, rel)).size > 5000, rel);
    assert.ok(d.contentPageCount >= 12);
    assert.equal(d.answerKeyPdfRelPath !== null, d.productKind === "worksheets");
  }
});

test("worksheet answer key is built from the same items and every answer is right", () => {
  const specs = worksheetPageSpecs("equivalent_fractions");
  assert.equal(specs.length, 14);
  for (const s of specs) {
    assert.ok(s.items.length >= 5);
    for (const it of s.items) assert.equal(itemIsCorrect(it), true);
  }
  // two pages of the same kind must not carry the same numbers
  const key = (s: (typeof specs)[number]) => JSON.stringify(s.items);
  assert.equal(new Set(specs.map(key)).size, specs.length);
});

test("a thin or label-only pack FAILS the buyer bar", async () => {
  const { buyerBarCheck } = await import("../rick-product-quality/pipeline-check");
  const { svgPagesToPdf } = await import("../rick-pdf-render");
  const label = (t: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="612" height="792"><text x="50" y="50" font-size="20">${t}</text></svg>`;
  const pdf = svgPagesToPdf([1, 2, 3].map((n) => label(`Page ${n}`)), { width: 612, height: 792 });
  const r = buyerBarCheck([{ path: "printable-pack.pdf", data: pdf }], "tpt_resource_pack", { answersApply: false });
  assert.equal(r.pass, false);
});
