#!/usr/bin/env npx tsx
/** NS-P56/P70: status/CC expose tipStackPr + mergeStackParked from STATE.json (null-safe). */
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadNightShiftStatus } from "../src/lib/rick-night-shift/status";

const st = JSON.parse(
  fs.readFileSync("rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json", "utf8"),
);
assert.ok(
  st.TIP_STACK_PR === null || typeof st.TIP_STACK_PR === "number",
  "TIP_STACK_PR number|null",
);
assert.ok(
  st.TIP_STACK_HEAD === null || typeof st.TIP_STACK_HEAD === "string",
  "TIP_STACK_HEAD string|null",
);
assert.ok(
  st.MERGE_STACK_PARKED === null || typeof st.MERGE_STACK_PARKED === "string",
  "MERGE_STACK_PARKED string|null",
);

const snap = loadNightShiftStatus();
assert.equal(snap.tipStackPr, st.TIP_STACK_PR);
assert.equal(snap.tipStackHead, st.TIP_STACK_HEAD);
assert.equal(snap.mergeStackParked, st.MERGE_STACK_PARKED);
if (snap.tipStackPr != null) {
  assert.ok(snap.tipStackPr >= 161);
}
console.log(
  `ok  tipStackPr=${snap.tipStackPr} head=${String(snap.tipStackHead).slice(0, 8)} parked=${snap.mergeStackParked}`,
);

const runbook = fs.readFileSync(
  "rick/reviews/night-shift/NIGHT_SHIFT_RUNBOOK.md",
  "utf8",
);
assert.match(runbook, /tipStackPr/);
assert.match(runbook, /mergeStackParked/);
console.log("ok  runbook documents tip-stack observability fields");

console.log("\n=== night-shift status tip-stack smoke PASS ===");
