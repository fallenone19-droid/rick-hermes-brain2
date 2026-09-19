#!/usr/bin/env npx tsx
/** NS-P55: runbook perf baseline + state consistency audit reflect current tip. */
import assert from "node:assert/strict";
import fs from "node:fs";

const runbook = fs.readFileSync(
  "rick/reviews/night-shift/NIGHT_SHIFT_RUNBOOK.md",
  "utf8",
);
assert.match(runbook, /## Performance baseline \(Phase 9\)/);
assert.match(runbook, /NIGHT_SHIFT_PERF_BASELINE\.json/);
assert.match(runbook, /capturePerfBaseline/);
assert.match(runbook, /comparePerfBaseline/);
assert.match(runbook, /smoke:rick-night-shift-perf-baseline/);
console.log("ok  runbook documents perf baseline");

assert.ok(
  fs.existsSync("rick/reviews/night-shift/NIGHT_SHIFT_PERF_BASELINE.json"),
);
const baseline = JSON.parse(
  fs.readFileSync(
    "rick/reviews/night-shift/NIGHT_SHIFT_PERF_BASELINE.json",
    "utf8",
  ),
);
assert.equal(baseline.schema, "rick.night-shift.perf-baseline.v1");
console.log("ok  durable perf baseline present");

const audit = fs.readFileSync(
  "rick/reviews/night-shift/NIGHT_SHIFT_STATE_CONSISTENCY_AUDIT.md",
  "utf8",
);
assert.match(audit, /completedPrRange=\[129,158\]/);
assert.match(audit, /STATE_CONSISTENCY = PASS/);
assert.match(audit, /#161/);
assert.match(audit, /PARKED_HUMAN/);
assert.match(audit, /NOT_AUTHORIZED/);
assert.match(audit, /TI-D6C marked READY — not present/);
assert.match(audit, /TI-D6C\/D\/E \| NOT_AUTHORIZED/);
console.log("ok  state consistency audit current + walls intact");

console.log("\n=== night-shift state consistency docs smoke PASS ===");
