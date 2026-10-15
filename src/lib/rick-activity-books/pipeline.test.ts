import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  assertProceduralContentAllowed,
  attemptLiveKdpActivityUpload,
  isBlockedContentProvider,
  isPdfBuffer,
  runActivityBookPipeline,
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

test("live KDP upload refused", async () => {
  await assert.rejects(() => attemptLiveKdpActivityUpload("x"), /blocked live action/);
});
