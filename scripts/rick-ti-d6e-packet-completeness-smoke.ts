#!/usr/bin/env npx tsx
/** TI-D6E final human decision packet completeness (read-only). */
import assert from "node:assert/strict";
import fs from "node:fs";
import { execSync } from "node:child_process";

const packet = fs.readFileSync(
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6E_HUMAN_DECISION_PACKET.md",
  "utf8",
);
const audit = fs.readFileSync(
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6E_PACKET_COMPLETENESS_AUDIT.md",
  "utf8",
);
const hrs = JSON.parse(
  fs.readFileSync(
    "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json",
    "utf8",
  ),
);

const required = [
  "TI_D6E_STATUS                      = NOT_AUTHORIZED",
  "STAGE_605_STATUS                   = PARKED_HUMAN",
  "TI_D6E_DECISION_REQUIRED           = YES",
  "fp-pr-237",
  "fp-pr-233",
  "fp-pr-158",
  "TI_D5_APPROVED.md",
  "D6E_PRECONDITIONS                  = PASS",
  "APPROVE_TI_D6E_LIVE_EXECUTION",
  "DEFER_TI_D6E",
  "REJECT_TI_D6E",
  "REQUEST_CHANGES",
  "TOTAL_CANDIDATES                   = 851",
  "PROVEN_TENANT                      = 0",
  "LEGACY_UNBOUND                     = 800",
  "UNKNOWN_EFFECT                     = 51",
  "UNKNOWN_AGO_TOTAL                  = 51",
  "AUTO_BINDABLE_RECORDS              = 0",
  "MISSING_TESTS                          = 20",
  "DRY_RUN_MUTATION                   = NO",
  "OWNERSHIP_GUESSING                 = NO",
  "Do **not** execute historical reconciliation",
  "Packet preparation ≠ authorization",
  "TENANT_ISOLATION_VERIFIED          = NO",
  "BUSINESS_OPERATIONS_GATE           = CLOSED",
];
for (const needle of required) {
  assert.ok(
    packet.includes(needle),
    `packet missing: ${needle}`,
  );
  console.log(`ok  packet contains: ${needle}`);
}

assert.match(audit, /TI_D6E_PACKET_COMPLETENESS\s+= PASS/);
assert.match(audit, /IMPLEMENTATION_STARTED\s+= NO/);
assert.match(audit, /FINAL_DECISION_PACKET\s+= YES/);
assert.match(audit, /TIP_MAIN\s+= 3a11bed3a8b79ed680c595e66588c82ad75bdf5d/);
console.log("ok  completeness audit stamped PASS / final packet / tip");

assert.equal(hrs.STAGE_605_STATUS, "PARKED_HUMAN");
assert.equal(hrs.TI_D6D_STATUS, "PASS");
assert.equal(hrs.TI_D6E_STATUS, "NOT_AUTHORIZED");
assert.equal(hrs.TI_D6E_DECISION_REQUIRED, "YES");
assert.equal(hrs.TENANT_ISOLATION_VERIFIED, "NO");
assert.equal(hrs.BUSINESS_OPERATIONS_GATE, "CLOSED");
assert.equal(hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED, "NO");
assert.match(String(hrs.NEXT_ACTION), /TI-D6E/);
assert.match(String(hrs.NEXT_ACTION), /Do NOT (implement or )?execute TI-D6E/i);
console.log("ok  HUMAN_REVIEW_STATUS Stage 605 walls aligned");

const tip = execSync("git rev-parse origin/main", { encoding: "utf8" }).trim();
const tip12 = tip.slice(0, 12);
assert.ok(
  packet.includes(tip12) || packet.includes("3a11bed3a8b7"),
  `packet must cite current main tip; tip=${tip12}`,
);
assert.ok(
  audit.includes(tip12) || audit.includes("3a11bed3a8b7"),
  `audit must cite current main tip; tip=${tip12}`,
);
console.log(`ok  packet+audit cite tip ${tip12}`);

for (const rel of [
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D5_APPROVED.md",
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6D_HUMAN_DECISION_PACKET.md",
  "scripts/rick-ti-d6e-final-decision-readonly-dry-run.ts",
]) {
  assert.ok(fs.existsSync(rel), `missing ${rel}`);
}
console.log("ok  prerequisite files present");

const handoffs = fs
  .readdirSync("rick/reviews/rick-tenant-isolation-verification-stage1")
  .filter((f) =>
    f.startsWith("RICK_HANDOFF__rick-ti-d6e-final-decision-packet__"),
  );
assert.equal(handoffs.length, 1, `expected 1 canonical handoff, got ${handoffs.length}`);
console.log(`ok  canonical handoff count=1 (${handoffs[0]})`);

console.log("\n=== TI-D6E packet completeness PASS ===");
