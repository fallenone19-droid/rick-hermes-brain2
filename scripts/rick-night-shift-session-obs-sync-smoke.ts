#!/usr/bin/env npx tsx
/** NS-P41: session/backlog observability sync check. */
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadNightShiftStatus } from "../src/lib/rick-night-shift/status";

const s = loadNightShiftStatus();
assert.equal(s.hourlyPolling, "OFF");
assert.equal(s.walls?.STAGE_605_STATUS, "PARKED_HUMAN");
assert.ok(
  s.parkedHumanTaskIds.includes("NS-P40-001") ||
    s.currentTaskId === "NS-P41-001",
  "session reflects current stack",
);
assert.equal(s.sessionStatus, "PARKED_HUMAN_CONTINUE");
assert.equal(s.currentTaskId, "NS-P41-001");
assert.ok(s.queueDepthParkedHuman >= 2, "parked union counts session ids");
assert.ok(s.completedFingerprintCount >= 19);

const backlog = fs.readFileSync(
  "rick/reviews/night-shift/NIGHT_SHIFT_ACTIVE_BACKLOG.md",
  "utf8",
);
assert.match(backlog, /NS-P41/);
assert.match(backlog, /#182/);
assert.match(backlog, /fp-pr-146/);

console.log("ok  session status reflects NS-P41 RUNNING + parked stack");
console.log("ok  ACTIVE_BACKLOG lists through NS-P40 / #182");
console.log("\n=== night-shift session/backlog obs sync PASS ===");
console.log(JSON.stringify({
  sessionStatus: s.sessionStatus,
  currentTaskId: s.currentTaskId,
  queueDepthParkedHuman: s.queueDepthParkedHuman,
  completedFingerprintCount: s.completedFingerprintCount,
}, null, 2));
