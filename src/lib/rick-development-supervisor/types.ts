/**
 * Rick Development Supervisor Stage 1 — contracts.
 * Builder ≠ Supervisor. External PASS requires OpenAI APPROVE + hash binding.
 */

export const DEVELOPMENT_SUPERVISOR_STAGE = 1 as const;
export const DEVELOPMENT_SUPERVISOR_POLICY_VERSION =
  "rick-development-supervisor/stage1/v1";
export const DEFAULT_MAX_REVISION_CYCLES = 3 as const;

export type SupervisorDecision =
  | "APPROVE"
  | "REVISE"
  | "BLOCK"
  | "ESCALATE";

export type AuthorityClass =
  | "DEVELOPMENT"
  | "SECURITY"
  | "AUTHORITY"
  | "BUSINESS_OPERATIONS"
  | "INFRASTRUCTURE";

export type RiskClass = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type ExecutionStatus =
  | "PENDING"
  | "RUNNING"
  | "COMPLETE"
  | "FAILED"
  | "BLOCKED";

export type SupervisorStatus =
  | "NONE"
  | "PENDING_REVIEW"
  | "APPROVED"
  | "REVISE_REQUIRED"
  | "BLOCKED"
  | "ESCALATED"
  | "PROVIDER_UNAVAILABLE";

export type ExternalStageStatus =
  | "NOT_PASS"
  | "PASS"
  | "BLOCKED"
  | "WAITING_HUMAN";

export type LinearIssueStatus =
  | "Backlog"
  | "Todo"
  | "In Progress"
  | "READY FOR APPROVAL"
  | "APPROVED"
  | "Done"
  | "Canceled";

export type SupervisorIssue = {
  code: string;
  severity: "info" | "warn" | "error" | "blocker";
  message: string;
  evidence?: string[];
};

export type SupervisorReviewPacket = {
  stageId: string;
  canonicalStageGoal: string;
  acceptanceCriteria: string[];
  authorityClass: AuthorityClass;
  sourceBaseCommit: string | null;
  sourceFinalCommit: string | null;
  diffHash: string;
  changedFiles: string[];
  exactDiff: string;
  testsRun: string[];
  testResults: Array<{
    id: string;
    passed: boolean;
    skipped?: boolean;
    detail?: string;
  }>;
  auditResults: Array<{ id: string; passed: boolean; detail?: string }>;
  failedAttempts: number;
  repairHistory: Array<{ attempt: number; summary: string; at: string }>;
  scopeVerification: {
    ok: boolean;
    detail: string;
    unexpectedFiles?: string[];
  };
  securityImpact: string[];
  authorityImpact: string[];
  receipts: string[];
  knownLimitations: string[];
  unresolvedWarnings: string[];
  deterministicValidationPass: boolean;
  scopeVerificationPass: boolean;
  requiredRegressionsPass: boolean;
};

export type SupervisorReviewResult = {
  stageId: string;
  decision: SupervisorDecision;
  severity: "info" | "warn" | "error" | "blocker";
  summary: string;
  issues: SupervisorIssue[];
  requiredChanges: string[];
  requiredRetests: string[];
  evidenceReviewed: string[];
  reviewedDiffHash: string;
  reviewId: string;
  provider: string;
  model: string;
  timestamp: string;
  nextAction: string;
};

export type NextStageSelection = {
  nextStageId: string | null;
  nextStageTitle: string | null;
  nextStageStatus: string | null;
  humanGate: boolean;
  riskClass: RiskClass;
  reason: string;
  outcome: "NEXT_STAGE" | "NO_NEXT_STAGE";
};

export type LinearProviderMode = "live" | "file";

export type LinearStageIssue = {
  issueId: string;
  stageId: string;
  title: string;
  status: LinearIssueStatus;
  goal: string;
  acceptanceCriteria: string[];
  requiredCapabilities: string[];
  forbiddenScope: string[];
  riskClass: RiskClass;
  humanApprovalRequired: boolean;
  previousStageSummary: string | null;
  openAIReviewId: string | null;
  canonicalStatus: string;
  updatedAt: string;
  createdAt: string;
  completionEvidence?: Record<string, unknown>;
  /** Live Linear identifier e.g. RICK-123 when provider=live */
  identifier?: string | null;
  /** Public Linear URL when provider=live */
  issueUrl?: string | null;
  provider?: LinearProviderMode;
};

export type IntegrationStatus =
  | "PASS"
  | "BLOCKED_EXTERNAL_INTEGRATION"
  | "NOT_CONFIGURED"
  | "FIXTURE"
  | "SKIPPED";

export type ProductionCloseoutResult = {
  productionSupervisorStatus: "PASS" | "PARTIAL" | "FAIL";
  liveOpenAIStatus: IntegrationStatus;
  openAIReviewId: string | null;
  openAIProvider: string | null;
  openAIModel: string | null;
  liveLinearStatus: IntegrationStatus;
  linearIssueId: string | null;
  linearIssueUrl: string | null;
  linearStatus: LinearIssueStatus | null;
  linearProvider: LinearProviderMode | null;
  duplicateCheck: "PASS" | "FAIL" | "SKIPPED";
  liveDiscordStatus: IntegrationStatus;
  stage2CanonicalStatus: string | null;
  stage2Started: false;
  knownLimitations: string[];
  approvalEventPathVerified: boolean;
  detail: string;
};

export type ExternalPassVerdict = {
  ok: boolean;
  externalStatus: ExternalStageStatus;
  reasons: string[];
  reviewedDiffHash: string | null;
  currentDiffHash: string | null;
  supervisorDecision: SupervisorDecision | null;
};

export type SupervisorPersistedState = {
  schemaVersion: 1;
  policyVersion: string;
  currentStageId: string | null;
  executionStatus: ExecutionStatus;
  supervisorStatus: SupervisorStatus;
  externalStageStatus: ExternalStageStatus;
  reviewCycle: number;
  maxRevisionCycles: number;
  latestReviewId: string | null;
  latestReviewedDiffHash: string | null;
  latestDecision: SupervisorDecision | null;
  revisionInstructions: {
    issues: SupervisorIssue[];
    requiredChanges: string[];
    requiredRetests: string[];
  } | null;
  nextStage: NextStageSelection | null;
  linearIssueId: string | null;
  linearIssueUrl: string | null;
  linearProvider: LinearProviderMode | null;
  latestReviewProvider: string | null;
  latestReviewModel: string | null;
  approvalState: {
    status: "NONE" | "READY_FOR_APPROVAL" | "APPROVED" | "CONSUMED";
    stageId: string | null;
    approvalId: string | null;
    approvedAt: string | null;
    consumedAt: string | null;
  };
  notificationState: { lastDeliveryKeys: string[] };
  knownLimitations: string[];
  productionCloseout?: ProductionCloseoutResult | null;
  updatedAt: string;
};

export type SupervisorReceipt = {
  receiptId: string;
  stageId: string;
  at: string;
  executionStatus: ExecutionStatus;
  supervisorStatus: SupervisorStatus;
  externalStageStatus: ExternalStageStatus;
  reviewId: string | null;
  reviewedDiffHash: string | null;
  decision: SupervisorDecision | null;
  nextStageId: string | null;
  linearIssueId: string | null;
  evidence: string[];
};
