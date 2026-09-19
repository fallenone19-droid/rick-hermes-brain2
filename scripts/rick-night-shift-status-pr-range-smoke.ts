#!/usr/bin/env npx tsx
/**
 * NS-P52: status exposes completedPrRange; recordActiveWorkMs accrues; runbook docs.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  createNightShiftSession,
  recordActiveWorkMs,
  COMPLETED_FINGERPRINT_REGISTRY,
} from "../src/lib/rick-night-shift";
import {
  buildStatusFromSession,
  loadNightShiftStatus,
} from "../src/lib/rick-night-shift/status";

const range = COMPLETED_FINGERPRINT_REGISTRY.completedPrRange;
assert.ok(range);
assert.equal(range[0], 129);
assert.ok(range[1]! >= 213);
console.log(`ok  registry completedPrRange=[${range[0]},${range[1]}]`);

let session = createNightShiftSession({
  sessionId: "night-shift__ns-p52-test",
  sessionStart: "2026-09-18T23:00:00.000Z",
  startingMainCommit: "deadbeef",
});
assert.equal(session.activeWorkMs, 0);
session = recordActiveWorkMs(session, 1500);
assert.equal(session.activeWorkMs, 1500);
session = recordActiveWorkMs(session, -10);
assert.equal(session.activeWorkMs, 1500, "negative delta ignored");
session = recordActiveWorkMs(session, Number.NaN);
assert.equal(session.activeWorkMs, 1500, "NaN ignored");
console.log("ok  recordActiveWorkMs accrues / ignores bad deltas");

const snap = buildStatusFromSession(session);
assert.deepEqual(snap.completedPrRange, range);
assert.equal(snap.activeWorkMs, 1500);
console.log("ok  buildStatusFromSession exposes completedPrRange + activeWorkMs");

const disk = loadNightShiftStatus();
assert.deepEqual(disk.completedPrRange, range);
assert.ok(disk.completedFingerprintCount >= 69);
console.log("ok  loadNightShiftStatus completedPrRange from registry");

const runbook = fs.readFileSync(
  "rick/reviews/night-shift/NIGHT_SHIFT_RUNBOOK.md",
  "utf8",
);
assert.match(runbook, /completedPrRange/);
assert.match(runbook, /vault_propose_write/);
assert.match(runbook, /recordActiveWorkMs/);
assert.match(runbook, new RegExp(`\\[${range[0]},${range[1]}\\]`));
console.log("ok  runbook documents range + vault_propose_write + recordActiveWorkMs");

console.log("\n=== NS-P52 status/range/activeWork PASS ===");
