#!/usr/bin/env npx tsx
/** NS-P46: TI-D6C human decision packet completeness (read-only). */
import assert from "node:assert/strict";
import fs from "node:fs";

const packet = fs.readFileSync(
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6C_HUMAN_DECISION_PACKET.md",
  "utf8",
);
const audit = fs.readFileSync(
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6C_PACKET_COMPLETENESS_AUDIT.md",
  "utf8",
);

const required = [
  "TI_D6C_STATUS                      = NOT_AUTHORIZED",
  "STAGE_605_STATUS                   = PARKED_HUMAN",
  "fp-pr-158",
  "TI_D3_APPROVED.md",
  "TI_D6A_APPROVED.md",
  "Prepared test plan",
  "Prepared rollback plan",
  "Risk analysis",
  "APPROVE_TI_D6C_HERMES_REPARTITION_ONLY",
  "Do **not** implement TI-D6C",
];
for (const needle of required) {
  assert.match(packet, new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  console.log(`ok  packet contains: ${needle}`);
}

assert.match(audit, /TI_D6C_PACKET_COMPLETENESS = PASS/);
assert.match(audit, /IMPLEMENTATION_STARTED     = NO/);
assert.match(audit, /NS-P46/);
console.log("ok  completeness audit stamped PASS / no implementation");

// Prerequisite evidence files exist
for (const rel of [
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D3_APPROVED.md",
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6A_APPROVED.md",
]) {
  assert.ok(fs.existsSync(rel), rel);
  console.log(`ok  evidence present: ${rel}`);
}

console.log("\n=== TI-D6C packet completeness (read-only) PASS ===");
console.log("TI_D6C_STATUS = NOT_AUTHORIZED");
console.log("STAGE_605_STATUS = PARKED_HUMAN");
console.log("IMPLEMENTATION_STARTED = NO");
