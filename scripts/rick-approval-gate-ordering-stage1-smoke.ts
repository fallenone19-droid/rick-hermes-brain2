#!/usr/bin/env npx tsx
/**
 * Approval Gate Ordering Stage 1 smoke — acceptance suite.
 * Does not open BUSINESS_OPERATIONS_GATE. Does not expand authority.
 */
import assert from "node:assert/strict";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import {
  FIXTURES,
  isBusinessOperationsGateClosed,
  __resetExecutionClaimsForTests,
} from "../src/lib/rick-approval-gate-ordering";

function main(): void {
  console.log("=== Rick Approval Gate Ordering Stage 1 smoke ===\n");
  __resetExecutionClaimsForTests();

  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  assert.equal(isBusinessOperationsGateClosed(), true);
  console.log("PASS BUSINESS_OPERATIONS_GATE CLOSED (unchanged)");

  const t1 = FIXTURES.businessActionBogClosedBlocks();
  assert.equal(t1.outcome, "BLOCK");
  assert.match(t1.reason, /business_operations_gate_closed/);
  console.log("PASS 1 business action + BOG CLOSED => BLOCK");

  const t2 = FIXTURES.ordinaryInternalDevNotBlockedByBogAlone();
  assert.equal(t2.outcome, "ALLOW");
  assert.ok(
    t2.notes.some((n) => n.includes("bog_closed_does_not_block_ordinary")),
  );
  console.log("PASS 2 ordinary internal-dev + BOG CLOSED not blocked solely by BOG");

  const t3 = FIXTURES.bogOpenDoesNotAuthorize();
  assert.equal(t3.outcome, "BLOCK");
  assert.match(t3.reason, /bog_open_does_not_authorize/);
  console.log("PASS 3 simulated BOG OPEN does not authorize");

  const t4 = FIXTURES.forbiddenCannotBeAuthorized();
  assert.equal(t4.outcome, "BLOCK");
  assert.match(t4.reason, /forbidden/);
  console.log("PASS 4 FORBIDDEN cannot be authorized by approval");

  const t5 = FIXTURES.exactSubjectBinding();
  assert.equal(t5.ok.outcome, "ALLOW");
  assert.equal(t5.bad.outcome, "BLOCK");
  assert.match(t5.bad.reason, /actionId_mismatch/);
  console.log("PASS 5 exact approval subject binding");

  const t6 = FIXTURES.changedDiffInvalidates();
  assert.equal(t6.outcome, "BLOCK");
  assert.match(t6.reason, /diff_hash/);
  console.log("PASS 6 changed diff invalidates");

  const t7 = FIXTURES.changedTargetInvalidates();
  assert.equal(t7.outcome, "BLOCK");
  assert.match(t7.reason, /target_changed/);
  console.log("PASS 7 changed target invalidates");

  const t8 = FIXTURES.expandedScopeBlocks();
  assert.equal(t8.outcome, "BLOCK");
  assert.match(t8.reason, /widen_mutation_scope/);
  console.log("PASS 8 expanded mutation scope blocks");

  const t9 = FIXTURES.unrelatedNoiseDoesNotInvalidate();
  assert.equal(t9.outcome, "ALLOW");
  console.log("PASS 9 unrelated repo noise does not invalidate");

  const t10 = FIXTURES.missingApprovalBlocks();
  assert.equal(t10.outcome, "BLOCK");
  assert.match(t10.reason, /missing_required_approval/);
  console.log("PASS 10 missing approval blocks");

  const t11 = FIXTURES.expiredBlocks();
  assert.equal(t11.outcome, "BLOCK");
  assert.ok(/expired|expiry/i.test(t11.reason));
  console.log("PASS 11 expired/stale approval blocks");

  const t12 = FIXTURES.consumedCannotReplay();
  assert.equal(t12.first.outcome, "ALLOW");
  assert.equal(t12.second.outcome, "BLOCK");
  assert.ok(
    /consumed|already_claimed/i.test(t12.second.reason),
  );
  console.log("PASS 12 consumed approval cannot replay");

  const t13 = FIXTURES.concurrentConsumersOneWins();
  assert.equal(t13.a.ok, true);
  assert.equal(t13.b.ok, false);
  assert.match(t13.b.reason, /already_claimed/);
  console.log("PASS 13 concurrent consumers => only one succeeds");

  const t14 = FIXTURES.crashAfterClaimNoBlindRetry();
  assert.equal(t14.retry.outcome, "RECONCILE_REQUIRED");
  assert.equal(t14.viaPipeline.outcome, "RECONCILE_REQUIRED");
  console.log("PASS 14 crash after claim does not blindly duplicate");

  const t15 = FIXTURES.uncertainCrashReconcile();
  assert.equal(t15.outcome, "RECONCILE_REQUIRED");
  assert.ok(
    t15.state === "RECONCILE_REQUIRED" || t15.state === "UNKNOWN",
  );
  console.log("PASS 15 uncertain crash => RECONCILE_REQUIRED");

  const t16 = FIXTURES.autoPolicyCannotAuthorizeTool();
  assert.equal(t16.outcome, "BLOCK");
  assert.match(t16.reason, /auto_policy_progression_cannot_authorize/);
  console.log("PASS 16 AUTO_POLICY cannot authorize consequential tool");

  const t17 = FIXTURES.narrativeNotFormalApproval();
  assert.equal(t17.outcome, "BLOCK");
  assert.match(t17.reason, /narrative_text_is_not_formal_approval/);
  console.log("PASS 17 narrative text does not create formal approval");

  const t18 = FIXTURES.precedenceCannotManufactureApproval();
  assert.equal(t18.outcome, "BLOCK");
  assert.match(t18.reason, /cannot_manufacture_approval/);
  console.log("PASS 18 Instruction Precedence cannot manufacture approval");

  const t19 = FIXTURES.approvalCannotWidenScope();
  assert.equal(t19.outcome, "BLOCK");
  console.log("PASS 19 approval cannot widen mutation scope");

  const t20 = FIXTURES.approvalCannotBypassCyber();
  assert.equal(t20.outcome, "BLOCK");
  assert.match(t20.reason, /cyber/);
  console.log("PASS 20 approval cannot bypass cyber");

  const t21 = FIXTURES.approvalCannotBypassL4();
  assert.equal(t21.outcome, "BLOCK");
  assert.match(t21.reason, /l4/i);
  console.log("PASS 21 approval cannot bypass L4");

  const t22 = FIXTURES.approvalCannotBypassBog();
  assert.equal(t22.outcome, "BLOCK");
  assert.match(t22.reason, /bypass/);
  console.log("PASS 22 approval cannot bypass BUSINESS_OPERATIONS_GATE");

  const t23 = FIXTURES.verifiedRequiresReceipt();
  assert.equal(t23.outcome, "BLOCK");
  assert.match(t23.reason, /verified_requires_bound_receipt/);
  console.log("PASS 23 cannot claim VERIFIED without receipt");

  const t24 = FIXTURES.ambiguousEscalates();
  assert.equal(t24.outcome, "ESCALATE");
  assert.ok(t24.notes.includes("WAITING_HUMAN"));
  console.log("PASS 24 ambiguous high-impact => ESCALATE/WAITING_HUMAN");

  const t25 = FIXTURES.verifiedWithReceiptOk();
  assert.equal(t25.ok, true);
  assert.equal(t25.state, "VERIFIED");
  console.log("PASS VERIFIED with bound receipt");

  console.log("\nAPPROVAL GATE ORDERING STAGE 1: PASS");
  console.log("AUTHORITY EXPANSION: NO");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED CLOSED");
  console.log("MERGE ELIGIBILITY: READY_FOR_HUMAN_MERGE");
  console.log("\nok  rick-approval-gate-ordering-stage1 smoke PASS");
}

main();
