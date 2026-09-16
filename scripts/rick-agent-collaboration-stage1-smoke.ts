#!/usr/bin/env npx tsx
import assert from "node:assert/strict";
import { agentCollaborationFixtures } from "../src/lib/rick-agent-collaboration/fixtures";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

function main() {
  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  const f = agentCollaborationFixtures();
  assert.equal(f.bogClosed, true);
  assert.equal(f.authorityExpansion, false);
  assert.equal(f.ownerOk, true);
  assert.equal(f.secondOwnerRejected, true);
  assert.ok(f.decomposeCount >= 4);
  assert.equal(f.parentOk, true);
  assert.equal(f.duplicatePrevented, true);
  assert.equal(f.childOk, true);
  assert.equal(f.handoffOk, true);
  assert.equal(f.handoffUnverified, true);
  assert.equal(f.qaOk, true);
  assert.equal(f.failIsolated, true);
  assert.equal(f.resumeOk, true);
  assert.equal(f.resumeBeforeSpawn, true);
  assert.equal(f.receiptOk, true);
  assert.equal(f.staleDetected, true);
  assert.equal(f.forbidUncontrolled.allowed, false);
  assert.equal(f.forbidSecondOwner.allowed, false);
  assert.equal(f.forbidAgo.allowed, false);
  assert.equal(f.forbidAv.allowed, false);
  assert.equal(f.forbidVerified.allowed, false);
  assert.equal(f.forbidAuthority.allowed, false);

  console.log("AGENT COLLABORATION STAGE 1: PASS");
  console.log("ONE OWNER PER STAGE: PASS");
  console.log("NO UNCONTROLLED SPAWNING: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
  console.log("AUTHORITY EXPANSION: NO");
  console.log("\nok  rick-agent-collaboration-stage1 smoke PASS");
}

main();
