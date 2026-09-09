/**
 * Auto-merge policy (Stage 2.2) — fail closed, extremely restrictive.
 * PR creation may be automated; PR merge is separately gated.
 */
import type { RoadmapStage, StageSpec } from "./contracts";
import type { DevelopmentOutputManifest } from "./development-output";

export const AUTO_MERGE_POLICY_VERSION = "2.2.0";

export type AutoMergeContext = {
  stage: RoadmapStage;
  stageSpec: StageSpec | null;
  manifest: DevelopmentOutputManifest;
  testsPass: boolean;
  auditsPass: boolean;
  reviewDecision: string;
  deterministicValidation: string;
  unresolvedHighCritical: boolean;
  prDiffHash: string | null;
  reviewedDiffHash: string | null;
  targetBranch: string;
  branchUpToDate: boolean;
  mergeConflict: boolean;
  unexpectedFileChanges: boolean;
  secretDetected: boolean;
  policyCanonTamper: boolean;
  requiredChecksPass: boolean;
  repositoryMergePolicyAllows: boolean;
};

export type AutoMergeEligibilityResult = {
  eligible: boolean;
  stageId: string;
  reasons: string[];
  blockingGates: string[];
  policyVersion: string;
  decision: "AUTO" | "HUMAN" | "BLOCKED";
};

const NEVER_AUTO_MERGE_LANES = new Set([
  "security",
  "etsy",
  "meta",
  "infrastructure",
  "learning_system",
]);

const NEVER_AUTO_MERGE_PATTERN =
  /security|firewall|auth|credential|secret|billing|publish|etsy|meta|money|deploy|infra|permission|hardware|migration|destructive|oauth|network/i;

/**
 * Evaluate whether an already-created PR may be auto-merged.
 * Default: HUMAN (autoMergeEligible=false).
 */
export function evaluateAutoMergeEligibility(
  ctx: AutoMergeContext,
): AutoMergeEligibilityResult {
  const reasons: string[] = [];
  const blockingGates: string[] = [];
  const deny = (gate: string, reason: string) => {
    blockingGates.push(gate);
    reasons.push(reason);
  };

  if (ctx.stage.autoMergeEligible !== true) {
    deny("AUTO_MERGE_NOT_ELIGIBLE", "autoMergeEligible=false (default)");
  }

  if (NEVER_AUTO_MERGE_LANES.has(String(ctx.stage.lane))) {
    deny("LANE_FORBIDDEN", `Lane ${ctx.stage.lane} never auto-merge`);
  }

  if (NEVER_AUTO_MERGE_PATTERN.test(`${ctx.stage.id} ${ctx.stage.name}`)) {
    if (!/safe|fixture|test|docs|report|projection|plumbing/i.test(ctx.stage.id)) {
      deny("RISKY_STAGE", "Stage id/name indicates risky class");
    }
  }

  if (
    ctx.stage.moneyGate ||
    ctx.stage.hardwareGate ||
    ctx.stage.externalSetupGate ||
    ctx.stage.requiresHumanReview ||
    ctx.stage.humanGate
  ) {
    deny("HUMAN_OR_SAFETY_GATE", "money/hardware/external/human gate set");
  }

  if (!ctx.testsPass) deny("TESTS_FAIL", "Tests not PASS");
  if (!ctx.auditsPass) deny("AUDITS_FAIL", "Audits not PASS");
  if (ctx.reviewDecision !== "APPROVE") {
    deny("REVIEW_NOT_APPROVE", `Review=${ctx.reviewDecision}`);
  }
  if (
    ctx.deterministicValidation !== "PASS" &&
    ctx.deterministicValidation !== "APPROVE"
  ) {
    deny(
      "VALIDATION_NOT_PASS",
      `Deterministic validation=${ctx.deterministicValidation}`,
    );
  }
  if (ctx.unresolvedHighCritical) {
    deny("HIGH_CRITICAL", "Unresolved HIGH/CRITICAL issue");
  }
  if (
    !ctx.prDiffHash ||
    !ctx.reviewedDiffHash ||
    ctx.prDiffHash !== ctx.reviewedDiffHash
  ) {
    deny("DIFF_HASH_MISMATCH", "PR diff hash does not match reviewed diff");
  }
  if (ctx.targetBranch !== "main") {
    deny("TARGET_NOT_MAIN", `Target branch=${ctx.targetBranch}`);
  }
  if (!ctx.branchUpToDate) deny("BRANCH_STALE", "Branch not up to date with main");
  if (ctx.mergeConflict) deny("MERGE_CONFLICT", "Merge conflict present");
  if (ctx.unexpectedFileChanges) {
    deny("UNEXPECTED_FILES", "Unexpected file changes in PR");
  }
  if (ctx.secretDetected) deny("SECRET_DETECTED", "Secret detection failed");
  if (ctx.policyCanonTamper) {
    deny("POLICY_CANON_TAMPER", "Policy/canon tamper detected");
  }
  if (!ctx.requiredChecksPass) {
    deny("CHECKS_FAIL", "Required checks not pass");
  }
  if (!ctx.repositoryMergePolicyAllows) {
    deny(
      "REPO_PROTECTION",
      "Repository merge policy / branch protection does not allow auto-merge",
    );
  }

  // Hard refuse
  if (
    ctx.stage.id === "books-stage7" ||
    ctx.stage.id.startsWith("learning-system") ||
    ctx.stage.id === "books-stage6"
  ) {
    deny("HARD_REFUSE", `Stage ${ctx.stage.id} never auto-merge`);
  }

  const eligible = blockingGates.length === 0;
  if (eligible) {
    reasons.push("All auto-merge policy conditions satisfied");
  }

  let decision: "AUTO" | "HUMAN" | "BLOCKED" = "HUMAN";
  if (eligible) decision = "AUTO";
  else if (
    blockingGates.includes("DIFF_HASH_MISMATCH") ||
    blockingGates.includes("SECRET_DETECTED") ||
    blockingGates.includes("POLICY_CANON_TAMPER") ||
    blockingGates.includes("HIGH_CRITICAL")
  ) {
    decision = "BLOCKED";
  } else if (ctx.stage.autoMergeEligible !== true) {
    decision = "HUMAN";
  } else {
    decision = "BLOCKED";
  }

  return {
    eligible,
    stageId: ctx.stage.id,
    reasons,
    blockingGates,
    policyVersion: AUTO_MERGE_POLICY_VERSION,
    decision,
  };
}
