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
