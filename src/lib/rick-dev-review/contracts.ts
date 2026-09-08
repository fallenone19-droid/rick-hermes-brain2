/**
 * Rick Development Automation Bridge — Auto-Review contracts.
 * Fail closed. AI cannot override mandatory human gates.
 */

import type {
  BuildRoadmap,
  CommandResult,
  DevLane,
  StageSpec,
  StopPacket,
} from "@/lib/rick-dev-orchestrator/contracts";

export const REVIEW_POLICY_VERSION = "rick-dev-review/v1";

export const REVIEW_PROVIDER_NOT_CONFIGURED = "REVIEW_PROVIDER_NOT_CONFIGURED" as const;

export type ReviewDecisionKind =
  | "APPROVE"
  | "REJECT"
  | "NEEDS_REPAIR"
  | "HUMAN_REVIEW_REQUIRED";

export type ReviewIssue = {
  code: string;
  severity: "info" | "warn" | "error" | "blocker";
  message: string;
  evidence?: string[];
};

export type ReviewEvidenceItem = {
  kind: "smoke" | "audit" | "regression" | "security" | "autonomy" | "policy" | "other";
  label: string;
  result: "PASS" | "FAIL" | "UNKNOWN" | "SKIPPED";
  detail?: string;
};

export type ReviewRequest = {
  reviewId: string;
  stageId: string;
  stageName: string;
  lane: DevLane;
  runId: string;
  stageSpec: StageSpec | null;
  stopPacket: StopPacket | null;
  smokeResults: CommandResult[] | Array<{ command: string; result: string }>;
  auditResults: CommandResult[] | Array<{ command: string; result: string }>;
  regressionResults: CommandResult[] | {
    security: string;
    autonomy: string;
    relevantPriorStages: string;
  };
  securityState: string;
  autonomyState: string;
  filesChangedSummary: string[];
  scoresBefore: Record<string, number>;
  scoresProposed: Record<string, number>;
  knownBlockers: string[];
  /** Gates copied from RoadmapStage (optional JSON fields) */
  stageFlags: {
    automatedReviewAllowed?: boolean;
    requiresHumanReview?: boolean;
    moneyGate: boolean;
    hardwareGate: boolean;
    externalSetupGate: boolean;
    reviewAfter: boolean;
  };
  roadmapState: Pick<
    BuildRoadmap,
    | "roadmapVersion"
    | "currentStageId"
    | "hardwareConfirmed"
    | "infrastructureMoneyGateCleared"
  > & {
    stageStatuses: Array<{ id: string; status: string }>;
  };
  nextPlannedStage: {
    id: string;
    status: string;
    allowedAutoContinue: boolean;
    automatedReviewAllowed?: boolean;
    requiresHumanReview?: boolean;
    moneyGate: boolean;
  } | null;
  reviewPolicyVersion: string;
};

export type ReviewDecision = {
  reviewId: string;
  stageId: string;
  decision: ReviewDecisionKind;
  stageAccepted: boolean;
  scoreChangesAccepted: boolean;
  issues: ReviewIssue[];
  nextStageRecommendation: string | null;
  mayAutoApproveNextStage: boolean;
  humanActionRequired: boolean;
  reason: string;
  reviewEvidence: ReviewEvidenceItem[];
  provider: string;
  model?: string;
  timestamp: string;
  policyVersion: string;
  inputHash: string;
};

export type ReviewProviderRawResult = {
  ok: boolean;
  status?:
    | typeof REVIEW_PROVIDER_NOT_CONFIGURED
    | "OK"
    | "TIMEOUT"
    | "ERROR"
    | "MALFORMED"
    | "QUOTA"
    | "RATE_LIMITED";
  provider: string;
  model?: string;
  /** Structured partial decision fields from provider (may be incomplete) */
  raw?: Partial<ReviewDecision> & Record<string, unknown>;
  text?: string;
  error?: string;
};

export type StoredReviewRecord = {
  reviewId: string;
  stageId: string;
  runId: string;
  inputHash: string;
  policyVersion: string;
  /** Canonical STOP packet content hash when available. */
  stopPacketHash?: string | null;
  provider?: string;
  model?: string | null;
  validationResult?: "PASS" | "BLOCKED";
  requestSummary: {
    stageId: string;
    stageName: string;
    lane: string;
    runId: string;
    filesChangedCount: number;
    knownBlockersCount: number;
  };
  decision: ReviewDecision;
  createdAt: string;
  updatedAt: string;
};

export type AutoReviewResult = {
  ok: boolean;
  decision: ReviewDecision;
  text: string;
  idempotentReplay: boolean;
  roadmapApplied: boolean;
  providerStatus?: string;
};
