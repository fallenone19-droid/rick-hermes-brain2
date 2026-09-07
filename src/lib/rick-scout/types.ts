/**
 * Autonomous Opportunity Scout Stage 1 — types.
 * Research/planning autonomy only — no spend/publish/deploy.
 */

export type WorkTaskStatus =
  | "PLANNED"
  | "QUEUED"
  | "SCHEDULED"
  | "RUNNING"
  | "WAITING"
  | "BLOCKED"
  | "RETRYING"
  | "FAILED"
  | "COMPLETED"
  | "CANCELLED";

export type WorkTaskPriority = "LOW" | "NORMAL" | "HIGH" | "CRITICAL";

export type WorkTaskType =
  | "OPPORTUNITY_SCOUT"
  | "TREND_REFRESH"
  | "OPPORTUNITY_REVIEW"
  | "DATA_CLEANUP"
  | "DUPLICATE_DETECTION"
  | "REPORT_GENERATION"
  | "SCREEN_CANDIDATE"
  | "DEEP_RESEARCH"
  | "VALIDATION_PLAN"
  | "OTHER_SAFE_RESEARCH"
  | "LOCAL_EXECUTION"
  | "LOCAL_BUILD"
  | "LOCAL_TEST"
  | "LOCAL_REPAIR"
  | "GENERATE_ARTIFACT";

export type WorkTask = {
  taskId: string;
  title: string;
  description: string;
  type: WorkTaskType;
  projectId?: string;
  opportunityId?: string;
  researchRunId?: string;
  scoutRunId?: string;
  priority: WorkTaskPriority;
  status: WorkTaskStatus;
  createdAt: string;
  updatedAt: string;
  scheduledFor?: string;
  startedAt?: string;
  completedAt?: string;
  retryCount: number;
  maxRetries: number;
  blockedReason?: string;
  resultRef?: string;
  parentTaskId?: string;
  dependencies: string[];
  /** Depth from root scout task — anti-runaway. */
  depth: number;
  origin: "manual" | "scheduled" | "system" | "child";
  assignedWorkerType?: string; // future; unused in Stage 1
  leaseExpiresAt?: string;
  lastError?: string;
};

export type ScoutCadence =
  | "manual_only"
  | "every_hour"
  | "every_6_hours"
  | "daily"
  | "weekly"
  | "test_short";

export type OpportunityScoutConfig = {
  enabled: boolean;
  cadence: ScoutCadence;
  maxCandidatesPerRun: number;
  maxLiveQueries: number;
  maxPageFetches: number;
  maxResearchRuns: number;
  maxDeepResearchCandidates: number;
  maxChildTasksPerParent: number;
  maxTaskDepth: number;
  maxScoutRunsPerDay: number;
  /** ms between scheduler ticks when started */
  schedulerTickMs: number;
  significanceMinRankScore: number;
};

export type ScoutBudget = {
  maxSearchRequests: number;
  maxPageFetches: number;
  maxCandidates: number;
  maxDeepResearchCandidates: number;
  maxResearchRuns: number;
};

export type ScoutBudgetUsage = {
  searchesUsed: number;
  pagesFetched: number;
  candidatesConsidered: number;
  deepResearchUsed: number;
  researchRunsUsed: number;
  exhausted: boolean;
  exhaustedReason?: "BUDGET_EXHAUSTED";
};

export type CandidateNovelty =
  | "NEW"
  | "KNOWN"
  | "DUPLICATE"
  | "VARIANT"
  | "REVISIT";

export type ScoutCategory =
  | "digital_products"
  | "books_publishing"
  | "software_micro_saas"
  | "ai_assisted_services"
  | "templates"
  | "educational_products"
  | "content_businesses"
  | "creator_tools"
  | "business_utilities"
  | "niche_software"
  | "licensing_products"
  | "automation_products"
  | "printable_digital_assets"
  | "emerging_online_models"
  | "other";

export type PassiveClassification =
  | "PASSIVE_LIKE"
  | "SEMI_PASSIVE"
  | "ACTIVE"
  | "UNKNOWN";

export type MichaelEffort = "LOW" | "MEDIUM" | "HIGH" | "UNKNOWN";

export type RickExecutionFit =
  | "HIGH_AUTOMATION_FIT"
  | "MODERATE_AUTOMATION_FIT"
  | "LOW_AUTOMATION_FIT"
  | "UNKNOWN";

export type CapitalBand = "VERY_LOW" | "LOW" | "MODERATE" | "HIGH" | "UNKNOWN";

export type TimeToValidate = "SHORT" | "MEDIUM" | "LONG" | "UNKNOWN";

export type ScoreBasisKind =
  | "HEURISTIC"
  | "EVIDENCE_BACKED"
  | "EXPERIMENT_VALIDATED";

export type ScoutCandidate = {
  id: string;
  title: string;
  thesis: string;
  category: ScoutCategory;
  aliases: string[];
  normalizedKey: string;
  novelty: CandidateNovelty;
  memoryId?: string;
  screening?: ScreenResult;
  promoted?: boolean;
  deepResearchRunId?: string;
  trendProfileId?: string;
  rankScore?: number;
  scoreBasis: ScoreBasisKind;
  rejectionReason?: string;
};

export type ScreenResult = {
  pass: boolean;
  reasons: string[];
  demandEvidence: "present" | "weak" | "absent" | "unknown";
  competition: "low" | "moderate" | "high" | "unknown";
  startupComplexity: "low" | "moderate" | "high" | "unknown";
  capitalRequirement: CapitalBand;
  automationPotential: "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";
  timeToValidation: TimeToValidate;
  platformDependence: "low" | "moderate" | "high" | "unknown";
  policyRisk: "low" | "moderate" | "high" | "unknown";
  marginPotential: "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";
  rickCapabilityFit: RickExecutionFit;
  passiveClassification: PassiveClassification;
  michaelEffort: MichaelEffort;
  ongoingHumanWork: "LOW" | "MEDIUM" | "HIGH" | "UNKNOWN";
  maintenanceBurden: "LOW" | "MEDIUM" | "HIGH" | "UNKNOWN";
  basis: ScoreBasisKind;
};

export type ScoutValidationPlan = {
  hypothesis: string;
  test: string;
  metric: string;
  successThreshold: string;
  failureThreshold: string;
  budgetRequirement: string;
  timeRequirement: string;
  killCriteria: string[];
  /** If true, any spend/publish stays gated */
  requiresApproval: boolean;
  approvalReason?: string;
  status: "PLAN_CREATED" | "APPROVAL_REQUIRED" | "ZERO_COST_READY";
};

export type OpportunityMemoryRecord = {
  id: string;
  identity: string;
  normalizedKey: string;
  aliases: string[];
  category: ScoutCategory;
  firstSeen: string;
  lastSeen: string;
  researchRunIds: string[];
  trendProfileIds: string[];
  status:
    | "ACTIVE"
    | "WATCHING"
    | "REJECTED"
    | "KILLED"
    | "PROMOTED"
    | "VALIDATION_PLANNED";
  rejectionReason?: string;
  killCriteria: string[];
  revisitConditions: string[];
  validationStatus: string;
  lastTrendDirection?: string;
  lastRankScore?: number;
};

export type ScoutTrigger = "manual" | "scheduled" | "test";

export type ScoutRun = {
  id: string;
  startedAt: string;
  completedAt?: string;
  trigger: ScoutTrigger;
  mode: "live" | "fixture" | "mixed";
  status: "RUNNING" | "COMPLETED" | "FAILED" | "BUDGET_EXHAUSTED" | "PAUSED_SKIPPED";
  queryBudget: ScoutBudget;
  usage: ScoutBudgetUsage;
  candidatesFound: number;
  candidatesRejected: number;
  candidatesPromoted: number;
  researchRunIds: string[];
  topOpportunities: Array<{
    candidateId: string;
    title: string;
    novelty: CandidateNovelty;
    rankScore?: number;
    scoreBasis: ScoreBasisKind;
  }>;
  rejected: Array<{ candidateId: string; title: string; reason: string }>;
  warnings: string[];
  attentionItemIds: string[];
  eventIds: string[];
  workTaskId?: string;
  summary?: string;
  error?: string;
  lockHolder?: string;
};

export type ScoutEventKind =
  | "SCOUT_RUN_STARTED"
  | "CANDIDATE_DISCOVERED"
  | "CANDIDATE_REJECTED"
  | "OPPORTUNITY_PROMOTED"
  | "TREND_CHANGED"
  | "VALIDATION_PLAN_CREATED"
  | "SCOUT_RUN_COMPLETED"
  | "SCOUT_RUN_FAILED"
  | "BUDGET_EXHAUSTED"
  | "ATTENTION_RAISED"
  | "PROVIDER_FAILURE"
  | "TASK_RECOVERED";

export type ScoutEvent = {
  id: string;
  kind: ScoutEventKind;
  at: string;
  scoutRunId?: string;
  taskId?: string;
  opportunityId?: string;
  message: string;
  significance: "routine" | "notable" | "important";
  payload?: Record<string, unknown>;
};

export type AttentionKind =
  | "REVIEW_RECOMMENDED"
  | "APPROVAL_REQUIRED"
  | "STRATEGIC_DECISION"
  | "SECURITY_BLOCK";

export type AttentionItem = {
  id: string;
  kind: AttentionKind;
  title: string;
  detail: string;
  createdAt: string;
  scoutRunId?: string;
  opportunityId?: string;
  status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
};
