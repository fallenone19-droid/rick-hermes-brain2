#!/usr/bin/env npx tsx
/** NS-P39/P40: session/backlog observability sync check. */
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadNightShiftStatus } from "../src/lib/rick-night-shift/status";

const s = loadNightShiftStatus();
assert.equal(s.hourlyPolling, "OFF");
assert.equal(s.walls?.STAGE_605_STATUS, "PARKED_HUMAN");
assert.ok(
  s.parkedHumanTaskIds.includes("NS-P39-001") ||
    s.currentTaskId === "NS-P40-001",
  "session reflects current stack",
);
assert.equal(s.sessionStatus, "PARKED_HUMAN_CONTINUE");
assert.equal(s.currentTaskId, "NS-P40-001");

const backlog = fs.readFileSync(
  "rick/reviews/night-shift/NIGHT_SHIFT_ACTIVE_BACKLOG.md",
  "utf8",
);
assert.match(backlog, /NS-P40/);
assert.match(backlog, /#181/);
assert.match(backlog, /fp-pr-146/);
assert.match(backlog, /NS-P13-001 \| fp-pr-146/);

console.log("ok  session status reflects NS-P40 RUNNING + parked stack");
console.log("ok  ACTIVE_BACKLOG lists through NS-P39 / #181");
console.log("\n=== night-shift session/backlog obs sync PASS ===");
console.log(JSON.stringify({
  sessionStatus: s.sessionStatus,
  currentTaskId: s.currentTaskId,
  queueDepthParkedHuman: s.queueDepthParkedHuman,
}, null, 2));
