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
  return (
    (await readJson<UsageEfficiencySnapshot>(USAGE_TELEMETRY_PATH)) ||
    emptyUsageSnapshot()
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
