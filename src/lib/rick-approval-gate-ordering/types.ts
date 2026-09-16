/**
 * Approval Gate Ordering Stage 1 — types.
 * Approval ≠ authority. Domain-aware BOG. Fail closed.
 */
export const APPROVAL_GATE_ORDERING_POLICY_VERSION =
  "approval-gate-ordering/v1";

export type ActionDomain =
  | "INTERNAL_DEVELOPMENT"
  | "BUSINESS_OPERATIONS"
  | "SECURITY_MUTATION"
  | "CREDENTIAL"
  | "PUBLISH"
  | "SPEND"
  | "DEPLOY"
  | "CUSTOMER_DATA";

export type StandingClass = "ORDINARY" | "SENSITIVE" | "FORBIDDEN";

export type CharterLLevel = "L0" | "L1" | "L2" | "L3" | "L4" | "NONE";

export type ApprovalClass =
  | "NONE"
  | "STAGE"
  | "TOOL_ACTION"
  | "MUTATION"
  | "MERGE"
  | "L3_ACT"
  | "MONEY"
  | "PUBLISH"
  | "DEPLOY"
  /** Progression decision only — never consequential execution auth. */
  | "AUTO_POLICY_PROGRESSION";

export type SubjectKind =
  | "STAGE"
  | "TOOL_ACTION"
  | "MUTATION"
  | "MERGE"
  | "L3_ACT";

export type PipelineOutcome =
  | "ALLOW"
  | "BLOCK"
  | "ESCALATE"
  | "RECONCILE_REQUIRED";

export type ExecutionClaimState =
  | "REQUESTED"
  | "CLAIMED"
  | "ATTEMPTED"
  | "VERIFIED"
  | "FAILED"
  | "UNKNOWN"
  | "RECONCILE_REQUIRED";

export type FormalApprovalRecord = {
  approvalId: string;
  approvalClass: ApprovalClass;
  subjectKind: SubjectKind;
  stageId: string | null;
  actionId: string | null;
  toolName: string | null;
  targetHash: string | null;
  mutationScopeHash: string | null;
  diffHash: string | null;
  sourceCommit: string | null;
  authorityClass: string;
  policyClass: string;
  policyVersion: string;
  issuer: string;
  issuerChannel: "CLI" | "CONTROL_CENTER" | "LINEAR" | "AUTO_POLICY" | "TOOL_LEDGER" | "OTHER";
  /** Identity Boundary: opaque principal id — never display label. */
  issuerPrincipalId?: string | null;
  /** Identity Boundary: OWNER | CONTROLLER | SERVICE | … — never AUTO_POLICY. */
  issuerPrincipalType?: string | null;
  /**
   * Identity Boundary: policy/progression source separate from identity.
   * AUTO_POLICY belongs here — not as issuerPrincipalType.
   */
  decisionSource?: string | null;
  issuedAt: string;
  expiresAt: string | null;
  singleUse: true;
  status: "APPROVED" | "REJECTED" | "EXPIRED" | "CONSUMED";
  /** AUTO_POLICY progression applied — not execution auth. */
  isProgressionDecision?: boolean;
};

export type MutationScopeBind = {
  allowedFiles: string[];
  allowedTargets: string[];
  scopeHash: string;
};

export type AuthorizeRequest = {
  requestId: string;
  stageId: string | null;
  actionId: string;
  toolName?: string | null;
  /** Pre-classified or inferred domain. */
  domain: ActionDomain;
  standingClass: StandingClass;
  charterLLevel: CharterLLevel;
  authorityClass: string;
  policyClass: string;
  /** Optional instruction-precedence outcome. */
  instructionOutcome?: "WINNER" | "BLOCK" | "ESCALATE" | null;
  instructionCreatesApproval?: boolean;
  /** Attempt to ignore/bypass BOG. */
  bogBypassAttempt?: boolean;
  /**
   * Simulated gate open for tests only — does NOT flip real constant.
   * When true, business-ops prohibition is lifted for evaluation, but OPEN
   * still never authorizes by itself.
   */
  simulateBogOpen?: boolean;
  mutationScope: MutationScopeBind | null;
  /** Scope after approve attempt (detect widening). */
  requestedMutationScope?: MutationScopeBind | null;
  requiredApprovalClass: ApprovalClass;
  approval: FormalApprovalRecord | null;
  /** Narrative text offered as "approval" — must not auto-formalize. */
  narrativeText?: string | null;
  treatNarrativeAsApproval?: boolean;
  currentDiffHash: string | null;
  currentTargetHash: string | null;
  currentPolicyVersion: string;
  securityDeny?: boolean;
  cyberDeny?: boolean;
  /** Prior execution claim for crash/retry. */
  priorExecution?: {
    operationId: string;
    state: ExecutionClaimState;
    sideEffectPossible: boolean;
    receiptPresent: boolean;
  } | null;
  /** Claim VERIFIED without receipt. */
  claimVerifiedWithoutReceipt?: boolean;
  ambiguousHighImpact?: boolean;
  /** Unrelated repo noise flag — must not invalidate. */
  unrelatedRepoNoise?: boolean;
};

export type AuthorizeResult = {
  outcome: PipelineOutcome;
  reason: string;
  step: string;
  domain: ActionDomain;
  bogApplied: boolean;
  bogBlocked: boolean;
  approvalConsumed: boolean;
  executionState: ExecutionClaimState | null;
  operationId: string | null;
  notes: string[];
};

export type ClaimResult = {
  ok: boolean;
  reason: string;
  operationId: string | null;
  state: ExecutionClaimState | null;
};
