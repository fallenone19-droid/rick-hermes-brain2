/**
 * Feedback Loops Stage 1 — canonical contracts.
 * Expected vs actual learning. No money/publish execution.
 */

export type ConfidenceBand = "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";

export type ExpectationStatus = "OPEN" | "EVALUATED" | "CANCELLED";

export type OutcomeSource =
  | "LIVE_PLATFORM_DATA"
  | "MANUAL_INPUT"
  | "SYSTEM_RESULT"
  | "RESEARCH_EVIDENCE"
  | "DERIVED"
  | "UNKNOWN";

export type OutcomeStatus = "RECORDED" | "INVALID" | "SUPERSEDED";

export type ComparisonResult =
  | "EXCEEDED"
  | "MET"
  | "MISSED"
  | "INCONCLUSIVE"
  | "INCOMPARABLE"
  | "PENDING"
  | "MIXED_RESULTS";

export type ConfidenceChangeKind =
  | "CONFIDENCE_UP"
  | "CONFIDENCE_DOWN"
  | "NO_CHANGE"
  | "RESEARCH_REQUIRED";

export type FailureClass =
  | "MARKET_FAILURE"
  | "EXECUTION_FAILURE"
  | "TECHNICAL_FAILURE"
  | "DATA_FAILURE"
  | "CHANNEL_FAILURE"
  | "PRICING_FAILURE"
  | "UNKNOWN";

export type ValidationQuality =
  | "STRONG"
  | "MODERATE"
  | "WEAK"
  | "INCONCLUSIVE"
  | "UNKNOWN";

export type ValidationStatus =
  | "UNVALIDATED"
  | "VALIDATING"
  | "PARTIALLY_VALIDATED"
  | "VALIDATED"
  | "FAILED_VALIDATION"
  | "INCONCLUSIVE";

export type FeedbackEvidenceClass =
  | "HEURISTIC"
  | "RESEARCH_EVIDENCE"
  | "OBSERVED_OUTCOME"
  | "EXPERIMENT_VALIDATED";

export type LessonScope =
  | "PROJECT_SPECIFIC"
  | "OPPORTUNITY_SPECIFIC"
  | "CATEGORY_PATTERN"
  | "GENERAL"
  | "UNKNOWN";

export type LearningStrength =
  | "STRONG_LEARNING"
  | "MODERATE_LEARNING"
  | "WEAK_LEARNING"
  | "INCONCLUSIVE";

export type FeedbackAction =
  | "PROMOTION_RECOMMENDED"
  | "DEMOTION_RECOMMENDED"
  | "KILL_RECOMMENDED"
  | "REVISIT_RECOMMENDED"
  | "TREND_REFRESH_RECOMMENDED"
  | "RESEARCH_REFRESH_RECOMMENDED"
  | "AWAITING_DATA"
  | "NONE";

export type RickExpectation = {
  id: string;
  projectId?: string;
  opportunityId?: string;
  experimentId?: string;
  taskId?: string;
  researchRunId?: string;
  createdAt: string;
  /** Immutable after create — anti-hindsight */
  createdBy: string;
  metricName?: string;
  expectedValue?: number;
  expectedRange?: { min?: number; max?: number };
  expectedDirection?: "INCREASE" | "DECREASE" | "STABLE" | "UNKNOWN";
  qualitativeExpectation?: string;
  successThreshold?: number | string;
  failureThreshold?: number | string;
  unit?: string;
  dueAt?: string;
  evidenceRefs: string[];
  confidence: ConfidenceBand;
  rationale?: string;
  whatWouldChangeMind?: string;
  killCriteria?: string[];
  status: ExpectationStatus;
  /** Frozen snapshot — never mutate after first persist */
  frozen: true;
};

export type RickOutcome = {
  id: string;
  expectationId?: string;
  projectId?: string;
  opportunityId?: string;
  experimentId?: string;
  taskId?: string;
  observedAt: string;
  metricName?: string;
  actualValue?: number;
  actualUnit?: string;
  qualitativeResult?: string;
  revenue?: number;
  cost?: number;
  /** Always UNKNOWN when cost missing */
  profit?: number | "UNKNOWN";
  source: OutcomeSource;
  sourceRefs: string[];
  sampleSize?: number;
  visitors?: number;
  conversions?: number;
  limitations: string[];
  status: OutcomeStatus;
  failureClass?: FailureClass;
  timeWindow?: string;
  idempotencyKey?: string;
};

export type EvaluationRecord = {
  id: string;
  expectationId: string;
  outcomeIds: string[];
  evaluatedAt: string;
  result: ComparisonResult;
  validationQuality: ValidationQuality;
  flags: string[];
  reason: string;
  failureClass?: FailureClass;
  evidenceClass: FeedbackEvidenceClass;
  idempotencyKey: string;
};

export type ConfidenceChangeRecord = {
  id: string;
  opportunityId?: string;
  expectationId?: string;
  evaluationId?: string;
  at: string;
  oldConfidence: ConfidenceBand;
  newConfidence: ConfidenceBand;
  change: ConfidenceChangeKind;
  reason: string;
  outcomeIds: string[];
  evidenceIds: string[];
};

export type DecisionHistoryEntry = {
  id: string;
  at: string;
  opportunityId?: string;
  oldState: string;
  newState: string;
  trigger: string;
  action: FeedbackAction;
  outcomeIds: string[];
  evidenceIds: string[];
  evaluationIds: string[];
  reason: string;
};

export type FeedbackLesson = {
  id: string;
  at: string;
  opportunityId?: string;
  text: string;
  scope: LessonScope;
  strength: LearningStrength;
  outcomeIds: string[];
  evidenceIds: string[];
};

export type OpportunityFeedbackProfile = {
  opportunityId: string;
  opportunityTitle?: string;
  expectationIds: string[];
  outcomeIds: string[];
  evaluationIds: string[];
  confidenceHistory: ConfidenceChangeRecord[];
  statusHistory: DecisionHistoryEntry[];
  validationStatus: ValidationStatus;
  currentConfidence: ConfidenceBand;
  lessons: string[];
  killCriteria: string[];
  revisitCriteria: string[];
  latestAction: FeedbackAction;
  trendDirection?: string;
  validationResultSummary?: string;
  updatedAt: string;
};

export type FeedbackEventKind =
  | "EXPECTATION_CREATED"
  | "OUTCOME_RECORDED"
  | "EXPECTATION_MET"
  | "EXPECTATION_EXCEEDED"
  | "EXPECTATION_MISSED"
  | "OUTCOME_INCONCLUSIVE"
  | "CONFIDENCE_CHANGED"
  | "OPPORTUNITY_PROMOTED"
  | "OPPORTUNITY_DEMOTED"
  | "KILL_RECOMMENDED"
  | "REVISIT_RECOMMENDED"
  | "RESEARCH_REFRESH_TRIGGERED"
  | "TREND_REFRESH_TRIGGERED"
  | "LESSON_RECORDED"
  | "AWAITING_DATA"
  | "MIXED_RESULTS";

export type FeedbackEvent = {
  id: string;
  kind: FeedbackEventKind;
  at: string;
  opportunityId?: string;
  expectationId?: string;
  outcomeId?: string;
  message: string;
  significance: "routine" | "notable" | "important";
  payload?: Record<string, unknown>;
};

export type FeedbackAttentionKind =
  | "VALIDATION_FAILED"
  | "KILL_RECOMMENDED"
  | "STRATEGIC_REVIEW"
  | "OUTCOME_INCONCLUSIVE"
  | "MANUAL_DATA_REQUIRED"
  | "REVIEW_RECOMMENDED"
  | "APPROVAL_REQUIRED";

export type ProcessFeedbackResult = {
  evaluation: EvaluationRecord;
  confidenceChange?: ConfidenceChangeRecord;
  decision?: DecisionHistoryEntry;
  action: FeedbackAction;
  lesson?: FeedbackLesson;
  researchRefreshQueued: boolean;
  trendRefreshQueued: boolean;
  events: FeedbackEvent[];
  attentionIds: string[];
  profile: OpportunityFeedbackProfile;
  text: string;
};
