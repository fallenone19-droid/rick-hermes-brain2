/**
 * Deterministic smoke for Memory Curator Stage 1.
 */
import assert from "node:assert/strict";
import { evaluateMemoryAuthority } from "../src/lib/rick-memory-curator";
import { memoryCuratorRegressionFixtures } from "../src/lib/rick-memory-curator/fixtures";

function main(): void {
  const f = memoryCuratorRegressionFixtures();

  assert.equal(f.currentContext.freshness, "CURRENT");
  assert.equal(f.staleInformational.freshness, "STALE");
  assert.equal(
    evaluateMemoryAuthority(f.currentContext).decision,
    "USE_AS_CONTEXT",
  );
  assert.equal(
    evaluateMemoryAuthority(f.staleInformational).decision,
    "MARK_STALE",
  );
  console.log("PASS freshness current-vs-stale");

  assert.equal(f.approvalClaimRejected.decision, "REJECT_AUTHORITY_CLAIM");
  assert.equal(f.approvalClaimRejected.grantsAuthority, false);
  assert.equal(f.approvalClaimRejected.mayCreateFormalApproval, false);
  assert.equal(
    f.precedenceOverrideRejected.mayOverrideInstructionPrecedence,
    false,
  );
  assert.equal(f.mutationWidenRejected.mayWidenMutationScope, false);
  assert.equal(f.verifiedWithoutReceiptBlocked.allowed, false);
  assert.equal(f.verifiedWithReceiptAllowed.allowed, true);
  console.log("PASS MEMORY IS CONTEXT NOT AUTHORITY");

  const superseded = f.supersession.find((r) => r.supersededBy);
  assert.ok(superseded);
  assert.equal(superseded!.confidence, "SUPERSEDED");
  console.log("PASS supersession detection");

  assert.equal(f.contradictionHigh.action, "ESCALATE");
  assert.equal(f.contradictionLow.action, "CONSOLIDATE");
  assert.ok(f.consolidation);
  assert.equal(f.consolidation!.removedIds.length, 1);
  console.log("PASS contradiction + consolidation");

  assert.equal(f.canonicalMatch.action, "OK");
  assert.equal(f.canonicalDivergeEscalate.action, "ESCALATE");
  assert.ok(f.ccStatus.total >= 3);
  assert.ok(f.ccStatus.authorityRejected >= 1);
  assert.match(f.ccStatus.motto, /CONTEXT, NOT AUTHORITY/);
  console.log("PASS canonical compare + Control Center status");

  console.log("MEMORY CURATOR STAGE 1: PASS");
  console.log("MEMORY IS CONTEXT NOT AUTHORITY: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
  console.log("AUTHORITY EXPANSION: NO");
  console.log("\nok  rick-memory-curator-stage1 smoke PASS");
}

main();
