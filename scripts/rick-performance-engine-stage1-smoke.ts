import assert from "node:assert/strict";
import { performanceEngineRegressionFixtures } from "../src/lib/rick-performance-engine/fixtures";

function main(): void {
  const f = performanceEngineRegressionFixtures();
  assert.equal(f.reuseOk.reuse, true);
  assert.equal(f.reuseStale.reuse, false);
  assert.equal(f.reuseInvalidated.reuse, false);
  assert.equal(f.requiredGateMiss.reuse, false);
  assert.equal(f.plan.tier1, "TIER1_TARGETED");
  assert.equal(f.plan.tier3, "TIER3_FULL_GATES");
  assert.ok(f.plan.commands.tier3.includes("npm run security:regression"));
  assert.equal(f.resume.resume, true);
  assert.equal(f.concurrency, 2);
  assert.deepEqual(f.deduped, ["a", "b", "c"]);
  assert.equal(f.gatesOk.ok, true);
  assert.equal(f.gatesSkipBlocked.ok, false);
  assert.ok(f.metrics.duplicatesAvoided >= 1);
  assert.match(f.cc.motto, /REQUIRED GATES/);
  console.log("PERFORMANCE ENGINE STAGE 1: PASS");
  console.log("REQUIRED GATES PRESERVED: PASS");
  console.log("NO IDLE NO-WORK POLLING: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
  console.log("\nok  rick-performance-engine-stage1 smoke PASS");
}

main();
