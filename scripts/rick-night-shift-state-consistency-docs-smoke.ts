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
assert.ok(range[1]! >= 225, `completedPrRange hi ${range[1]} must be >= 225`);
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
assert.doesNotMatch(audit, /#221[–-]#224 may lag/);
assert.match(audit, /catch-up complete|#221[–-]#224 DONE/);
console.log("ok  state consistency audit matches live range + walls intact");

// Runbook: capability vs currently-armed (no stale NS-P71 / NONE language)
assert.match(runbook, /PROCESS_RESTART_CAPABILITY/);
assert.match(runbook, /cursor_subscribe_timer/);
assert.match(runbook, /DEFAULT_TIMER_ARMED_STATE/);
assert.match(runbook, /NIGHT_SHIFT_TIMER_ARMED \(current\)/);
assert.match(runbook, /ACTIVE_WORK_MS <= SESSION_WALL_CLOCK_MS/);
assert.match(runbook, /interval-union/);
assert.match(runbook, /\*\*union, not sum\*\*/);
assert.match(runbook, /fabricated|Fabricated/);
assert.match(runbook, /double-count/);
assert.match(runbook, /completedPrRange.*\[129,312\]|currently `\[129,312\]`/);
assert.doesNotMatch(
  runbook,
  /PROCESS_RESTART_TRIGGER =\s*\n\s*NONE/,
);
assert.doesNotMatch(
  runbook,
  /until PROCESS_RESTART_TRIGGER is implemented and armed/,
);
assert.doesNotMatch(runbook, /Fingerprints `#221`[–-]`#224` may lag/);
assert.doesNotMatch(
  runbook,
  /Without a real PROCESS_RESTART_TRIGGER, `NIGHT_SHIFT_READY_FOR_UNATTENDED_10H_RUN = NO`/,
);
console.log("ok  runbook PROCESS_RESTART capability vs armed + accounting + fingerprints");

const st = JSON.parse(
  fs.readFileSync("rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json", "utf8"),
);
assert.equal(typeof st.LAST_MAIN_HEAD, "string");
assert.ok(st.LAST_MAIN_HEAD.length >= 7);
assert.equal(st.HOURLY_POLLING, "OFF");
assert.equal(st.STAGE_605_STATUS, "COMPLETE");
assert.equal(st.TENANT_ISOLATION_VERIFIED, "YES");
// Historical D6C/D/E completion may be PASS; further sensitive expansion remains gated.
assert.ok(
  st.TI_D6C_STATUS === "NOT_AUTHORIZED" || st.TI_D6C_STATUS === "PASS",
  `TI_D6C_STATUS=${st.TI_D6C_STATUS}`,
);
assert.equal(st.BUSINESS_OPERATIONS_GATE, "CLOSED");
assert.equal(st.MULTI_AGENT_SYSTEM_COMPLETION_STARTED, "NO");
// Live acceptance may set NIGHT_SHIFT_ACTIVE=YES under explicit Michael session auth.
assert.ok(
  st.NIGHT_SHIFT_ACTIVE === "NO" || st.NIGHT_SHIFT_ACTIVE === "YES",
  `NIGHT_SHIFT_ACTIVE=${st.NIGHT_SHIFT_ACTIVE}`,
);
if (st.NIGHT_SHIFT_ACTIVE === "YES") {
  assert.equal(st.HOURLY_POLLING, "OFF");
  assert.ok(
    st.NIGHT_SHIFT_SESSION_AUTH === "APPROVE_REAL_NIGHT_SHIFT_ACCEPTANCE_SESSION" ||
      st.NIGHT_SHIFT_SESSION_AUTHORIZED === "YES",
    "ACTIVE session requires explicit session auth stamp",
  );
}
assert.equal(st.STAGE_1_STATUS, "PASS");
assert.equal(st.NIGHT_SHIFT_DURABLE_CANON_CURRENT, "YES");
assert.equal(st.STALE_STAGE605_QUEUE_ITEMS_ACTIVE, "NO");
assert.equal(st.STAGE1_CLOSEOUT_REFLECTED_IN_NIGHT_SHIFT, "YES");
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
console.log("STAGE_605_STATUS = COMPLETE");
console.log("TENANT_ISOLATION_VERIFIED = YES");
