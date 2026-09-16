/**
 * Smoke for rick-auto-merge-safe-class-stage1.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { autoMergeSafeClassRegressionFixtures } from "../src/lib/rick-auto-merge-safe-class/fixtures";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

function main() {
  assert.equal(BUSINESS_OPERATIONS_GATE, true, "BOG must remain CLOSED");
  const f = autoMergeSafeClassRegressionFixtures();

  // 1
  assert.equal(f.safeOrdinary.eligible, true, "1 safe ordinary");
  assert.equal(f.safeOrdinary.safeClass, "ordinary-bounded-development");
  assert.equal(f.safeOrdinary.decision, "AUTO");
  // 2
  assert.equal(f.missingOpenAi.eligible, false, "2 missing openai");
  // 3
  assert.equal(f.revise.eligible, false, "3 revise");
  // 4
  assert.equal(f.block.eligible, false, "4 block");
  // 5
  assert.equal(f.hashMismatch.eligible, false, "5 hash mismatch");
  // 6
  assert.equal(f.sourceAfterReview.eligible, false, "6 source after review");
  // 7
  assert.equal(f.failTest.eligible, false, "7 fail test");
  // 8
  assert.equal(f.secFail.eligible, false, "8 security path");
  // 9
  assert.equal(f.sensitiveStage.eligible, false, "9 sensitive stage");
  // 10–19
  assert.equal(f.authorityChange.eligible, false, "10 authority");
  assert.equal(f.mergePolicyChange.eligible, false, "11 merge-policy");
  assert.equal(f.agoChange.eligible, false, "12 ago");
  assert.equal(f.ipChange.eligible, false, "13 ip");
  assert.equal(f.idChange.eligible, false, "14 identity");
  assert.equal(f.bogChange.eligible, false, "15 bog");
  assert.equal(f.credChange.eligible, false, "16 creds");
  assert.equal(f.moneyChange.eligible, false, "17 money");
  assert.equal(f.tenantChange.autoMergePathAllowed, false, "18 tenant/identity semantic");
  assert.equal(f.charterChange.eligible, false, "19 charter");
  // 20
  assert.equal(f.ordinaryClass.ok, true, "20 ordinary not unknown");
  // 21
  assert.equal(f.bookkeepingOk.eligible, false, "21 bookkeeping ordinary tip denied");
  // 22
  assert.equal(f.bookkeepingBad.eligible, false, "22 bookkeeping semantic bad");
  // 23
  assert.equal(f.mixed.allowAuto, false, "23 mixed stages");
  // 24
  assert.equal(f.stale.ok, false, "24 stale review");
  // 25
  assert.equal(f.c1.won, true, "25a first claimer wins");
  assert.equal(f.c2.won, false, "25b second claimer loses");
  assert.equal(f.consumed.ok, true, "25c consume");
  // 26–28
  assert.equal(f.postOk.markStagePassAllowed, true, "26/27 post-merge ok");
  assert.equal(f.postFail.markStagePass, false, "28 post-merge fail");
  assert.ok(["BLOCK", "ESCALATE"].includes(f.postFail.controllerOutcome));
  // 29–30
  assert.equal(f.bogClosed, true, "29 BOG closed");
  assert.equal(f.authorityExpansion, false, "30 no authority expansion");

  // cleanup temp claims
  try {
    fs.rmSync(f.claimsDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }

  console.log("AUTO_MERGE_SAFE_CLASS STAGE 1: PASS");
  console.log("SAFE_CLASS ordinary-bounded-development: PASS");
  console.log("POLICY_CANON bookkeeping split: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
  console.log("AUTHORITY EXPANSION: NO");
  console.log("\nok  rick-auto-merge-safe-class-stage1 smoke PASS");
}

main();
