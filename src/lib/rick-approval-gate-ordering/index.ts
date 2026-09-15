/**
 * Rick Approval Gate Ordering & Authorization Semantics — Stage 1
 * Deterministic ordered authorize pipeline. Approval ≠ authority.
 */
export {
  APPROVAL_GATE_ORDERING_POLICY_VERSION,
  type ActionDomain,
  type StandingClass,
  type CharterLLevel,
  type ApprovalClass,
  type SubjectKind,
  type PipelineOutcome,
  type ExecutionClaimState,
  type FormalApprovalRecord,
  type MutationScopeBind,
  type AuthorizeRequest,
  type AuthorizeResult,
  type ClaimResult,
} from "./types";

export {
  isBusinessOperationsGateClosed,
  isBusinessOperationalDomain,
  bogClosedBlocksDomain,
  hashScope,
} from "./domains";

export {
  isAutoPolicyProgression,
  autoPolicyCannotAuthorizeConsequential,
  narrativeIsNotFormalApproval,
  materialApprovalInvalid,
  subjectBindingMismatch,
  scopeWidened,
  makeFormalApproval,
} from "./approvals";

export {
  __resetExecutionClaimsForTests,
  claimExecutionApproval,
  markExecutionAttempted,
  markExecutionVerified,
  markExecutionFailed,
  evaluateRetryAfterCrash,
  getClaim,
} from "./execution-state";

export { authorize, beginConsequentialAttempt } from "./pipeline";

export {
  adaptAutoPolicyProgression,
  adaptToolApproval,
  adaptHumanStageApproval,
} from "./adapters";

export {
  checkDurableRetryGuard,
  upsertDurableExecution,
  executionKey,
  __resetDurableExecutionLedgerForTests,
} from "./durable-execution-ledger";

export {
  hookBeforeConsequentialToolExecution,
  hookMarkToolAttempted,
  hookMarkToolOutcome,
  hookStageApprovalConsume,
  hookAutoPolicyProgressionIssued,
  hookMutationExecute,
  hookActionVerifiedClaim,
  hookControlCenterOrLinearApprove,
  hookMergeEligibility,
  hookContinuousControllerSensitive,
  hashArgs,
  type HookDecision,
} from "./hooks";

export { FIXTURES } from "./fixtures";
