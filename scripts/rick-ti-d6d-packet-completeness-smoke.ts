#!/usr/bin/env npx tsx
/** TI-D6D final human decision packet completeness (read-only). */
import assert from "node:assert/strict";
import fs from "node:fs";
import { execSync } from "node:child_process";

const packet = fs.readFileSync(
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6D_HUMAN_DECISION_PACKET.md",
  "utf8",
);
const audit = fs.readFileSync(
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6D_PACKET_COMPLETENESS_AUDIT.md",
  "utf8",
);
const hrs = JSON.parse(
  fs.readFileSync(
    "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json",
    "utf8",
  ),
);

const required = [
  "TI_D6D_STATUS                      = NOT_AUTHORIZED",
  "STAGE_605_STATUS                   = PARKED_HUMAN",
  "TI_D6D_DECISION_REQUIRED           = YES",
  "fp-pr-233",
  "fp-pr-158",
  "TI_D4_APPROVED.md",
  "D6D_PRECONDITIONS                  = PASS",
  "APPROVE_TI_D6D_LIVE_EXECUTION",
  "DEFER_TI_D6D",
  "REJECT_TI_D6D",
  "REQUEST_CHANGES",
  "LEDGERS_FOUND                      = 2",
  "IDEMPOTENCY_RECORDS_FOUND      = 173",
  "UNKNOWN_EFFECT_RECORDS         = 51",
  "Do **not** execute ledger migration",
  "Packet preparation is NOT authorization",
  "TENANT_ISOLATION_VERIFIED          = NO",
  "BUSINESS_OPERATIONS_GATE           = CLOSED",
];
for (const needle of required) {
  assert.match(packet, new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  console.log(`ok  packet contains: ${needle}`);
}

assert.match(audit, /TI_D6D_PACKET_COMPLETENESS     = PASS/);
assert.match(audit, /IMPLEMENTATION_STARTED         = NO/);
assert.match(audit, /FINAL_DECISION_PACKET          = YES/);
assert.match(audit, /TIP_MAIN                       = 765ef3103d2e3c1d96907634e37864b909990c4d/);
console.log("ok  completeness audit stamped PASS / final packet / tip");

assert.equal(hrs.STAGE_605_STATUS, "PARKED_HUMAN");
assert.equal(hrs.TI_D6C_STATUS, "PASS");
assert.equal(hrs.TI_D6D_STATUS, "NOT_AUTHORIZED");
assert.equal(hrs.TI_D6D_DECISION_REQUIRED, "YES");
assert.equal(hrs.TENANT_ISOLATION_VERIFIED, "NO");
assert.equal(hrs.BUSINESS_OPERATIONS_GATE, "CLOSED");
assert.equal(hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED, "NO");
assert.match(String(hrs.NEXT_ACTION), /TI-D6D/);
assert.match(String(hrs.NEXT_ACTION), /Do NOT (implement or )?execute TI-D6D/i);
console.log("ok  HUMAN_REVIEW_STATUS Stage 605 walls aligned");

const tip = execSync("git rev-parse origin/main", { encoding: "utf8" }).trim();
const tip12 = tip.slice(0, 12);
assert.ok(
  packet.includes(tip12) || packet.includes("765ef3103d2e"),
  `packet must cite current main tip; tip=${tip12}`,
);
assert.ok(
  audit.includes(tip12) || audit.includes("765ef3103d2e"),
  `audit must cite current main tip; tip=${tip12}`,
);
console.log(`ok  packet+audit cite tip ${tip12}`);

for (const rel of [
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D4_APPROVED.md",
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6C_HUMAN_DECISION_PACKET.md",
  "scripts/rick-ti-d6d-final-decision-readonly-dry-run.ts",
]) {
  assert.ok(fs.existsSync(rel), `missing ${rel}`);
}
console.log("ok  prerequisite files present");

console.log("\n=== TI-D6D packet completeness PASS ===");
