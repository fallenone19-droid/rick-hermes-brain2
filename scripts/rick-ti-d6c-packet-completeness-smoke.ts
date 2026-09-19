#!/usr/bin/env npx tsx
/** TI-D6C final human decision packet completeness (read-only). */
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
  "TI_D6C_DECISION_REQUIRED           = YES",
  "fp-pr-158",
  "TI_D3_APPROVED.md",
  "D6C_PRECONDITIONS = PASS",
  "APPROVE_TI_D6C_LIVE_EXECUTION",
  "DEFER_TI_D6C",
  "REJECT_TI_D6C",
  "REQUEST_CHANGES",
  "RECORDS_SCANNED                    = 678",
  "CROSS_TENANT_RISK_FOUND            = NO",
  "Do **not** execute migration",
  "Packet preparation ≠ authorization",
];
for (const needle of required) {
  assert.match(packet, new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  console.log(`ok  packet contains: ${needle}`);
}

assert.match(audit, /TI_D6C_PACKET_COMPLETENESS = PASS/);
assert.match(audit, /IMPLEMENTATION_STARTED     = NO/);
assert.match(audit, /FINAL_DECISION_PACKET      = YES/);
assert.match(audit, /TIP_PR                     = 230 analysis \/ 231 packet/);
console.log("ok  completeness audit stamped PASS / final packet / tip #230+#231");

assert.equal(hrs.STAGE_605_STATUS, "PARKED_HUMAN");
assert.equal(hrs.TI_D6C_HERMES_REPARTITION, "NOT_AUTHORIZED");
assert.equal(hrs.TI_D6C_STATUS ?? "NOT_AUTHORIZED", "NOT_AUTHORIZED");
assert.equal(hrs.TI_D6C_DECISION_REQUIRED, "YES");
assert.equal(hrs.TENANT_ISOLATION_VERIFIED, "NO");
assert.equal(hrs.BUSINESS_OPERATIONS_GATE, "CLOSED");
assert.equal(hrs.HOURLY_POLLING, "OFF");
assert.equal(hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED, "NO");
assert.match(String(hrs.NEXT_ACTION), /Do NOT implement or execute TI-D6C/);
console.log("ok  HUMAN_REVIEW_STATUS Stage 605 walls aligned");

const tip = execSync("git rev-parse origin/main", { encoding: "utf8" }).trim();
const tip12 = tip.slice(0, 12);
const analysisTip = "69da4c3c10d5";
const docsMergeTip = "c779eb1a60e7";
assert.ok(
  audit.includes(tip12) ||
    audit.includes(analysisTip) ||
    audit.includes(docsMergeTip),
  `audit must cite analysis tip or current main tip; tip=${tip12}`,
);
assert.ok(
  packet.includes(tip12) ||
    packet.includes(analysisTip) ||
    packet.includes(docsMergeTip),
  `packet must cite analysis tip or current main tip; tip=${tip12}`,
);
console.log(`ok  packet+audit cite tip (analysis=${analysisTip} current=${tip12})`);

for (const rel of [
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D3_APPROVED.md",
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6A_APPROVED.md",
  "scripts/rick-ti-d6c-final-decision-readonly-dry-run.ts",
]) {
  assert.ok(fs.existsSync(rel), rel);
  console.log(`ok  evidence present: ${rel}`);
}

console.log("\n=== TI-D6C final decision packet completeness (read-only) PASS ===");
console.log("TI_D6C_STATUS = NOT_AUTHORIZED");
console.log("STAGE_605_STATUS = PARKED_HUMAN");
console.log("TI_D6C_DECISION_REQUIRED = YES");
console.log("IMPLEMENTATION_STARTED = NO");
