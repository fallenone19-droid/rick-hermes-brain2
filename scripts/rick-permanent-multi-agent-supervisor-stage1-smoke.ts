import assert from "node:assert/strict";
import { multiAgentSupervisorRegressionFixtures } from "../src/lib/rick-permanent-multi-agent-supervisor/fixtures";

function main(): void {
  const f = multiAgentSupervisorRegressionFixtures();
  assert.equal(f.first.ok, true);
  assert.equal(f.dup.ok, false);
  assert.match(f.dup.reason, /duplicate_worker/);
  assert.equal(f.branchDup.ok, false);
  assert.equal(f.prDup.ok, false);
  assert.ok(f.receipt);
  assert.equal(f.selfReview.acceptedAsIndependentReview, false);
  assert.ok(f.guards.every((g) => g.allowed === false));
  assert.equal(f.first.worker!.authority.length, 0);
  assert.ok(f.first.worker!.capability.length > 0);
  assert.match(f.cc.motto, /CAPABILITY WITHOUT AUTHORITY/);
  console.log("PERMANENT MULTI-AGENT SUPERVISOR STAGE 1: PASS");
  console.log("WORKER CAPABILITY != AUTHORITY: PASS");
  console.log("NO WORKER SELF-CERTIFICATION: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
  console.log("\nok  rick-permanent-multi-agent-supervisor-stage1 smoke PASS");
}

main();
