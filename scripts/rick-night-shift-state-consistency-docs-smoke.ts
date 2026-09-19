#!/usr/bin/env npx tsx
/**
 * NS-P70: state consistency audit + smokes bind to live registry/STATE
 * (no stale hardcoded completedPrRange / tip-stack asserts).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { COMPLETED_FINGERPRINT_REGISTRY } from "../src/lib/rick-night-shift/completed-fingerprints";
import { loadNightShiftStatus } from "../src/lib/rick-night-shift/status";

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

const range = COMPLETED_FINGERPRINT_REGISTRY.completedPrRange;
assert.ok(Array.isArray(range) && range.length === 2);
assert.equal(range[0], 129);
assert.ok(range[1]! >= 220, `completedPrRange hi ${range[1]} must be >= 220`);
const fpCount = COMPLETED_FINGERPRINT_REGISTRY.fingerprints.length;
assert.ok(fpCount >= 75, `fingerprint count ${fpCount}`);
console.log(`ok  live registry completedPrRange=[${range[0]},${range[1]}] count=${fpCount}`);

const audit = fs.readFileSync(
  "rick/reviews/night-shift/NIGHT_SHIFT_STATE_CONSISTENCY_AUDIT.md",
  "utf8",
);
assert.match(audit, /STATE_CONSISTENCY = PASS/);
assert.match(audit, new RegExp(`completedPrRange=\\[${range[0]},${range[1]}\\]`));
assert.match(audit, /PARKED_HUMAN/);
assert.match(audit, /NOT_AUTHORIZED/);
assert.match(audit, /TI-D6C marked READY — not present/);
assert.match(audit, /TI-D6C\/D\/E \| NOT_AUTHORIZED/);
assert.doesNotMatch(audit, /completedPrRange=\[129,158\]/);
assert.match(audit, /LAST_MAIN_HEAD/);
assert.match(audit, /TIP_STACK_PR/);
console.log("ok  state consistency audit matches live range + walls intact");

const st = JSON.parse(
  fs.readFileSync("rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json", "utf8"),
);
assert.equal(typeof st.LAST_MAIN_HEAD, "string");
assert.ok(st.LAST_MAIN_HEAD.length >= 7);
assert.equal(st.HOURLY_POLLING, "OFF");
assert.equal(st.STAGE_605_STATUS, "PARKED_HUMAN");
assert.equal(st.TI_D6C_STATUS, "NOT_AUTHORIZED");
assert.equal(st.BUSINESS_OPERATIONS_GATE, "CLOSED");
assert.equal(st.MULTI_AGENT_SYSTEM_COMPLETION_STARTED, "NO");
if (st.TIP_STACK_PR != null) {
  assert.equal(typeof st.TIP_STACK_PR, "number");
  assert.ok(st.TIP_STACK_PR >= 161);
}
console.log(
  `ok  STATE tip LAST_MAIN_HEAD=${String(st.LAST_MAIN_HEAD).slice(0, 8)} TIP_STACK_PR=${st.TIP_STACK_PR}`,
);

const snap = loadNightShiftStatus();
assert.deepEqual(snap.completedPrRange, range);
assert.equal(snap.hourlyPolling, "OFF");
console.log("ok  loadNightShiftStatus completedPrRange == registry");

const mirrorRick = JSON.parse(
  fs.readFileSync(
    "rick/reviews/night-shift/NIGHT_SHIFT_COMPLETED_FINGERPRINTS.mirror.json",
    "utf8",
  ),
);
const mirrorHermes = JSON.parse(
  fs.readFileSync(
    ".hermes/development/night-shift/NIGHT_SHIFT_COMPLETED_FINGERPRINTS.json",
    "utf8",
  ),
);
assert.deepEqual(mirrorRick.completedPrRange, range);
assert.deepEqual(mirrorHermes.completedPrRange, range);
assert.equal(mirrorRick.fingerprints.length, fpCount);
assert.equal(mirrorHermes.fingerprints.length, fpCount);
console.log("ok  fingerprint mirrors aligned with registry");

console.log("\n=== night-shift state consistency docs smoke PASS ===");
console.log("NS_P70_STATE_CONSISTENCY = PASS");
console.log(`COMPLETED_PR_RANGE = [${range[0]},${range[1]}]`);
console.log("HOURLY_POLLING = OFF");
console.log("STAGE_605_STATUS = PARKED_HUMAN");
