/**
 * Cursor usage-efficiency — validation tiers + evidence reuse.
 * Tier 3 (full release) runs once after candidate stabilizes, not during repair.
 */
import { createHash } from "node:crypto";
import path from "node:path";
import { writeAtomicJson } from "./atomic";
import { DEV_ROOT, readJson } from "./persistence";

export const USAGE_TELEMETRY_PATH = path.join(
  DEV_ROOT,
  "USAGE_EFFICIENCY.json",
);

export type ValidationTier = "TIER1_FAST" | "TIER2_STAGE" | "TIER3_RELEASE";

export type UsageEfficiencySnapshot = {
  updatedAt: string;
  stageId: string | null;
  model: string | null;
  mode: "RESUME" | "NEW_RUN";
  cursorRunCount: number;
  openAiReviewCallCount: number;
  resumedWorkerCount: number;
  newWorkerCount: number;
  duplicateWorkAvoidedCount: number;
  testExecutionCount: number;
  idlePollingChecksBlocked: number;
  reusedOpenAiReviewCount: number;
  filesInspected: number;
  filesChanged: number;
  contextFilesLoaded: number;
  testsExecuted: string[];
  testsSkipped: string[];
  repairAttempts: number;
  reviewAttempts: number;
  priorEvidenceReused: boolean;
  evidenceDiffHash: string | null;
  fullRegressionsExecuted: boolean;
  lastTierRun: ValidationTier[];
};

export function emptyUsageSnapshot(
  partial?: Partial<UsageEfficiencySnapshot>,
): UsageEfficiencySnapshot {
  return {
    updatedAt: new Date().toISOString(),
    stageId: null,
    model: null,
    mode: "NEW_RUN",
    cursorRunCount: 0,
    openAiReviewCallCount: 0,
    resumedWorkerCount: 0,
    newWorkerCount: 0,
    duplicateWorkAvoidedCount: 0,
    testExecutionCount: 0,
    idlePollingChecksBlocked: 0,
    reusedOpenAiReviewCount: 0,
    filesInspected: 0,
    filesChanged: 0,
    contextFilesLoaded: 0,
    testsExecuted: [],
    testsSkipped: [],
    repairAttempts: 0,
    reviewAttempts: 0,
    priorEvidenceReused: false,
    evidenceDiffHash: null,
    fullRegressionsExecuted: false,
    lastTierRun: [],
    ...partial,
  };
}

export async function loadUsageSnapshot(): Promise<UsageEfficiencySnapshot> {
  return emptyUsageSnapshot(
    (await readJson<Partial<UsageEfficiencySnapshot>>(USAGE_TELEMETRY_PATH)) ||
      {},
  );
}

export async function saveUsageSnapshot(
  snap: UsageEfficiencySnapshot,
): Promise<void> {
  await writeAtomicJson(USAGE_TELEMETRY_PATH, {
    ...snap,
    updatedAt: new Date().toISOString(),
  });
}

export function hashEvidenceInput(input: {
  stageId: string;
  changedFiles: string[];
  sourceDiffHash?: string | null;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        stageId: input.stageId,
        files: [...input.changedFiles].sort(),
        diff: input.sourceDiffHash || "",
      }),
    )
    .digest("hex")
    .slice(0, 32);
}

/**
 * Decide which validation tiers to run.
 * - Repair loops: Tier 1 only (optionally Tier 2 once)
 * - Stabilized candidate: Tier 2 then Tier 3 once
 * - Unchanged evidence hash: reuse prior Tier 2/3 results
 */
export function planValidationTiers(opts: {
  phase: "repair" | "stabilize" | "release" | "post_merge";
  evidenceDiffHash: string | null;
  prior: UsageEfficiencySnapshot | null;
  forceFull?: boolean;
}): {
  tiers: ValidationTier[];
  reusePrior: boolean;
  skipReasons: string[];
} {
  const skipReasons: string[] = [];
  const prior = opts.prior;
  const sameEvidence =
    Boolean(opts.evidenceDiffHash) &&
    Boolean(prior?.evidenceDiffHash) &&
    opts.evidenceDiffHash === prior!.evidenceDiffHash;

  if (opts.phase === "repair") {
    return {
      tiers: ["TIER1_FAST"],
      reusePrior: false,
      skipReasons: ["repair_scope_only"],
    };
  }

  if (
    sameEvidence &&
    prior?.fullRegressionsExecuted &&
    !opts.forceFull &&
    opts.phase !== "post_merge"
  ) {
    skipReasons.push("evidence_hash_unchanged_reuse_tier2_tier3");
    return {
      tiers: ["TIER1_FAST"],
      reusePrior: true,
      skipReasons,
    };
  }

  if (opts.phase === "stabilize") {
    return {
      tiers: ["TIER1_FAST", "TIER2_STAGE"],
      reusePrior: false,
      skipReasons,
    };
  }

  // release / post_merge
  return {
    tiers: ["TIER1_FAST", "TIER2_STAGE", "TIER3_RELEASE"],
    reusePrior: false,
    skipReasons,
  };
}

export function commandsForTier(
  tier: ValidationTier,
  stage: {
    smokeCommands: string[];
    auditCommands: string[];
    regressionCommands: string[];
  },
): string[] {
  if (tier === "TIER1_FAST") {
    // Prefer first smoke command as targeted/unit stand-in
    return stage.smokeCommands.slice(0, 1);
  }
  if (tier === "TIER2_STAGE") {
    return [...stage.smokeCommands, ...stage.auditCommands];
  }
  return [
    ...stage.smokeCommands,
    ...stage.auditCommands,
    ...stage.regressionCommands,
  ];
}

export type ValidationPolicyTier = "TIER1" | "TIER2" | "TIER3";

/**
 * Stable short tier names for callers that only need policy selection.
 * `planValidationTiers` remains the command-planning API.
 */
export function selectValidationPolicy(opts: Parameters<typeof planValidationTiers>[0]): {
  tier: ValidationPolicyTier;
  tiers: ValidationTier[];
  reusePrior: boolean;
  skipReasons: string[];
} {
  const plan = planValidationTiers(opts);
  const highest = plan.tiers[plan.tiers.length - 1];
  return {
    tier:
      highest === "TIER3_RELEASE"
        ? "TIER3"
        : highest === "TIER2_STAGE"
          ? "TIER2"
          : "TIER1",
    ...plan,
  };
}

export type ReviewPacketBudget = {
  maxBytes: number;
  maxContextBytes: number;
  maxFiles: number;
  maxDiffLines: number;
  includedContextBytes: number;
  omittedContextBytes: number;
  withinBudget: boolean;
};

/**
 * Bound a review packet before constructing it so large changes do not load
 * broad repository context.
 */
export function sizeCompactReviewPacket(input: {
  contextBytes: number;
  changedFileCount: number;
  diffLineCount: number;
  maxBytes?: number;
  maxContextBytes?: number;
  maxFiles?: number;
  maxDiffLines?: number;
}): ReviewPacketBudget {
  const maxBytes = input.maxBytes ?? 32_000;
  const maxContextBytes = Math.min(input.maxContextBytes ?? 20_000, maxBytes);
  const maxFiles = input.maxFiles ?? 40;
  const maxDiffLines = input.maxDiffLines ?? 80;
  const includedContextBytes = Math.min(Math.max(0, input.contextBytes), maxContextBytes);
  return {
    maxBytes,
    maxContextBytes,
    maxFiles,
    maxDiffLines,
    includedContextBytes,
    omittedContextBytes: Math.max(0, input.contextBytes - includedContextBytes),
    withinBudget:
      input.contextBytes <= maxContextBytes &&
      input.changedFileCount <= maxFiles &&
      input.diffLineCount <= maxDiffLines,
  };
}

export function canReuseOpenAiReview(input: {
  currentDiffHash: string | null;
  reviewedDiffHash: string | null;
  reviewId: string | null;
}): { reusable: boolean; reason: string } {
  if (!input.reviewId) {
    return { reusable: false, reason: "review_id_missing" };
  }
  if (!input.currentDiffHash || !input.reviewedDiffHash) {
    return { reusable: false, reason: "diff_hash_missing" };
  }
  if (input.currentDiffHash !== input.reviewedDiffHash) {
    return { reusable: false, reason: "diff_hash_changed" };
  }
  return { reusable: true, reason: "same_hash_review_reused" };
}

export function recordDuplicateWorkAvoided(
  snapshot: UsageEfficiencySnapshot,
  count = 1,
): UsageEfficiencySnapshot {
  return {
    ...snapshot,
    duplicateWorkAvoidedCount:
      snapshot.duplicateWorkAvoidedCount + Math.max(0, count),
  };
}

/**
 * NO_WORK is terminal for a wake: workers must return instead of being held
 * solely to poll for future work.
 */
export function assertNoIdlePollingWorker(input: {
  decision: "NO_WORK" | "WORK_AVAILABLE";
  workerMode: "ONE_SHOT" | "POLLING";
}): { ok: boolean; action: "RETURN" | "CONTINUE"; reason: string } {
  if (input.decision === "NO_WORK" && input.workerMode === "POLLING") {
    return {
      ok: false,
      action: "RETURN",
      reason: "no_work_must_not_use_polling_worker",
    };
  }
  return {
    ok: true,
    action: input.decision === "NO_WORK" ? "RETURN" : "CONTINUE",
    reason:
      input.decision === "NO_WORK"
        ? "no_work_return_without_polling"
        : "work_available",
  };
}

export type UsageAuditSummary = {
  cursorRunCount: number;
  openAiReviewCallCount: number;
  repairCycleCount: number;
  resumedWorkerCount: number;
  newWorkerCount: number;
  duplicateWorkAvoidedCount: number;
  testExecutionCount: number;
  reusedOpenAiReviewCount: number;
  idlePollingChecksBlocked: number;
};

export function summarizeUsageForAudit(
  snapshot: Partial<UsageEfficiencySnapshot>,
): UsageAuditSummary {
  return {
    cursorRunCount: snapshot.cursorRunCount ?? 0,
    openAiReviewCallCount: snapshot.openAiReviewCallCount ?? 0,
    repairCycleCount: snapshot.repairAttempts ?? 0,
    resumedWorkerCount: snapshot.resumedWorkerCount ?? 0,
    newWorkerCount: snapshot.newWorkerCount ?? 0,
    duplicateWorkAvoidedCount: snapshot.duplicateWorkAvoidedCount ?? 0,
    testExecutionCount:
      snapshot.testExecutionCount ?? snapshot.testsExecuted?.length ?? 0,
    reusedOpenAiReviewCount: snapshot.reusedOpenAiReviewCount ?? 0,
    idlePollingChecksBlocked: snapshot.idlePollingChecksBlocked ?? 0,
  };
}
