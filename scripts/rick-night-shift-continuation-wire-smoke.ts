#!/usr/bin/env npx tsx
/**
 * NS-P79: completeTaskAndPersist commits TASK_COMPLETED to continuation store.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  admitCandidate,
  completeTaskAndPersist,
  createNightShiftSession,
  loadContinuationStore,
  persistTaskCompletedContinuation,
  startTask,
} from "../src/lib/rick-night-shift";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ns-p79-"));
  const sessionPath = path.join(dir, "RICK_NIGHT_SHIFT_SESSION.json");
  const storePath = path.join(dir, "RICK_NIGHT_SHIFT_CONTINUATION.json");
  const t0 = Date.parse("2026-09-19T13:30:00.000Z");

  let session = createNightShiftSession({
    startingMainCommit: "deadbeef",
    sessionId: "night-shift__ns-p79-test",
  });
  session = admitCandidate(session, {
    taskId: "NS-P79-SMOKE-001",
    description: "continuation wire smoke",
    problemSignature: "night_shift:ns-p79-smoke",
  }).state;
  session = startTask(session, {
    taskId: "NS-P79-SMOKE-001",
    workerId: "nsw_p79_smoke",
    nowMs: t0,
  }).state;

  // Direct helper
  const direct = persistTaskCompletedContinuation({
    session,
    taskId: "NS-P79-SMOKE-001",
    workerId: "nsw_p79_smoke",
    storePath,
  });
  assert.equal(direct.ok, true, direct.reason);
  assert.equal(direct.duplicate, false);
  assert.ok(direct.eventId);
  const store1 = loadContinuationStore(storePath)!;
  assert.equal(store1.events.length, 1);
  assert.equal(store1.events[0]!.kind, "TASK_COMPLETED");
  ok("persistTaskCompletedContinuation writes TASK_COMPLETED");

  const dup = persistTaskCompletedContinuation({
    session,
    taskId: "NS-P79-SMOKE-001",
    workerId: "nsw_p79_smoke",
    storePath,
  });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.eventId, direct.eventId);
  assert.equal(loadContinuationStore(storePath)!.events.length, 1);
  ok("persistTaskCompletedContinuation idempotent");

  // Live path: completeTaskAndPersist
  const storePath2 = path.join(dir, "cont2.json");
  const persisted = completeTaskAndPersist({
    filePath: sessionPath,
    session,
    taskId: "NS-P79-SMOKE-001",
    workerId: "nsw_p79_smoke",
    activeWorkMsDelta: 2500,
    nowMs: t0 + 2500,
    continuationStorePath: storePath2,
  });
  assert.equal(persisted.saved, true);
  assert.ok(persisted.continuationEventId);
  assert.equal(persisted.continuationCommitReason, "committed");
  const store2 = loadContinuationStore(storePath2)!;
  assert.equal(store2.events[0]!.kind, "TASK_COMPLETED");
  assert.equal(store2.events[0]!.taskId, "NS-P79-SMOKE-001");
  assert.equal(store2.armedMechanism, null);
  ok("completeTaskAndPersist commits continuation; does not arm trigger");

  // skipContinuationCommit
  session = createNightShiftSession({
    startingMainCommit: "deadbeef",
    sessionId: "night-shift__ns-p79-test-skip",
  });
  session = admitCandidate(session, {
    taskId: "NS-P79-SMOKE-002",
    description: "skip",
    problemSignature: "night_shift:ns-p79-smoke-2",
  }).state;
  session = startTask(session, {
    taskId: "NS-P79-SMOKE-002",
    workerId: "nsw_p79_smoke2",
    nowMs: t0,
  }).state;
  const skipped = completeTaskAndPersist({
    filePath: path.join(dir, "sess2.json"),
    session,
    taskId: "NS-P79-SMOKE-002",
    workerId: "nsw_p79_smoke2",
    activeWorkMsDelta: 100,
    skipContinuationCommit: true,
    continuationStorePath: path.join(dir, "should-not-exist.json"),
  });
  assert.equal(skipped.continuationEventId, null);
  assert.equal(skipped.continuationCommitReason, null);
  assert.equal(fs.existsSync(path.join(dir, "should-not-exist.json")), false);
  ok("skipContinuationCommit leaves store untouched");

  console.log(`\n=== night-shift continuation wire smoke PASS (${passed}) ===`);
  console.log("NS_P79_CONTINUATION_WIRE = PASS");
  console.log("HOURLY_POLLING = OFF");
  console.log("STAGE_605_STATUS = PARKED_HUMAN");
  console.log("TIMER_ARMED = NO (commit only; no arm)");
}

main();
