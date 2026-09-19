#!/usr/bin/env npx tsx
/**
 * NS-P63: activeWorkMs live agent/pipeline write path smoke.
 * Proves accrual on task boundaries + durable persist (not smoke-only helpers).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  accruePipelineActiveWork,
  advancePipeline,
  applyPipelineDoneToSession,
  completeTask,
  completeTaskAndPersist,
  computeActiveWorkMsDeltaFromStartedAt,
  createNightShiftSession,
  createPipelineState,
  loadSessionFile,
  resolveCompleteTaskActiveWorkMsDelta,
  runOrdinaryPipelineHappyPath,
  startTask,
  admitCandidate,
} from "../src/lib/rick-night-shift";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

function main() {
  const t0 = Date.parse("2026-09-19T12:00:00.000Z");
  const t1 = Date.parse("2026-09-19T14:30:00.000Z"); // +2.5h

  assert.equal(computeActiveWorkMsDeltaFromStartedAt(null, t1), 0);
  assert.equal(
    computeActiveWorkMsDeltaFromStartedAt({ startedAt: null }, t1),
    0,
  );
  assert.equal(
    computeActiveWorkMsDeltaFromStartedAt(
      { startedAt: "2026-09-19T12:00:00.000Z" },
      t1,
    ),
    2.5 * 60 * 60 * 1000,
  );
  assert.equal(
    computeActiveWorkMsDeltaFromStartedAt(
      { startedAt: "2026-09-19T15:00:00.000Z" },
      t1,
    ),
    0,
    "future startedAt clamped",
  );
  ok("computeActiveWorkMsDeltaFromStartedAt");

  let session = createNightShiftSession({
    sessionId: "ns_p63_smoke",
    sessionStart: "2026-09-19T12:00:00.000Z",
    startingMainCommit: "286fea766768a0599d6b3cd5d73b43e79c7ccf70",
  });
  session = admitCandidate(session, {
    taskId: "NS-P63-SMOKE",
    description: "active work live path",
    problemSignature: "night_shift:p63_smoke",
  }).state;
  const started = startTask(session, {
    taskId: "NS-P63-SMOKE",
    workerId: "nsw_p63",
    nowMs: t0,
  });
  assert.equal(started.ok, true);
  session = started.state!;
  assert.equal(session.activeWorkMs, 0);

  // Backward compatible: omit delta + no accrue flag → 0
  const zeroed = completeTask(session, {
    taskId: "NS-P63-SMOKE",
    workerId: "nsw_p63",
    nowMs: t1,
  });
  assert.equal(zeroed.activeWorkMs, 0);
  ok("completeTask without accrueFromStartedAt keeps zero (compat)");

  // Re-seed running task for live persist path
  session = createNightShiftSession({
    sessionId: "ns_p63_live",
    sessionStart: "2026-09-19T12:00:00.000Z",
    startingMainCommit: "286fea766768a0599d6b3cd5d73b43e79c7ccf70",
  });
  session = admitCandidate(session, {
    taskId: "NS-P63-LIVE",
    description: "persist path",
    problemSignature: "night_shift:p63_live",
  }).state;
  session = startTask(session, {
    taskId: "NS-P63-LIVE",
    workerId: "nsw_p63",
    nowMs: t0,
  }).state!;

  const resolved = resolveCompleteTaskActiveWorkMsDelta(session, {
    taskId: "NS-P63-LIVE",
    accrueFromStartedAt: true,
    nowMs: t1,
  });
  assert.equal(resolved, 2.5 * 60 * 60 * 1000);
  ok("resolveCompleteTaskActiveWorkMsDelta accrues from startedAt");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ns-p63-"));
  const file = path.join(dir, "RICK_NIGHT_SHIFT_SESSION.json");
  const persisted = completeTaskAndPersist({
    filePath: file,
    session,
    taskId: "NS-P63-LIVE",
    workerId: "nsw_p63",
    fingerprintId: "fp-p63-smoke",
    openaiDecision: "APPROVE",
    reviewedDiffHash: "abc",
    finalDiffHash: "abc",
    nowMs: t1,
    continuationStorePath: path.join(dir, "RICK_NIGHT_SHIFT_CONTINUATION.json"),
  });
  assert.equal(persisted.saved, true, persisted.reason);
  assert.equal(persisted.activeWorkMsDelta, 2.5 * 60 * 60 * 1000);
  assert.equal(persisted.session.activeWorkMs, 2.5 * 60 * 60 * 1000);
  assert.equal(
    persisted.session.tasks.find((t) => t.taskId === "NS-P63-LIVE")?.state,
    "DONE",
  );
  const reloaded = loadSessionFile(file);
  assert.ok(reloaded);
  assert.equal(reloaded!.activeWorkMs, 2.5 * 60 * 60 * 1000);
  assert.notEqual(reloaded!.activeWorkMs, 0, "live session must not stay at 0");
  ok("completeTaskAndPersist accrues + durable activeWorkMs > 0");

  // Pipeline accumulator + applyPipelineDoneToSession
  let pipe = createPipelineState();
  assert.equal(pipe.activeWorkMs, 0);
  pipe = accruePipelineActiveWork(pipe, -100);
  assert.equal(pipe.activeWorkMs, 0, "negative ignored");
  for (let i = 0; i < 8; i++) {
    const r = advancePipeline(pipe, {
      decision: "APPROVE",
      reviewedHash: "pipehash",
      tipHash: "pipehash",
      fingerprintId: "fp-pipe-p63",
      activeWorkMsDelta: 15 * 60 * 1000, // 15m per successful advance
    });
    assert.equal(r.ok, true, r.reason);
    pipe = r.state;
    if (pipe.step === "DONE") break;
  }
  assert.equal(pipe.step, "DONE");
  assert.ok(pipe.activeWorkMs > 0, "pipeline accrued active work");
  ok(`pipeline advance accrues activeWorkMs=${pipe.activeWorkMs}`);

  let sess2 = createNightShiftSession({
    sessionId: "ns_p63_pipe",
    sessionStart: "2026-09-19T12:00:00.000Z",
    startingMainCommit: "286fea766768a0599d6b3cd5d73b43e79c7ccf70",
  });
  sess2 = admitCandidate(sess2, {
    taskId: "NS-P63-PIPE",
    description: "pipeline bridge",
    problemSignature: "night_shift:p63_pipe",
  }).state;
  sess2 = startTask(sess2, {
    taskId: "NS-P63-PIPE",
    workerId: "nsw_pipe",
    nowMs: t0,
  }).state!;
  const applied = applyPipelineDoneToSession(sess2, pipe, {
    taskId: "NS-P63-PIPE",
    workerId: "nsw_pipe",
    nowMs: t1,
  });
  assert.equal(applied.ok, true, applied.reason);
  assert.equal(applied.activeWorkMsDelta, pipe.activeWorkMs);
  assert.equal(applied.session.activeWorkMs, pipe.activeWorkMs);
  assert.equal(
    applied.session.tasks.find((t) => t.taskId === "NS-P63-PIPE")?.state,
    "DONE",
  );
  ok("applyPipelineDoneToSession writes pipeline.activeWorkMs into session");

  // Happy path still works and exposes activeWorkMs field
  const happy = runOrdinaryPipelineHappyPath();
  assert.equal(happy.step, "DONE");
  assert.equal(typeof happy.activeWorkMs, "number");
  assert.equal(happy.activeWorkMs, 0, "happy path default no step deltas");
  ok("runOrdinaryPipelineHappyPath includes activeWorkMs");

  // Failure advances do not accrue
  let failPipe = createPipelineState();
  failPipe = advancePipeline(failPipe, { activeWorkMsDelta: 1000 }).state; // IMPLEMENT→TEST
  const failed = advancePipeline(failPipe, {
    failure: "test_fail",
    activeWorkMsDelta: 9999,
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.state.activeWorkMs, 1000, "failure does not accrue delta");
  ok("pipeline failure does not accrue activeWorkMsDelta");

  console.log(`\n=== NS-P63 active-work live path PASS (${passed}) ===`);
}

main();
