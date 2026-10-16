import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { inspectPdf } from "../rick-pdf-render";
import {
  assertProductionArtAllowed,
  isBlockedArtProvider,
  runKidsPrintablesPipeline,
  runQualityCheck,
  worksheetPage,
  activityPage,
  attemptLiveEtsyKidsPrintablesList,
  attemptLiveTptKidsPrintablesUpload,
  isPdfBuffer,
  KIDS_MIN_PACK_PAGES,
  runTrademarkScreen,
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
  const blocked = runTrademarkScreen({ title: "Bluey Counting Pack" });
  assert.equal(blocked.status, "BLOCKED");
  assert.ok(blocked.matchedTerms.includes("bluey"));
});

test("pipeline creates 3 drafts and one gate batch", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "kpp-test-"));
  const run = runKidsPrintablesPipeline({
    outputRoot: dir,
    taskId: "rt_b7b6c553eed8",
    now: new Date("2026-10-15T13:00:00.000Z"),
  });
  assert.equal(run.draftCount, 3);
  assert.equal(run.batchMemberGateIds.length, 3);
  assert.equal(run.safety.liveList, "DISABLED");
  assert.equal(run.safety.etsyPublish, "DISABLED");
  assert.equal(run.safety.tptUpload, "DISABLED");
  assert.ok(existsSync(path.join(dir, "human-gate-batch.json")));
  const batch = JSON.parse(
    readFileSync(path.join(dir, "human-gate-batch.json"), "utf8"),
  );
  assert.equal(batch.batch.member_gate_ids.length, 3);
  assert.equal(batch.batch.kind, "rick_human_gate_batch_v1");
  for (const d of run.drafts) {
    const printable = readFileSync(
      path.join(dir, "drafts", d.draftId, "printable-pack.pdf"),
    );
    assert.ok(isPdfBuffer(printable));
    const report = inspectPdf(printable);
    assert.deepEqual(report.errors, []);
    assert.ok(report.pageCount >= KIDS_MIN_PACK_PAGES, `pages=${report.pageCount}`);
    assert.equal(report.pageCount, d.pages.length);
    assert.deepEqual(report.labelOnlyPages, []);
    assert.equal(d.quality.status, "PASS");
    assert.ok(
      existsSync(path.join(dir, "drafts", d.draftId, "etsy/listing-draft.json")),
    );
    assert.ok(
      existsSync(path.join(dir, "drafts", d.draftId, "tpt/listing-draft.json")),
    );
    assert.ok(
      existsSync(
        path.join(dir, "drafts", d.draftId, "proof", "asset-library.json"),
      ),
    );
    assert.equal(d.trademark.status, "PASS");
    assert.equal(d.quality.status, "PASS");
    assert.ok(d.pages.some((p) => p.pipeline === "worksheet"));
    assert.ok(d.pages.some((p) => p.pipeline === "activity"));
  }
});

test("live marketplace listing refused", async () => {
  await assert.rejects(
    () => attemptLiveEtsyKidsPrintablesList("x"),
    /blocked live action/,
  );
  await assert.rejects(
    () => attemptLiveTptKidsPrintablesUpload("x"),
    /blocked live action/,
  );
});

test("a pack with too few pages fails its quality gate", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "kpp-test-"));
  assert.throws(
    () =>
      runKidsPrintablesPipeline({
        outputRoot: dir,
        packs: [
          { theme: "a", title: "A Pack", worksheetPages: 1, activityPages: 1 },
          { theme: "b", title: "B Pack", worksheetPages: 1, activityPages: 1 },
          { theme: "c", title: "C Pack", worksheetPages: 1, activityPages: 1 },
        ],
      }),
    /Quality check FAIL/,
  );
});

test("Count-and-Write prints no answers; they are only in the answer key", () => {
  const page = worksheetPage({ theme: "calm_counting", pageIndex: 0, pageNumber: 1, kind: "counting" });
  const texts = [...page.svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
  for (const t of texts) assert.doesNotMatch(t, /^\s*(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s*$/i);
  assert.match(page.key?.text ?? "", /Page 1 \(Count and Write\): \d+(, \d+){4}/);
});

test("quality gate fails when a question page prints the answer words, or a page is unverified", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "kpp-test-"));
  const run = runKidsPrintablesPipeline({ outputRoot: dir, now: new Date("2026-10-15T13:00:00.000Z") });
  const d = run.drafts[0];
  const { quality: _q, ...partial } = d;
  const root = path.join(dir, "drafts", d.draftId);
  const pack = readFileSync(path.join(root, "printable-pack.pdf"));
  const packA4 = readFileSync(path.join(root, "printable-pack-a4.pdf"));
  const cover = readFileSync(path.join(root, "cover-preview.pdf"));
  const wrap = readFileSync(path.join(root, "cover-wrap.pdf"));
  const svgs = d.pages.map((p) => ({ relPath: p.svgRelPath, content: readFileSync(path.join(root, p.svgRelPath), "utf8") }));
  const base = { draft: partial, trademark: d.trademark, assetLibraryValidation: { ok: true, issues: [] }, minWorksheetPages: 5, minActivityPages: 4, minTotalPages: 12, printablePdf: pack, printablePdfA4: packA4, coverPreviewPdf: cover, coverWrapPdf: wrap };
  assert.equal(runQualityCheck({ ...base, pageSvgs: svgs }).status, "PASS");
  // The old bug: the number word printed under the box.
  const counting = d.pages.find((p) => p.kind === "counting")!;
  const leaked = svgs.map((f) => (f.relPath === counting.svgRelPath ? { ...f, content: f.content.replace("</svg>", `<text x="505" y="280" font-size="11">three</text></svg>`) } : f));
  const leak = runQualityCheck({ ...base, pageSvgs: leaked });
  assert.equal(leak.status, "FAIL");
  assert.equal(leak.checks.find((c) => c.id === "no_answers_on_question_pages")?.pass, false);
  // A page that failed its own checks (e.g. an unsolvable maze) fails the draft.
  const bad = { ...partial, pages: partial.pages.map((p, i) => (i === 0 ? { ...p, verified: false } : p)) };
  assert.equal(runQualityCheck({ ...base, draft: bad, pageSvgs: svgs }).checks.find((c) => c.id === "pages_verified")?.pass, false);
});

test("kids mazes are solvable and the answer key carries the solution pictures", () => {
  const m = activityPage({ theme: "x", pageIndex: 0, pageNumber: 8, kind: "maze" });
  assert.equal(m.verification.ok, true);
  assert.ok(m.key?.thumb);
  const spot = activityPage({ theme: "x", pageIndex: 2, pageNumber: 10, kind: "spot_pair" });
  assert.equal(spot.verification.ok, true);
  assert.match(spot.key?.text ?? "", /row \d, column \d and row \d, column \d/);
});

test("buyer bar: the pack ships US Letter and A4 (centred, not stretched), and a pack missing A4 fails the gate", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "kpp-bar-"));
  const run = runKidsPrintablesPipeline({ outputRoot: dir, now: new Date("2026-10-16T13:00:00.000Z") });
  const d = run.drafts[0];
  const root = path.join(dir, "drafts", d.draftId);
  const letter = readFileSync(path.join(root, "printable-pack.pdf")).toString("latin1");
  const a4 = readFileSync(path.join(root, "printable-pack-a4.pdf"));
  assert.match(letter, /\/MediaBox \[0 0 612 792\]/);
  assert.match(a4.toString("latin1"), /\/MediaBox \[0 0 595 842\]/);
  assert.equal(inspectPdf(a4).valid, true);
  assert.equal(inspectPdf(a4).pageCount, inspectPdf(readFileSync(path.join(root, "printable-pack.pdf"))).pageCount);
  // centred: a 612x792 design on 595x842 scales by 595/612 and sits lower than the top edge (uniform scale, vertical offset)
  assert.match(a4.toString("latin1"), /0\.97 0 0 0\.97 /);
  assert.equal(d.quality.checks.find((c) => c.id === "buyer_bar")?.pass, true);

  const { quality: _q, ...partial } = d;
  const pack = readFileSync(path.join(root, "printable-pack.pdf"));
  const cover = readFileSync(path.join(root, "cover-preview.pdf"));
  const wrap = readFileSync(path.join(root, "cover-wrap.pdf"));
  const svgs = d.pages.map((p) => ({ relPath: p.svgRelPath, content: readFileSync(path.join(root, p.svgRelPath), "utf8") }));
  const base = { draft: partial, trademark: d.trademark, assetLibraryValidation: { ok: true, issues: [] }, minWorksheetPages: 5, minActivityPages: 4, minTotalPages: 12, printablePdf: pack, coverPreviewPdf: cover, coverWrapPdf: wrap, pageSvgs: svgs };
  const noA4 = runQualityCheck(base).checks.find((c) => c.id === "buyer_bar")!;
  assert.equal(noA4.pass, false);
  assert.match(noA4.detail, /paper_sizes/);
});

test("the three packs are really different from each other, not the same pages with new titles", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "kpp-diff-"));
  const run = runKidsPrintablesPipeline({ outputRoot: dir, now: new Date("2026-10-16T13:00:00.000Z") });
  const sig = (d: (typeof run.drafts)[number]) => {
    const root = path.join(dir, "drafts", d.draftId);
    const title = d.theme.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    return d.pages.filter((p) => p.pipeline !== "answer_key").map((p) => readFileSync(path.join(root, p.svgRelPath), "utf8").split(title).join(""));
  };
  const [a, b, c] = run.drafts.map(sig);
  const shared = (x: string[], y: string[]) => x.filter((p) => y.includes(p)).length;
  for (const [x, y] of [[a, b], [a, c], [b, c]]) assert.ok(shared(x, y) <= 1, `${shared(x, y)} identical pages shared between two packs`);
  // each pack has its own mix of page kinds
  const kinds = (d: (typeof run.drafts)[number]) => [...new Set(d.pages.map((p) => p.kind))].sort().join(",");
  assert.equal(new Set(run.drafts.map(kinds)).size, 3);
});

test("the cover wrap has a back, a spine and a front on one wide page, and a flat cover fails the gate", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "kpp-wrap-"));
  const run = runKidsPrintablesPipeline({ outputRoot: dir, now: new Date("2026-10-16T13:00:00.000Z") });
  for (const d of run.drafts) {
    const wrap = readFileSync(path.join(dir, "drafts", d.draftId, "cover-wrap.pdf"));
    assert.match(wrap.toString("latin1"), /\/MediaBox \[0 0 1264 792\]/);
    const svg = readFileSync(path.join(dir, "drafts", d.draftId, "pages", "cover-wrap.svg"), "utf8");
    assert.match(svg, /What is inside/);
    assert.match(svg, /answer key page/);
  }
  const d = run.drafts[0];
  const root = path.join(dir, "drafts", d.draftId);
  const { quality: _q, ...partial } = d;
  const svgs = d.pages.map((p) => ({ relPath: p.svgRelPath, content: readFileSync(path.join(root, p.svgRelPath), "utf8") }));
  const flat = readFileSync(path.join(root, "cover-preview.pdf"));
  const r = runQualityCheck({
    draft: partial, trademark: d.trademark, assetLibraryValidation: { ok: true, issues: [] }, minWorksheetPages: 5, minActivityPages: 4, minTotalPages: 12,
    printablePdf: readFileSync(path.join(root, "printable-pack.pdf")), printablePdfA4: readFileSync(path.join(root, "printable-pack-a4.pdf")),
    coverPreviewPdf: flat, coverWrapPdf: flat, pageSvgs: svgs,
  });
  assert.equal(r.checks.find((c) => c.id === "cover_has_back_and_spine")?.pass, false);
});
