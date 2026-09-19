#!/usr/bin/env npx tsx
/**
 * NS-P52: status exposes completedPrRange; recordActiveWorkMs rejects fabricated
 * deltas (interval-union accounting); runbook docs.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  admitCandidate,
  completeTask,
  createNightShiftSession,
  recordActiveWorkMs,
  startTask,
  COMPLETED_FINGERPRINT_REGISTRY,
} from "../src/lib/rick-night-shift";
import {
  buildStatusFromSession,
  loadNightShiftStatus,
} from "../src/lib/rick-night-shift/status";

const range = COMPLETED_FINGERPRINT_REGISTRY.completedPrRange;
assert.ok(range);
assert.equal(range[0], 129);
assert.ok(range[1]! >= 219);
console.log(`ok  registry completedPrRange=[${range[0]},${range[1]}]`);

const t0 = Date.parse("2026-09-18T23:00:00.000Z");
let session = createNightShiftSession({
  sessionId: "night-shift__ns-p52-test",
  sessionStart: "2026-09-18T23:00:00.000Z",
  startingMainCommit: "deadbeef",
});
assert.equal(session.activeWorkMs, 0);
// Fabricated numeric deltas are rejected
session = recordActiveWorkMs(session, 1500);
assert.equal(session.activeWorkMs, 0, "fabricated recordActiveWorkMs rejected");
session = recordActiveWorkMs(session, -10);
assert.equal(session.activeWorkMs, 0, "negative ignored");
session = recordActiveWorkMs(session, Number.NaN);
assert.equal(session.activeWorkMs, 0, "NaN ignored");
console.log("ok  recordActiveWorkMs rejects fabricated deltas");

// Real accrual via start/complete timestamps
session = admitCandidate(session, {
  taskId: "NS-P52-T",
  description: "p52",
  problemSignature: "night_shift:p52",
}).state;
session = startTask(session, {
  taskId: "NS-P52-T",
  workerId: "w52",
  nowMs: t0,
}).state!;
session = completeTask(session, {
  taskId: "NS-P52-T",
  workerId: "w52",
  nowMs: t0 + 1500,
});
assert.equal(session.activeWorkMs, 1500);
console.log("ok  interval-union accrues real elapsed 1500ms");

const snap = buildStatusFromSession(session);
assert.deepEqual(snap.completedPrRange, range);
assert.equal(snap.activeWorkMs, 1500);
console.log("ok  buildStatusFromSession exposes completedPrRange + activeWorkMs");

const disk = loadNightShiftStatus();
assert.deepEqual(disk.completedPrRange, range);
assert.ok(disk.completedFingerprintCount >= 75);
console.log("ok  loadNightShiftStatus completedPrRange from registry");

const runbook = fs.readFileSync(
  "rick/reviews/night-shift/NIGHT_SHIFT_RUNBOOK.md",
  "utf8",
);
assert.match(runbook, /completedPrRange/);
assert.match(runbook, /recordActiveWorkMs|interval-union|activeWorkMs/);
console.log("ok  runbook documents range + active work accrual");

console.log("\n=== status-pr-range smoke PASS ===");
