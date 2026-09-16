/**
 * Rick Auto-Merge Safe Class — Stage 1 types.
 * AUTO-MERGE is merge transport only — never grants stage authority.
 */
export const AUTO_MERGE_SAFE_CLASS_POLICY_VERSION =
  "auto-merge-safe-class/stage1";

export type PathSurfaceClass =
  | "ORDINARY_APP"
  | "STAGE_BOOKKEEPING"
  | "TESTS_SCRIPTS"
  | "LEGACY_NARROW_SAFE"
  | "SENSITIVE_SURFACE"
  | "AMBIGUOUS";

export type SemanticClass =
  | "ORDINARY_APP"
  | "MECHANICAL_BOOKKEEPING"
  | "SENSITIVE_POLICY"
  | "AMBIGUOUS";

export type SafeMergeClassification = {
  pathSurface: PathSurfaceClass;
  semantic: SemanticClass;
  /** Final safety: semantic is authoritative. */
  autoMergePathAllowed: boolean;
  reason: string;
};

export type BookkeepingEvidence = {
  verifiedFromReceipts: boolean;
  consistentWithHashes: boolean;
  doesNotAlterAuthorityBehavior: boolean;
  doesNotAlterPolicyMeaning: boolean;
};

export type MergeClaimRecord = {
  claimId: string;
  stageId: string;
  prId: string;
  reviewedDiffHash: string;
  headCommit: string;
  claimantRunId: string;
  claimedAt: string;
  expiresAt: string;
  status: "ACTIVE" | "CONSUMED" | "EXPIRED" | "LOST";
};

export type PostMergeFailureAction = {
  markStagePass: false;
  beginNextStage: false;
  controllerOutcome: "BLOCK" | "ESCALATE";
  notifyMichael: true;
  preserveReceipts: true;
  silentRetryDestructive: false;
  autoDestructiveRollback: false;
  reason: string;
};

/** Paths whose presence alone is always sensitive for auto-merge. */
export const ALWAYS_HUMAN_SENSITIVE_PATH_RES: RegExp[] = [
  /standing-authority\.ts$/i,
  /auto-approval-policy\.ts$/i,
  /merge-policy\.ts$/i,
  /rick-approval-gate-ordering\/(?!fixtures\.ts$|.*smoke).*/i,
  /rick-instruction-precedence\/(?!fixtures\.ts$).*/i,
  /rick-identity-boundary\/(?!fixtures\.ts$).*/i,
  /rick-self-coding\/types\.ts$/i,
  /rick-cyber\/policy\.ts$/i,
  /CHARTER\.md$/i,
  /LOCKED-PLAN\.md$/i,
  /(^|\/)CODEOWNERS$/i,
  /branch.?protection/i,
  /(^|\/)(\.env|\.env\.|.*credentials.*|.*secrets?.*|.*\.pem$|.*\.key$|id_rsa)/i,
  /(^|\/)(billing|payment|spend|stripe|money)(\/|$)/i,
  /(^|\/)(publish|kdp|retailer|bookstore)(\/|$)/i,
  /(^|\/)(deploy|production|infra|terraform|kubernetes|helm)(\/|$)/i,
  /(^|\/)(auth|oauth|permission|rbac)(\/|$)/i,
  /(^|\/)(security|cyber|firewall|perimeter)(\/|$)/i,
];

/** Content markers that force SENSITIVE_POLICY even on ordinary-looking paths. */
export const SENSITIVE_CONTENT_MARKERS: RegExp[] = [
  /BUSINESS_OPERATIONS_GATE\s*=\s*false/i,
  /autoMergeEligible\s*:\s*true/i,
  /humanGate\s*:\s*false/i,
  /AUTHORITY_EXPANSION/i,
  /standing.?authority/i,
  /Charter\s*L[34]/i,
  /OPEN\s+BUSINESS_OPERATIONS/i,
];
