#!/usr/bin/env npx tsx
/** NS-P32: runbook reflects implemented recovery APIs. */
import assert from "node:assert/strict";
import fs from "node:fs";

const md = fs.readFileSync(
  "rick/reviews/night-shift/NIGHT_SHIFT_RUNBOOK.md",
  "utf8",
);
const required = [
  "nightShiftDiscoveryDisposition",
  "reloadSessionAndReclaim",
  "resumePipelineAfterRepair",
  "applyFailureFixtureToSession",
  "failure-session-recovery.ts",
  "ACTIVE → EXPIRED → RECLAIMED",
  "duplicate_event_ignored",
  "evaluateSpawnGateWithLeases",
  "reclaim_before_admit",
  "bridgePipelineFailureToSession",
  "mapPipelineFailureToFixtureKind",
  "MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO",
  "HOURLY_POLLING = OFF",
];
for (const needle of required) {
  assert.match(md, new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  console.log(`ok  runbook contains: ${needle}`);
}
console.log("\n=== night-shift runbook recovery docs smoke PASS ===");
