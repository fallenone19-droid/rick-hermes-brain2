import { DEFAULT_DRAFT_SPECS } from "./contracts";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { inspectPdf } from "../rick-pdf-render";
import {
  assertProceduralContentAllowed,
  attemptLiveKdpActivityUpload,
  isBlockedContentProvider,
  isPdfBuffer,
  KDP_MIN_INTERIOR_PAGES,
  runActivityBookPipeline,
  runActivityQualityCheck,
  runTrademarkScreen,
} from "./index";

test("content policy blocks AI providers", () => {
  assert.equal(isBlockedContentProvider("openai"), true);
  assert.throws(() =>
    assertProceduralContentAllowed({
      provenance: "self_made",
      provider: "openai",
    }),
  );
  assertProceduralContentAllowed({ provenance: "self_made" });
});

test("trademark screen blocks watch terms", () => {
  const blocked = runTrademarkScreen({ title: "Disney Puzzle Book" });
  assert.equal(blocked.status, "BLOCKED");
  assert.ok(blocked.matchedTerms.includes("disney"));
});

test("pipeline creates 3 drafts with puzzles and one gate batch", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "abp-test-"));
  const run = runActivityBookPipeline({
    outputRoot: dir,
    taskId: "rt_3d2c8b6715ba",
    now: new Date("2026-10-15T12:00:00.000Z"),
  });
  assert.equal(run.draftCount, 3);
  assert.equal(run.batchMemberGateIds.length, 3);
  assert.equal(run.safety.livePublish, "DISABLED");
  assert.ok(existsSync(path.join(dir, "human-gate-batch.json")));
  const batch = JSON.parse(readFileSync(path.join(dir, "human-gate-batch.json"), "utf8"));
  assert.equal(batch.batch.member_gate_ids.length, 3);
  assert.equal(batch.batch.kind, "rick_human_gate_batch_v1");
  const kinds = new Set<string>();
  for (const d of run.drafts) {
    const interior = readFileSync(path.join(dir, "drafts", d.draftId, "interior.pdf"));
    assert.ok(isPdfBuffer(interior));
    const report = inspectPdf(interior);
    assert.deepEqual(report.errors, []);
    assert.ok(report.pageCount >= KDP_MIN_INTERIOR_PAGES, `pages=${report.pageCount}`);
    assert.equal(report.pageCount, d.pageCount);
    assert.deepEqual(report.labelOnlyPages, []);
    assert.equal(d.quality.status, "PASS");
    assert.equal(inspectPdf(readFileSync(path.join(dir, "drafts", d.draftId, "cover.pdf"))).pageCount, 1);
    assert.ok(existsSync(path.join(dir, "drafts", d.draftId, "cover.pdf")));
    assert.ok(existsSync(path.join(dir, "drafts", d.draftId, "kdp-ai-disclosure.json")));
    assert.equal(d.trademark.status, "PASS");
    assert.equal(d.aiDisclosure.aiGeneratedText, false);
    for (const k of d.puzzleKinds) kinds.add(k);
    assert.ok(d.answerKeyPageCount >= 1);
  }
  assert.ok(kinds.has("maze"));
  assert.ok(kinds.has("word_search"));
  assert.ok(kinds.has("sudoku"));
  assert.ok(kinds.has("dot_to_dot"));
  assert.ok(kinds.has("crossword"));
});

test("quality gate fails a too-short book and a label-only interior", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "abp-test-"));
  const run = runActivityBookPipeline({ outputRoot: dir, now: new Date("2026-10-15T12:00:00.000Z") });
  const d = run.drafts[0];
  const { quality: _q, ...partial } = d;
  const interior = readFileSync(path.join(dir, "drafts", d.draftId, "interior.pdf"));
  const cover = readFileSync(path.join(dir, "drafts", d.draftId, "cover.pdf"));
  assert.equal(runActivityQualityCheck({ draft: partial, interiorPdf: interior, coverPdf: cover }).status, "PASS");
  // A 1-page "interior" (the cover) is below the KDP minimum and no longer matches the manifest.
  const tooShort = runActivityQualityCheck({ draft: partial, interiorPdf: cover, coverPdf: cover });
  assert.equal(tooShort.status, "FAIL");
  assert.equal(tooShort.checks.find((c) => c.id === "interior_pdf_min_pages")?.pass, false);
  // Garbage bytes are a malformed PDF.
  const bad = runActivityQualityCheck({ draft: partial, interiorPdf: Buffer.from("%PDF-1.4\nnot a pdf"), coverPdf: cover });
  assert.equal(bad.checks.find((c) => c.id === "interior_pdf_valid")?.pass, false);
});

test("a book with too few puzzles cannot be built", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "abp-test-"));
  assert.throws(
    () =>
      runActivityBookPipeline({
        outputRoot: dir,
        specs: [
          { theme: "tiny", title: "Tiny Book", audience: "kids", puzzleKinds: ["maze"], puzzleCount: 3 },
          { theme: "tiny2", title: "Tiny Book Two", audience: "kids", puzzleKinds: ["maze"], puzzleCount: 3 },
          { theme: "tiny3", title: "Tiny Book Three", audience: "kids", puzzleKinds: ["maze"], puzzleCount: 3 },
        ],
      }),
    /Quality check FAIL/,
  );
});

test("live KDP upload refused", async () => {
  await assert.rejects(() => attemptLiveKdpActivityUpload("x"), /blocked live action/);
});

test("buyer bar: a book with too few puzzles for its kind cannot pass, and the default books meet the bar", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "abp-bar-"));
  // default specs meet it (60 / 100 / 60)
  const run = runActivityBookPipeline({ outputRoot: dir, now: new Date("2026-10-16T13:00:00.000Z") });
  for (const d of run.drafts) assert.equal(d.quality.checks.find((c) => c.id === "buyer_bar")?.pass, true, d.theme);
  assert.deepEqual(run.drafts.map((d) => d.puzzleCount), [60, 100, 60]);
  // the old 12-puzzle books are now refused
  const thin = DEFAULT_DRAFT_SPECS.map((s) => ({ ...s, puzzleCount: 12 }));
  assert.throws(() => runActivityBookPipeline({ outputRoot: dir, specs: thin }), /buyer_bar[\s\S]*puzzle_count/);
});

test("KDP daily new-title cap: a second batch the same day is refused, and the gate itself counts titles from the cap rule", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "abk-cap-"));
  const now = new Date("2026-10-16T13:00:00.000Z");
  runActivityBookPipeline({ outputRoot: dir, now });
  assert.throws(() => runActivityBookPipeline({ outputRoot: dir, now: new Date("2026-10-16T20:00:00.000Z") }), /kdp_daily_title_cap/);
  // a day later the cap has reset
  const later = runActivityBookPipeline({ outputRoot: dir, now: new Date("2026-10-17T14:00:00.000Z") });
  assert.equal(later.drafts.length, 3);
});

test("the quality gate hands the count of titles already submitted to the platform policy, so the cap check can fail", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "abk-cap2-"));
  const run = runActivityBookPipeline({ outputRoot: dir, now: new Date("2026-10-16T12:00:00.000Z") });
  const d = run.drafts[0];
  const { quality: _q, ...partial } = d;
  const root = path.join(dir, "drafts", d.draftId);
  const interior = readFileSync(path.join(root, d.interiorPdfRelPath));
  const cover = readFileSync(path.join(root, d.coverPdfRelPath));
  const at = (n: number) => runActivityQualityCheck({ draft: partial, interiorPdf: interior, coverPdf: cover, kdpTitlesSubmittedLast24h: n }).checks.find((c) => c.id === "kdp_daily_title_cap")!;
  assert.equal(at(2).pass, true);
  assert.equal(at(3).pass, false);
});
