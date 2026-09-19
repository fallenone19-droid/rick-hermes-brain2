#!/usr/bin/env npx tsx
/** NS-P46/P72: TI-D6C human decision packet completeness (read-only). */
import assert from "node:assert/strict";
import fs from "node:fs";
import { execSync } from "node:child_process";

const packet = fs.readFileSync(
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6C_HUMAN_DECISION_PACKET.md",
  "utf8",
);
const audit = fs.readFileSync(
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6C_PACKET_COMPLETENESS_AUDIT.md",
  "utf8",
);
const hrs = JSON.parse(
  fs.readFileSync(
    "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json",
    "utf8",
  ),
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
  "NS-P72",
];
for (const needle of required) {
  assert.match(packet, new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  console.log(`ok  packet contains: ${needle}`);
}

assert.match(audit, /TI_D6C_PACKET_COMPLETENESS = PASS/);
assert.match(audit, /IMPLEMENTATION_STARTED     = NO/);
assert.match(audit, /NS-P72/);
assert.match(audit, /TIP_PR                     = 214/);
console.log("ok  completeness audit stamped PASS / no implementation / tip #214");

assert.equal(hrs.STAGE_605_STATUS, "PARKED_HUMAN");
assert.equal(hrs.TI_D6C_HERMES_REPARTITION, "NOT_AUTHORIZED");
assert.equal(hrs.TI_D6C_STATUS ?? "NOT_AUTHORIZED", "NOT_AUTHORIZED");
assert.equal(hrs.TENANT_ISOLATION_VERIFIED, "NO");
assert.equal(hrs.BUSINESS_OPERATIONS_GATE, "CLOSED");
assert.equal(hrs.HOURLY_POLLING, "OFF");
assert.doesNotMatch(String(hrs.NEXT_ACTION), /merge PR #159/i);
assert.match(String(hrs.NEXT_ACTION), /Do NOT implement TI-D6C/);
console.log("ok  HUMAN_REVIEW_STATUS Stage 605 walls aligned (no #159 wait)");

const tip = execSync("git rev-parse origin/main", { encoding: "utf8" }).trim();
assert.match(audit, new RegExp(tip.slice(0, 12)));
console.log(`ok  audit cites tip ${tip.slice(0, 12)}`);

for (const rel of [
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D3_APPROVED.md",
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6A_APPROVED.md",
]) {
  assert.ok(fs.existsSync(rel), rel);
  console.log(`ok  evidence present: ${rel}`);
}

console.log("\n=== TI-D6C packet completeness (read-only) PASS ===");
console.log("NS_P72_STAGE_605_READONLY_PREP = PASS");
console.log("TI_D6C_STATUS = NOT_AUTHORIZED");
console.log("STAGE_605_STATUS = PARKED_HUMAN");
console.log("IMPLEMENTATION_STARTED = NO");
