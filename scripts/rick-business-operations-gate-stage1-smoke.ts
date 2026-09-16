/**
 * Smoke: Business Operations Gate Stage 1.
 */
import assert from "node:assert/strict";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  REAL_BUSINESS_ACTIONS_EXECUTED,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";
import { runBogStage1Fixtures } from "../src/lib/rick-business-operations-gate/fixtures";

async function main() {
  assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");
  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  assert.equal(TENANT_ISOLATION_VERIFIED, false);
  assert.equal(REAL_BUSINESS_ACTIONS_EXECUTED, false);

  const out = await runBogStage1Fixtures();
  assert.equal(out.failed, 0, `failures=${out.failed}`);
  assert.equal(out.canonicalGateState, "CLOSED");
  assert.equal(out.realBusinessActionsExecuted, false);

  console.log("BOG STAGE1 IMPLEMENTATION: PASS");
  console.log(`TESTS_PASSED: ${out.passed}`);
  console.log("CANONICAL_GATE_STATE: CLOSED");
  console.log("LEGACY_GATE_SHIM: CLOSED (true)");
  console.log("TENANT_ISOLATION_VERIFIED: NO");
  console.log("REAL_BUSINESS_ACTIONS_EXECUTED: NO");
  console.log("AUTHORITY_EXPANSION: NO");
  console.log("GATE_OPEN_DECISION_C: NOT_AUTHORIZED");
  console.log("\nok  rick-business-operations-gate-stage1 smoke PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
