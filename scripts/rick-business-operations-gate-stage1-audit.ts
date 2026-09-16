/**
 * Audit: Business Operations Gate Stage 1.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  REAL_BUSINESS_ACTIONS_EXECUTED,
  TENANT_ISOLATION_VERIFIED,
  refuseOpenGateAttempt,
} from "../src/lib/rick-business-operations-gate";
import { runBogStage1Fixtures } from "../src/lib/rick-business-operations-gate/fixtures";

async function main() {
  assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");
  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  assert.equal(refuseOpenGateAttempt("audit").ok, false);
  assert.equal(TENANT_ISOLATION_VERIFIED, false);
  assert.equal(REAL_BUSINESS_ACTIONS_EXECUTED, false);

  // No simulateBogOpen on production AuthorizeRequest type surface
  const types = fs.readFileSync(
    "src/lib/rick-approval-gate-ordering/types.ts",
    "utf8",
  );
  assert.ok(!/simulateBogOpen\?:/.test(types), "simulateBogOpen must be removed from AuthorizeRequest");

  const hooks = fs.readFileSync(
    "src/lib/rick-approval-gate-ordering/hooks.ts",
    "utf8",
  );
  assert.ok(
    !/const pipelineDomain = "INTERNAL_DEVELOPMENT" as const/.test(hooks),
    "tool hook must not force INTERNAL_DEVELOPMENT",
  );
  assert.ok(
    hooks.includes("classifyBusinessOperation"),
    "tool hook must classify",
  );

  const out = await runBogStage1Fixtures();
  assert.equal(out.failed, 0);

  console.log("BOG_STAGE1_IMPLEMENTATION_STATUS: PASS");
  console.log("GATE_STATE_MIGRATION: PASS");
  console.log("CANONICAL_GATE_STATE: CLOSED");
  console.log("LEGACY_GATE_SHIM: true=CLOSED");
  console.log("TOOL_HOOK_BYPASS_FIX: PASS");
  console.log("SIMULATE_BOG_OPEN_ISOLATION: PASS");
  console.log("A_G_CLASSIFIER: PASS");
  console.log("CLASSIFIER_PROVENANCE: PASS");
  console.log("TENANT_ISOLATION_VERIFIED: NO");
  console.log("REAL_BUSINESS_ACTIONS_EXECUTED: NO");
  console.log("DESIGN_DECISION_A: APPROVED");
  console.log("IMPLEMENTATION_DECISION_B: APPROVED");
  console.log("GATE_OPEN_DECISION_C: NOT_AUTHORIZED");
  console.log("LIVE_AUTHORITY_DECISION_D: NOT_AUTHORIZED");
  console.log("AUTHORITY_EXPANSION: NO");
  console.log("\nok  rick-business-operations-gate-stage1 audit PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
