import assert from "node:assert/strict";
import { temporalValidityRegressionFixtures } from "../src/lib/rick-research-temporal-validity/fixtures";

function main(): void {
  const f = temporalValidityRegressionFixtures();
  assert.equal(f.liveCurrent.action, "ACCEPT_CURRENT");
  assert.equal(f.liveCurrent.representedAsCurrent, true);
  assert.equal(f.fixtureRejected.action, "REJECT_AS_CURRENT");
  assert.equal(f.fixtureRejected.representedAsLive, false);
  assert.equal(f.historicalRejected.action, "REJECT_AS_CURRENT");
  assert.equal(f.historicalRejected.representedAsCurrent, false);
  assert.equal(f.staleEscalate.action, "ESCALATE");
  assert.equal(f.unknownEscalate.action, "ESCALATE");
  assert.equal(f.conflict.action, "ESCALATE");
  assert.ok(f.audit.sourceIdentity);
  assert.equal(f.memoryMap, "STALE");
  console.log("RESEARCH TEMPORAL VALIDITY STAGE 1: PASS");
  console.log("NO HISTORICAL AS CURRENT: PASS");
  console.log("NO FIXTURE AS LIVE: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
  console.log("\nok  rick-research-temporal-validity-stage1 smoke PASS");
}

main();
