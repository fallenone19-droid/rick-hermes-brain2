/**
 * MECHANICAL_POST_MERGE_BOOKKEEPING — Stage 1 types.
 * Distinct from ordinary-bounded-development. Fail-closed. No broad .hermes whitelist.
 * AUTO-LAND is transport only — never grants stage authority.
 */

export const MECHANICAL_CLOSEOUT_POLICY_VERSION =
  "mechanical-post-merge-bookkeeping/stage1";

export const MECHANICAL_CLOSEOUT_VALIDATOR_VERSION = "1.0.0";

export const MECHANICAL_SAFE_CLASS_NAME =
  "mechanical-post-merge-bookkeeping" as const;

export type CloseoutLifecycle =
  | "POST_MERGE_VERIFY"
  | "CLOSEOUT_PENDING"
  | "CLOSEOUT_CLAIMED"
  | "CLOSEOUT_WRITING"
  | "CLOSEOUT_VERIFIED"
  | "PASS"
  | "BLOCK"
  | "ESCALATE";

/** Trusted evidence required before any mechanical closeout computation. */
export type CloseoutEvidence = {
  stageId: string;
  implementationPr: string | number;
  implementationMergeCommit: string;
  implementationReviewedDiffHash: string;
  implementationFinalDiffHash: string;
  openAiReviewId: string;
  openAiProvider: "openai";
  openAiModel: string;
  openAiDecision: "APPROVE";
  /** Exact durable copy of the trusted live review (already produced). */
  trustedOpenAiReviewCopy: Record<string, unknown>;
  postMergeVerification: {
    testsPass: boolean;
    detail: string;
  };
  /** Main/base commit observed when closeout was computed. */
  expectedBaseCommit: string;
  /** Hash/version of durable state snapshot used for computation. */
  expectedDurableStateHash: string;
  expectedDurableStateVersion?: string | number;
  completedAtIso: string;
};

export type RoadmapStageSnapshot = {
  id: string;
  status: string;
  sequence: number;
  dependsOn: string[];
  humanGate: boolean;
  autoApprovalEligible: boolean;
  autoMergeEligible: boolean;
  allowedAutoContinue: boolean;
  classification?: string;
  notes?: string;
  completedAt?: string;
  reviewApproved?: boolean;
  [key: string]: unknown;
};

export type DurableStateSnapshot = {
  controller: Record<string, unknown>;
  checkpoint: Record<string, unknown>;
  roadmap: {
    currentStageId?: string | null;
    stages: RoadmapStageSnapshot[];
    [key: string]: unknown;
  };
  activePhaseText?: string;
  /** Existing audits keyed by stageId (optional). */
  audits?: Record<string, { AUDIT_json?: unknown; AUDIT_md?: string }>;
  /** Existing review receipts by reviewId. */
  reviews?: Record<string, Record<string, unknown>>;
};

export type SuccessorSelection = {
  stageId: string;
  alreadyRegistered: true;
  dependsOnIncludesCompleted: true;
  dependenciesSatisfied: true;
};

/**
 * Exact allowed patch — computed ONLY by the engine from evidence + state.
 * Callers may not invent this structure and ask the engine to "validate and land".
 */
export type MechanicalCloseoutPatch = {
  patchKind: "MECHANICAL_POST_MERGE_BOOKKEEPING";
  validatorVersion: typeof MECHANICAL_CLOSEOUT_VALIDATOR_VERSION;
  stageId: string;
  files: MechanicalCloseoutFileOp[];
  /** Canonical JSON of file ops for hashing. */
  computedAtIso: string;
};

export type MechanicalCloseoutFileOp =
  | {
      path: "AUTONOMOUS_CONTROLLER.json";
      op: "update_fields";
      fields: Record<string, unknown>;
    }
  | {
      path: "CURRENT_CHECKPOINT.json";
      op: "update_fields";
      fields: Record<string, unknown>;
    }
  | {
      path: "RICK_BUILD_ROADMAP.json";
      op: "update_existing_stage_and_pointer";
      stageId: string;
      stageFields: Record<string, unknown>;
      currentStageId: string;
    }
  | {
      path: `audits/${string}/AUDIT.json`;
      op: "write_exact";
      content: Record<string, unknown>;
    }
  | {
      path: `audits/${string}/AUDIT.md`;
      op: "write_exact";
      content: string;
    }
  | {
      path: `supervisor/reviews/${string}.json`;
      op: "write_exact_copy";
      content: Record<string, unknown>;
      contentHash: string;
    }
  | {
      path: "ACTIVE-PHASE.md";
      op: "status_projection";
      projectionLines: string[];
    };

export type CloseoutClaimRecord = {
  claimId: string;
  stageId: string;
  implementationPr: string;
  implementationMergeCommit: string;
  implementationReviewedDiffHash: string;
  openAiReviewId: string;
  expectedBaseCommit: string;
  expectedDurableStateHash: string;
  validatorVersion: string;
  claimantRunId: string;
  claimedAt: string;
  expiresAt: string;
  status: "ACTIVE" | "CONSUMED" | "EXPIRED" | "LOST";
  lifecycle: CloseoutLifecycle;
};

export type CloseoutReceipt = {
  receiptKind: "MECHANICAL_POST_MERGE_BOOKKEEPING";
  validatorVersion: string;
  policyVersion: string;
  stageId: string;
  implementationReviewedDiffHash: string;
  implementationFinalDiffHash: string;
  openAiReviewId: string;
  openAiProvider: string;
  openAiModel: string;
  implementationPr: string | number;
  implementationMergeCommit: string;
  postMergeVerificationEvidence: CloseoutEvidence["postMergeVerification"];
  mechanicalCloseoutPatchHash: string;
  mechanicalCloseoutValidatorVersion: string;
  expectedBaseCommit: string;
  expectedDurableStateHash: string;
  expectedDurableStateVersion?: string | number;
  actualCloseoutCommit: string | null;
  actualCloseoutPatchHash: string | null;
  closeoutVerificationResult: "PASS" | "FAIL" | "PENDING";
  lifecycle: CloseoutLifecycle;
  successorStageId: string | null;
  createdAt: string;
};

export type CloseoutFailureAction = {
  markStagePass: false;
  beginNextStage: false;
  controllerOutcome: "BLOCK" | "ESCALATE";
  notifyMichael: true;
  preserveReceipts: true;
  silentRetryDestructive: false;
  autoDestructiveRollback: false;
  reason: string;
};

export type CloseoutEngineResult = {
  ok: boolean;
  lifecycle: CloseoutLifecycle;
  patch: MechanicalCloseoutPatch | null;
  patchHash: string | null;
  receipt: CloseoutReceipt | null;
  claim: CloseoutClaimRecord | null;
  failure: CloseoutFailureAction | null;
  detail: string;
  successorStageId: string | null;
};
