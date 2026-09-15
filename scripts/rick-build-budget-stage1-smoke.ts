/**
 * Deterministic smoke for development usage efficiency helpers.
 */
import assert from "node:assert/strict";
import {
  assertNoIdlePollingWorker,
  canReuseOpenAiReview,
  emptyUsageSnapshot,
  recordDuplicateWorkAvoided,
  selectValidationPolicy,
  sizeCompactReviewPacket,
  summarizeUsageForAudit,
} from "../src/lib/rick-dev-orchestrator/usage-efficiency";

function main(): void {
  const repair = selectValidationPolicy({
    phase: "repair",
    evidenceDiffHash: "repair-hash",
    prior: null,
  });
  assert.equal(repair.tier, "TIER1");
  assert.deepEqual(repair.tiers, ["TIER1_FAST"]);

  const stable = selectValidationPolicy({
    phase: "stabilize",
    evidenceDiffHash: "stable-hash",
    prior: emptyUsageSnapshot({
      evidenceDiffHash: "stable-hash",
      fullRegressionsExecuted: true,
    }),
  });
  assert.equal(stable.tier, "TIER1");
  assert.equal(stable.reusePrior, true);

  const release = selectValidationPolicy({
    phase: "release",
    evidenceDiffHash: "release-hash",
    prior: null,
  });
  assert.equal(release.tier, "TIER3");
  assert.deepEqual(release.tiers, [
    "TIER1_FAST",
    "TIER2_STAGE",
    "TIER3_RELEASE",
  ]);
  console.log("PASS tiered validation selection");

  const budget = sizeCompactReviewPacket({
    contextBytes: 25_000,
    changedFileCount: 2,
    diffLineCount: 16,
  });
  assert.equal(budget.includedContextBytes, 20_000);
  assert.equal(budget.omittedContextBytes, 5_000);
  assert.equal(budget.withinBudget, false);
  console.log("PASS compact review packet budget");

  const reusable = canReuseOpenAiReview({
    currentDiffHash: "same",
    reviewedDiffHash: "same",
    reviewId: "review-1",
  });
  assert.deepEqual(reusable, {
    reusable: true,
    reason: "same_hash_review_reused",
  });
  assert.equal(
    canReuseOpenAiReview({
      currentDiffHash: "current",
      reviewedDiffHash: "prior",
      reviewId: "review-1",
    }).reusable,
    false,
  );
  console.log("PASS same-hash review reuse");

  const counted = recordDuplicateWorkAvoided(
    emptyUsageSnapshot({
      cursorRunCount: 2,
      openAiReviewCallCount: 1,
      repairAttempts: 3,
      resumedWorkerCount: 1,
      newWorkerCount: 1,
      testExecutionCount: 4,
      reusedOpenAiReviewCount: 1,
      idlePollingChecksBlocked: 1,
    }),
    2,
  );
  assert.equal(counted.duplicateWorkAvoidedCount, 2);
  assert.deepEqual(summarizeUsageForAudit(counted), {
    cursorRunCount: 2,
    openAiReviewCallCount: 1,
    repairCycleCount: 3,
    resumedWorkerCount: 1,
    newWorkerCount: 1,
    duplicateWorkAvoidedCount: 2,
    testExecutionCount: 4,
    reusedOpenAiReviewCount: 1,
    idlePollingChecksBlocked: 1,
  });
  console.log("PASS usage counters and summary");

  assert.deepEqual(
    assertNoIdlePollingWorker({
      decision: "NO_WORK",
      workerMode: "POLLING",
    }),
    {
      ok: false,
      action: "RETURN",
      reason: "no_work_must_not_use_polling_worker",
    },
  );
  assert.equal(
    assertNoIdlePollingWorker({
      decision: "NO_WORK",
      workerMode: "ONE_SHOT",
    }).ok,
    true,
  );
  console.log("PASS no idle polling workers");
  console.log("\nok  rick-build-budget-stage1 smoke PASS");
}

main();
