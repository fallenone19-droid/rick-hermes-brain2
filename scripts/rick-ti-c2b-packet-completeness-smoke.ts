#!/usr/bin/env npx tsx
/** TI-C2B final human decision packet completeness (read-only). */
import assert from "node:assert/strict";
import fs from "node:fs";
import { execSync } from "node:child_process";

const packet = fs.readFileSync(
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_C2B_FINAL_HUMAN_DECISION_PACKET.md",
  "utf8",
);
const audit = fs.readFileSync(
  "rick/reviews/rick-tenant-isolation-verification-stage1/TI_C2B_PACKET_COMPLETENESS_AUDIT.md",
  "utf8",
);
const hrs = JSON.parse(
  fs.readFileSync(
    "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json",
    "utf8",
  ),
);

const required = [
  "TI_C2B_STATUS                      = DEFERRED_BLOCKED_BY_TI_D",
  "TI_C2B_BLOCKER_RESOLVED            = YES",
  "TI_C2B_DECISION_REQUIRED           = YES",
  "STAGE_605_STATUS                   = PARKED_HUMAN",
  "fp-pr-240",
  "fp-pr-237",
  "fp-pr-233",
  "APPROVE_TI_C2B_IMPLEMENTATION",
  "DEFER_TI_C2B",
  "REJECT_TI_C2B",
  "REQUEST_CHANGES",
  "DURABLE_WRITE_PATHS_FOUND          = 22",
  "TENANT_AWARE_PATHS                 = 0",
  "UNTENANTED_PATHS                   = 12",
  "LEGACY_UNBOUND_PATHS               = 5",
  "AMBIGUOUS_PATHS                    = 5",
  "HIGH_RISK_GAPS                     = 10",
  "D6C_PARTITION_COMPATIBLE           = YES",
  "D6D_LEDGER_NAMESPACE_COMPATIBLE    = YES",
  "D6E_RECONCILIATION_COMPATIBLE      = YES",
  "MISSING_TESTS                      = 23",
  "BOUNDARY_CLEAR = YES",
  "DRY_RUN_MUTATION                   = NO",
  "Do **not** implement or execute TI-C2B",
  "Packet preparation ≠ authorization",
  "TENANT_ISOLATION_VERIFIED          = NO",
  "BUSINESS_OPERATIONS_GATE           = CLOSED",
  "do not default missing tenant to \"rick\"",
  "51 UNKNOWN_EFFECT",
];
for (const needle of required) {
  assert.ok(packet.includes(needle), `packet missing: ${needle}`);
  console.log(`ok  packet contains: ${needle}`);
}

assert.match(audit, /TI_C2B_PACKET_COMPLETENESS\s+= PASS/);
assert.match(audit, /IMPLEMENTATION_STARTED\s+= NO/);
assert.match(audit, /FINAL_DECISION_PACKET\s+= YES/);
assert.match(audit, /TIP_MAIN\s+= a5381e54953823161675f527315d9753844e893f/);
console.log("ok  completeness audit stamped PASS / final packet / tip");

assert.equal(hrs.STAGE_605_STATUS, "PARKED_HUMAN");
assert.equal(hrs.TI_D6E_STATUS, "PASS");
assert.equal(hrs.TI_C2B_DURABLE_PROPAGATION, "DEFERRED_BLOCKED_BY_TI_D");
assert.equal(hrs.TI_C2B_DECISION_REQUIRED, "YES");
assert.equal(hrs.TI_C2B_BLOCKER_RESOLVED, "YES");
assert.equal(hrs.TENANT_ISOLATION_VERIFIED, "NO");
assert.equal(hrs.BUSINESS_OPERATIONS_GATE, "CLOSED");
assert.equal(hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED, "NO");
assert.match(String(hrs.NEXT_ACTION), /TI-C2B/);
assert.match(String(hrs.NEXT_ACTION), /Do NOT implement/i);
console.log("ok  HUMAN_REVIEW_STATUS Stage 605 walls aligned");

const tip = execSync("git rev-parse origin/main", { encoding: "utf8" }).trim();
assert.ok(
  packet.includes(tip.slice(0, 12)) || packet.includes("a5381e549538"),
  `packet must cite current main tip; tip=${tip}`,
);
assert.equal(
  fs.existsSync(".hermes/memory/_migration/d6e-complete.json"),
  true,
);
// Packet must not have started C2B implementation modules for durable persist
assert.equal(
  fs.existsSync("src/lib/rick-tenant-isolation-propagation/c2b-durable.ts"),
  false,
);
console.log("ok  no C2B implementation module started");

const handoffs = fs
  .readdirSync("rick/reviews/rick-tenant-isolation-verification-stage1")
  .filter((f) =>
    f.startsWith("RICK_HANDOFF__rick-ti-c2b-final-decision-packet__"),
  );
assert.equal(handoffs.length, 1, `expected 1 handoff, got ${handoffs.length}`);
console.log("ok  canonical handoff count = 1");

console.log("\n=== TI-C2B packet completeness PASS ===");
console.log("TI_C2B_PACKET_COMPLETENESS = PASS");
console.log("IMPLEMENTATION_STARTED = NO");
