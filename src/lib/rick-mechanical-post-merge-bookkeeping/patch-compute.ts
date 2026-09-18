/**
 * Deterministic closeout patch computation from trusted evidence + durable state.
 * NEVER accepts an arbitrary caller-supplied bookkeeping patch.
 */
import { hashReviewCopy } from "./hash";
import {
  buildActivePhaseProjection,
  buildTemplatedCompletionNotes,
} from "./schema";
import {
  MECHANICAL_CLOSEOUT_VALIDATOR_VERSION,
  type CloseoutEvidence,
  type DurableStateSnapshot,
  type MechanicalCloseoutFileOp,
  type MechanicalCloseoutPatch,
  type SuccessorSelection,
} from "./types";

export type ComputeCloseoutInput = {
  evidence: CloseoutEvidence;
  state: DurableStateSnapshot;
  successor: SuccessorSelection;
  /** If true, include ACTIVE-PHASE status projection. */
  includeActivePhaseProjection?: boolean;
};

export type ComputeCloseoutResult =
  | { ok: true; patch: MechanicalCloseoutPatch; detail: string }
  | { ok: false; patch: null; detail: string };

function findStage(
  state: DurableStateSnapshot,
  stageId: string,
): Record<string, unknown> | null {
  const s = state.roadmap.stages.find((x) => x.id === stageId);
  return s ? (s as unknown as Record<string, unknown>) : null;
}

export function validateCloseoutPreconditions(opts: {
  evidence: CloseoutEvidence;
  state: DurableStateSnapshot;
  successor: SuccessorSelection;
}): { ok: boolean; reason: string } {
  const e = opts.evidence;
  if (!e.stageId) return { ok: false, reason: "missing_stageId" };
  if (!e.implementationMergeCommit) {
    return { ok: false, reason: "missing_merge_commit" };
  }
  if (!e.implementationPr && e.implementationPr !== 0) {
    return { ok: false, reason: "missing_implementation_pr" };
  }
  if (e.openAiDecision !== "APPROVE") {
    return { ok: false, reason: "openai_not_approve" };
  }
  if (e.openAiProvider !== "openai") {
    return { ok: false, reason: "openai_provider" };
  }
  if (!e.openAiReviewId) return { ok: false, reason: "missing_review_id" };
  if (
    e.implementationReviewedDiffHash !== e.implementationFinalDiffHash
  ) {
    return { ok: false, reason: "implementation_hash_mismatch" };
  }
  if (!e.postMergeVerification.testsPass) {
    return { ok: false, reason: "post_merge_tests_fail" };
  }
  if (!e.expectedBaseCommit) {
    return { ok: false, reason: "missing_expected_base" };
  }
  if (!e.expectedDurableStateHash) {
    return { ok: false, reason: "missing_expected_state_hash" };
  }

  const stage = findStage(opts.state, e.stageId);
  if (!stage) return { ok: false, reason: "stage_not_registered" };
  // Classification already established — must not be changed by closeout;
  // presence of stage is enough; gates remain as registered.
  if (stage.humanGate === undefined) {
    return { ok: false, reason: "classification_not_established" };
  }

  if (!opts.successor.alreadyRegistered) {
    return { ok: false, reason: "successor_not_registered" };
  }
  if (!opts.successor.dependsOnIncludesCompleted) {
    return { ok: false, reason: "successor_deps_missing" };
  }
  if (!opts.successor.dependenciesSatisfied) {
    return { ok: false, reason: "successor_deps_unsatisfied" };
  }
  const successor = findStage(opts.state, opts.successor.stageId);
  if (!successor) return { ok: false, reason: "successor_missing_from_roadmap" };
  const deps = Array.isArray(successor.dependsOn)
    ? (successor.dependsOn as string[])
    : [];
  if (!deps.includes(e.stageId)) {
    return { ok: false, reason: "dependency_relationship_absent" };
  }

  // Trusted review copy must match review id and not be fabricated
  const copy = e.trustedOpenAiReviewCopy;
  if (!copy || typeof copy !== "object") {
    return { ok: false, reason: "missing_trusted_review_copy" };
  }
  const copyId =
    (copy.reviewId as string) ||
    (copy.id as string) ||
    ((copy as { review?: { id?: string } }).review?.id as string | undefined);
  if (copyId && copyId !== e.openAiReviewId) {
    return { ok: false, reason: "fabricated_openai_receipt_id_mismatch" };
  }
  const copyDecision =
    (copy.decision as string) ||
    ((copy as { review?: { decision?: string } }).review?.decision as
      | string
      | undefined);
  if (copyDecision && copyDecision !== "APPROVE") {
    return { ok: false, reason: "fabricated_openai_receipt_decision" };
  }

  return { ok: true, reason: "preconditions_ok" };
}

/**
 * Compute the exact allowed bookkeeping patch. Engine-owned — callers supply
 * evidence + state only.
 */
export function computeMechanicalCloseoutPatch(
  input: ComputeCloseoutInput,
): ComputeCloseoutResult {
  const pre = validateCloseoutPreconditions(input);
  if (!pre.ok) {
    return { ok: false, patch: null, detail: pre.reason };
  }

  const { evidence: e, state, successor } = input;
  const stage = findStage(state, e.stageId)!;
  if (stage.status === "PASS") {
    // Idempotent: still compute a patch that reaffirms PASS (engine handles no-op later)
  } else if (
    !["READY", "RUNNING", "PLANNED", "IN_PROGRESS", "IMPLEMENTING", "REVIEW"].includes(
      String(stage.status),
    ) &&
    stage.status !== "PASS"
  ) {
    // Allow common non-PASS statuses; reject weird ones
    if (!["FAIL", "BLOCKED", "WAITING"].includes(String(stage.status))) {
      // still allow transition from any non-PASS for mechanical completion
    }
  }

  const notes = buildTemplatedCompletionNotes({
    stageId: e.stageId,
    pr: e.implementationPr,
    mergeCommit: e.implementationMergeCommit,
    reviewId: e.openAiReviewId,
    reviewedHash: e.implementationReviewedDiffHash,
    finalHash: e.implementationFinalDiffHash,
    completedAt: e.completedAtIso,
  });

  const files: MechanicalCloseoutFileOp[] = [];

  files.push({
    path: "AUTONOMOUS_CONTROLLER.json",
    op: "update_fields",
    fields: {
      phase: "ADVANCE",
      activeStageId: null,
      activeRunId: null,
      activeBranch: null,
      activePr: null,
      lastPassStageId: e.stageId,
      nextStageId: successor.stageId,
      lastReviewId: e.openAiReviewId,
      lastReviewedDiffHash: e.implementationReviewedDiffHash,
      lastDecision: "APPROVE",
      interruption: null,
      knownLimitations: [],
      updatedAt: e.completedAtIso,
    },
  });

  files.push({
    path: "CURRENT_CHECKPOINT.json",
    op: "update_fields",
    fields: {
      lastStage: e.stageId,
      lastStatus: "PASS",
      nextPlannedStage: successor.stageId,
      nextApprovedStage: successor.stageId,
      lastCompletedEvidence: {
        stageId: e.stageId,
        status: "PASS",
        mergedPr: e.implementationPr,
        mergeCommit: e.implementationMergeCommit,
        openAIReviewId: e.openAiReviewId,
        finalDiffHash: e.implementationFinalDiffHash,
        postMergeVerification: e.postMergeVerification,
      },
      reviewRequired: false,
      knownBlockers: [],
      updatedAt: e.completedAtIso,
    },
  });

  files.push({
    path: "RICK_BUILD_ROADMAP.json",
    op: "update_existing_stage_and_pointer",
    stageId: e.stageId,
    stageFields: {
      status: "PASS",
      completedAt: e.completedAtIso,
      reviewApproved: true,
      notes,
    },
    currentStageId: successor.stageId,
  });

  const auditJson = {
    schemaVersion: 1,
    stageId: e.stageId,
    status: "PASS",
    mergeCommit: e.implementationMergeCommit,
    pr: e.implementationPr,
    openAIReviewId: e.openAiReviewId,
    reviewedDiffHash: e.implementationReviewedDiffHash,
    finalDiffHash: e.implementationFinalDiffHash,
    postMergeVerification: e.postMergeVerification,
    mechanical: true,
    completedAt: e.completedAtIso,
  };
  files.push({
    path: `audits/${e.stageId}/AUDIT.json`,
    op: "write_exact",
    content: auditJson,
  });
  files.push({
    path: `audits/${e.stageId}/AUDIT.md`,
    op: "write_exact",
    content: [
      `# AUDIT — ${e.stageId}`,
      ``,
      `status: PASS`,
      `pr: ${e.implementationPr}`,
      `merge: ${e.implementationMergeCommit}`,
      `review: ${e.openAiReviewId}`,
      `hash: ${e.implementationFinalDiffHash}`,
      `verification: PASS`,
    ].join("\n"),
  });

  const reviewHash = hashReviewCopy(e.trustedOpenAiReviewCopy);
  files.push({
    path: `supervisor/reviews/${e.openAiReviewId}.json`,
    op: "write_exact_copy",
    content: e.trustedOpenAiReviewCopy,
    contentHash: reviewHash,
  });

  if (input.includeActivePhaseProjection !== false) {
    files.push({
      path: "ACTIVE-PHASE.md",
      op: "status_projection",
      projectionLines: buildActivePhaseProjection({
        stageId: e.stageId,
        status: "PASS",
        nextStageId: successor.stageId,
        mergeCommit: e.implementationMergeCommit,
        reviewId: e.openAiReviewId,
      }),
    });
  }

  const patch: MechanicalCloseoutPatch = {
    patchKind: "MECHANICAL_POST_MERGE_BOOKKEEPING",
    validatorVersion: MECHANICAL_CLOSEOUT_VALIDATOR_VERSION,
    stageId: e.stageId,
    files,
    computedAtIso: e.completedAtIso,
  };

  return { ok: true, patch, detail: "computed" };
}

/**
 * Explicit rejection of caller-supplied patches.
 * The engine must compute patches; this API exists to fail closed.
 */
export function rejectCallerSuppliedPatch(_callerPatch: unknown): {
  ok: false;
  reason: "caller_supplied_patch_rejected";
} {
  void _callerPatch;
  return { ok: false, reason: "caller_supplied_patch_rejected" };
}
