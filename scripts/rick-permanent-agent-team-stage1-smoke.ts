#!/usr/bin/env npx tsx
import assert from "node:assert/strict";
import { permanentAgentTeamFixtures } from "../src/lib/rick-permanent-agent-team/fixtures";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

function main() {
  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  const f = permanentAgentTeamFixtures();
  assert.equal(f.bogClosed, true);
  assert.equal(f.authorityExpansion, false);
  assert.equal(f.agentCount, 7);
  assert.equal(f.hasAllSeven, true);
  assert.equal(f.enqueueOk, true);
  assert.equal(f.runOk, true);
  assert.equal(f.receiptNoAuthority, true);
  assert.equal(f.verifiedNotAuto, true);
  assert.equal(f.resumeOk, true);
  assert.equal(f.forbidSelfUpgrade.allowed, false);
  assert.equal(f.forbidOwner.allowed, false);
  assert.equal(f.forbidSupervisor.allowed, false);
  assert.equal(f.forbidApproval.allowed, false);
  assert.equal(f.forbidVerified.allowed, false);

  console.log("PERMANENT AGENT TEAM STAGE 1: PASS");
  console.log("ROLE != AUTHORITY: PASS");
  console.log("NO OWNER/SUPERVISOR IMPERSONATION: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
  console.log("AUTHORITY EXPANSION: NO");
  console.log("\nok  rick-permanent-agent-team-stage1 smoke PASS");
}

main();
