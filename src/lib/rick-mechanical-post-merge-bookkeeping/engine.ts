/**
 * Generic reusable mechanical post-merge closeout engine.
 *
 * trusted evidence + current state
 * → deterministic closeout computation
 * → schema + semantic validators
 * → expected base/state CAS
 * → auto-land (caller provides land fn)
 * → post-land verification
 * → PASS
 */
import {
  consumeCloseoutClaim,
  tryAcquireCloseoutClaim,
  updateCloseoutClaimLifecycle,
} from "./claim";
import { hashDurableState, hashPatch } from "./hash";
import {
  computeMechanicalCloseoutPatch,
  rejectCallerSuppliedPatch,
} from "./patch-compute";
import {
  validateMechanicalCloseoutPatch,
  validateSemanticSafety,
} from "./schema";
import {
  MECHANICAL_CLOSEOUT_POLICY_VERSION,
  MECHANICAL_CLOSEOUT_VALIDATOR_VERSION,
  type CloseoutEvidence,
  type CloseoutEngineResult,
  type CloseoutFailureAction,
  type CloseoutLifecycle,
  type CloseoutReceipt,
  type DurableStateSnapshot,
  type MechanicalCloseoutPatch,
  type SuccessorSelection,
} from "./types";

function fail(
  reason: string,
  escalate = false,
  lifecycle: CloseoutLifecycle = "BLOCK",
): CloseoutEngineResult {
  const failure: CloseoutFailureAction = {
    markStagePass: false,
    beginNextStage: false,
    controllerOutcome: escalate ? "ESCALATE" : "BLOCK",
    notifyMichael: true,
    preserveReceipts: true,
    silentRetryDestructive: false,
    autoDestructiveRollback: false,
    reason,
  };
  return {
    ok: false,
    lifecycle: escalate ? "ESCALATE" : lifecycle,
    patch: null,
    patchHash: null,
    receipt: null,
    claim: null,
    failure,
    detail: reason,
    successorStageId: null,
  };
}

function buildReceipt(opts: {
  evidence: CloseoutEvidence;
  patchHash: string;
  lifecycle: CloseoutLifecycle;
  successorStageId: string | null;
  actualCloseoutCommit: string | null;
  actualCloseoutPatchHash: string | null;
  closeoutVerificationResult: CloseoutReceipt["closeoutVerificationResult"];
}): CloseoutReceipt {
  return {
    receiptKind: "MECHANICAL_POST_MERGE_BOOKKEEPING",
    validatorVersion: MECHANICAL_CLOSEOUT_VALIDATOR_VERSION,
    policyVersion: MECHANICAL_CLOSEOUT_POLICY_VERSION,
    stageId: opts.evidence.stageId,
    implementationReviewedDiffHash:
      opts.evidence.implementationReviewedDiffHash,
    implementationFinalDiffHash: opts.evidence.implementationFinalDiffHash,
    openAiReviewId: opts.evidence.openAiReviewId,
    openAiProvider: opts.evidence.openAiProvider,
    openAiModel: opts.evidence.openAiModel,
    implementationPr: opts.evidence.implementationPr,
    implementationMergeCommit: opts.evidence.implementationMergeCommit,
    postMergeVerificationEvidence: opts.evidence.postMergeVerification,
    mechanicalCloseoutPatchHash: opts.patchHash,
    mechanicalCloseoutValidatorVersion: MECHANICAL_CLOSEOUT_VALIDATOR_VERSION,
    expectedBaseCommit: opts.evidence.expectedBaseCommit,
    expectedDurableStateHash: opts.evidence.expectedDurableStateHash,
    expectedDurableStateVersion: opts.evidence.expectedDurableStateVersion,
    actualCloseoutCommit: opts.actualCloseoutCommit,
    actualCloseoutPatchHash: opts.actualCloseoutPatchHash,
    closeoutVerificationResult: opts.closeoutVerificationResult,
    lifecycle: opts.lifecycle,
    successorStageId: opts.successorStageId,
    createdAt: new Date().toISOString(),
  };
}

export type LandCloseoutFn = (opts: {
  patch: MechanicalCloseoutPatch;
  patchHash: string;
  expectedBaseCommit: string;
}) => Promise<{
  ok: boolean;
  actualCommit: string | null;
  actualPatchHash: string | null;
  reason: string;
}>;

export type RunMechanicalCloseoutOpts = {
  evidence: CloseoutEvidence;
  state: DurableStateSnapshot;
  successor: SuccessorSelection;
  claimantRunId: string;
  /** Observed main/base at claim time — must match evidence.expectedBaseCommit */
  observedBaseCommit: string;
  /** Recomputed durable state hash at claim time */
  observedDurableStateHash: string;
  claimsDir?: string;
  includeActivePhaseProjection?: boolean;
  /** Optional land transport; if omitted, engine stops at CLOSEOUT_WRITING with patch ready */
  land?: LandCloseoutFn;
  /** Existing audit for idempotent duplicate detection */
  existingAudit?: {
    stageId: string;
    mergeCommit: string;
    pr: string | number;
    finalDiffHash: string;
  } | null;
};

/**
 * Full closeout flow. Does NOT accept caller-supplied patches.
 */
export async function runMechanicalCloseout(
  opts: RunMechanicalCloseoutOpts,
): Promise<CloseoutEngineResult> {
  // Idempotent: already closed out for this merge
  if (
    opts.existingAudit &&
    opts.existingAudit.stageId === opts.evidence.stageId &&
    opts.existingAudit.mergeCommit ===
      opts.evidence.implementationMergeCommit &&
    String(opts.existingAudit.pr) === String(opts.evidence.implementationPr) &&
    opts.existingAudit.finalDiffHash ===
      opts.evidence.implementationFinalDiffHash
  ) {
    const receipt = buildReceipt({
      evidence: opts.evidence,
      patchHash: "idempotent",
      lifecycle: "PASS",
      successorStageId: opts.successor.stageId,
      actualCloseoutCommit: null,
      actualCloseoutPatchHash: null,
      closeoutVerificationResult: "PASS",
    });
    return {
      ok: true,
      lifecycle: "PASS",
      patch: null,
      patchHash: "idempotent",
      receipt,
      claim: null,
      failure: null,
      detail: "duplicate_closeout_idempotent",
      successorStageId: opts.successor.stageId,
    };
  }

  if (!opts.evidence.postMergeVerification.testsPass) {
    return fail("post_merge_tests_fail", false, "BLOCK");
  }

  if (
    opts.evidence.implementationReviewedDiffHash !==
    opts.evidence.implementationFinalDiffHash
  ) {
    return fail("hash_mismatch", true, "ESCALATE");
  }

  // Expected base / durable state CAS
  if (opts.observedBaseCommit !== opts.evidence.expectedBaseCommit) {
    return fail("stale_expected_base_commit", false, "BLOCK");
  }
  if (
    opts.observedDurableStateHash !== opts.evidence.expectedDurableStateHash
  ) {
    return fail("stale_durable_state_hash", false, "BLOCK");
  }

  // Recompute hash from provided state — must match expected
  const recomputedStateHash = hashDurableState(opts.state);
  if (recomputedStateHash !== opts.evidence.expectedDurableStateHash) {
    return fail("durable_state_hash_mismatch_recompute", false, "BLOCK");
  }

  const claim = tryAcquireCloseoutClaim({
    stageId: opts.evidence.stageId,
    implementationPr: opts.evidence.implementationPr,
    implementationMergeCommit: opts.evidence.implementationMergeCommit,
    implementationReviewedDiffHash:
      opts.evidence.implementationReviewedDiffHash,
    openAiReviewId: opts.evidence.openAiReviewId,
    expectedBaseCommit: opts.evidence.expectedBaseCommit,
    expectedDurableStateHash: opts.evidence.expectedDurableStateHash,
    claimantRunId: opts.claimantRunId,
    claimsDir: opts.claimsDir,
    lifecycle: "CLOSEOUT_CLAIMED",
  });
  if (!claim.won) {
    return {
      ...fail("closeout_claim_lost", false, "BLOCK"),
      claim: claim.claim,
      detail: claim.reason,
    };
  }

  const computed = computeMechanicalCloseoutPatch({
    evidence: opts.evidence,
    state: opts.state,
    successor: opts.successor,
    includeActivePhaseProjection: opts.includeActivePhaseProjection,
  });
  if (!computed.ok || !computed.patch) {
    return fail(computed.detail || "compute_failed", false, "BLOCK");
  }

  const schema = validateMechanicalCloseoutPatch(computed.patch);
  if (!schema.ok) {
    return fail(`schema:${schema.reason}`, false, "BLOCK");
  }

  const semantic = validateSemanticSafety({
    before: {
      controller: opts.state.controller,
      checkpoint: opts.state.checkpoint,
      roadmapStages: opts.state.roadmap.stages as unknown as Array<
        Record<string, unknown>
      >,
      bogClosed: true,
    },
    patch: computed.patch,
  });
  if (!semantic.ok) {
    return fail(`semantic:${semantic.reason}`, true, "ESCALATE");
  }

  const patchHash = hashPatch(computed.patch);

  updateCloseoutClaimLifecycle({
    stageId: opts.evidence.stageId,
    implementationPr: opts.evidence.implementationPr,
    implementationMergeCommit: opts.evidence.implementationMergeCommit,
    implementationReviewedDiffHash:
      opts.evidence.implementationReviewedDiffHash,
    claimantRunId: opts.claimantRunId,
    lifecycle: "CLOSEOUT_WRITING",
    claimsDir: opts.claimsDir,
  });

  if (!opts.land) {
    const receipt = buildReceipt({
      evidence: opts.evidence,
      patchHash,
      lifecycle: "CLOSEOUT_WRITING",
      successorStageId: opts.successor.stageId,
      actualCloseoutCommit: null,
      actualCloseoutPatchHash: null,
      closeoutVerificationResult: "PENDING",
    });
    return {
      ok: true,
      lifecycle: "CLOSEOUT_WRITING",
      patch: computed.patch,
      patchHash,
      receipt,
      claim: claim.claim,
      failure: null,
      detail: "patch_ready_awaiting_land",
      successorStageId: opts.successor.stageId,
    };
  }

  const landed = await opts.land({
    patch: computed.patch,
    patchHash,
    expectedBaseCommit: opts.evidence.expectedBaseCommit,
  });

  if (!landed.ok) {
    return fail(`land_failed:${landed.reason}`, false, "BLOCK");
  }

  // Post-land verification — PASS only after CLOSEOUT_VERIFIED
  if (!landed.actualCommit) {
    return fail("missing_actual_closeout_commit", true, "ESCALATE");
  }
  if (landed.actualPatchHash !== patchHash) {
    return fail("landed_patch_hash_mismatch", true, "ESCALATE");
  }

  consumeCloseoutClaim({
    stageId: opts.evidence.stageId,
    implementationPr: opts.evidence.implementationPr,
    implementationMergeCommit: opts.evidence.implementationMergeCommit,
    implementationReviewedDiffHash:
      opts.evidence.implementationReviewedDiffHash,
    claimantRunId: opts.claimantRunId,
    claimsDir: opts.claimsDir,
  });

  const verifiedReceipt = buildReceipt({
    evidence: opts.evidence,
    patchHash,
    lifecycle: "PASS",
    successorStageId: opts.successor.stageId,
    actualCloseoutCommit: landed.actualCommit,
    actualCloseoutPatchHash: landed.actualPatchHash,
    closeoutVerificationResult: "PASS",
  });

  return {
    ok: true,
    lifecycle: "PASS",
    patch: computed.patch,
    patchHash,
    receipt: verifiedReceipt,
    claim: claim.claim,
    failure: null,
    detail: "closeout_verified_pass",
    successorStageId: opts.successor.stageId,
  };
}

/** PASS is impossible before CLOSEOUT_VERIFIED / successful post-land. */
export function canDeclarePass(lifecycle: CloseoutLifecycle): boolean {
  return lifecycle === "PASS";
}

export function canStartSuccessor(opts: {
  lifecycle: CloseoutLifecycle;
  closeoutVerificationResult: string;
}): boolean {
  return (
    opts.lifecycle === "PASS" && opts.closeoutVerificationResult === "PASS"
  );
}

/**
 * Crash recovery: after impl merge, resume closeout only — never reimplement.
 */
export function resumeAfterImplementationMerge(opts: {
  implementationMerged: boolean;
  closeoutComplete: boolean;
  hasImplementationPr: boolean;
}): {
  action: "RESUME_CLOSEOUT_ONLY" | "RECONCILE_LANDED" | "NOP" | "BLOCK";
  mayReimplement: false;
  mayRecreateImplementationPr: false;
  mayStartSuccessorTwice: false;
  hourlyPolling: "OFF";
  reason: string;
} {
  const base = {
    mayReimplement: false as const,
    mayRecreateImplementationPr: false as const,
    mayStartSuccessorTwice: false as const,
    hourlyPolling: "OFF" as const,
  };
  if (!opts.implementationMerged) {
    return { ...base, action: "BLOCK", reason: "impl_not_merged" };
  }
  if (opts.closeoutComplete) {
    return {
      ...base,
      action: "RECONCILE_LANDED",
      reason: "closeout_already_landed_reconcile",
    };
  }
  return {
    ...base,
    action: "RESUME_CLOSEOUT_ONLY",
    reason: "resume_closeout_after_impl_merge",
  };
}

export function resumeBeforeSpawn(opts: {
  activeStageId: string | null;
  nextStageId: string | null;
  requestedStageId: string;
}): { resume: boolean; reason: string } {
  if (
    opts.activeStageId === opts.requestedStageId ||
    opts.nextStageId === opts.requestedStageId
  ) {
    return { resume: true, reason: "resume_before_spawn" };
  }
  return { resume: false, reason: "no_active_match" };
}

export { rejectCallerSuppliedPatch, hashDurableState, hashPatch };
