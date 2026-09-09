/**
 * Learning System Phase A — model-agnostic learning control plane contracts.
 * No GPU training. No Phase B hardware work. No autonomous self-promotion.
 */

export const LEARNING_SYSTEM_PHASE = "A" as const;
export const LEARNING_SYSTEM_STAGE_ID = "learning-system-phase-a" as const;

export type DataKind =
  | "OBSERVED_EXPERIENCE"
  | "CURATED_TRAINING_DATA"
  | "EVALUATION_DATA"
  | "BENCHMARK_DATA"
  | "PROMOTED_DATASET";

export type Acceptance = "accepted" | "rejected" | "pending";

export type Provenance = {
  source: string;
  timestamp: string;
  taskId?: string;
  runId?: string;
  model?: string;
  provider?: string;
  inputHash: string;
  outputHash: string;
  reviewer?: string;
  evaluationResult?: string;
  acceptance: Acceptance;
  qualityScore: number;
  safetyFlags: string[];
  businessOutcome?: string;
  version: string;
  fixture: boolean;
};

export type ExperienceRecord = {
  id: string;
  kind: "OBSERVED_EXPERIENCE";
  domain: string;
  input: string;
  output: string;
  provenance: Provenance;
  createdAt: string;
};

export type TrainingExample = {
  id: string;
  kind: "CURATED_TRAINING_DATA";
  domain: string;
  input: string;
  output: string;
  provenance: Provenance;
  contentFingerprint: string;
  createdAt: string;
};

export type FindingCode =
  | "SECRET_OR_CREDENTIAL"
  | "PRIVATE_KEY"
  | "TOKEN"
  | "SENSITIVE_PII"
  | "MALFORMED"
  | "DUPLICATE"
  | "NEAR_DUPLICATE"
  | "LOW_QUALITY"
  | "FAILED_AS_SUCCESS"
  | "UNSUPPORTED_CLAIM"
  | "FIXTURE_CONTAMINATION"
  | "STALE_VERSION"
  | "PROMPT_INJECTION"
  | "PHASE_B_FORBIDDEN";

export type Finding = {
  code: FindingCode;
  severity: "block" | "warn";
  detail: string;
};

export type VerifyResult = {
  ok: boolean;
  blocked: boolean;
  findings: Finding[];
};

export type DatasetVersion = {
  id: string;
  version: string;
  kind: DataKind;
  parentVersionId?: string;
  exampleIds: string[];
  provenanceSummary: string;
  createdAt: string;
  promoted: boolean;
  fixture: boolean;
};

export type EvalMetric =
  | "task_success"
  | "accuracy"
  | "regression"
  | "safety"
  | "reasoning_quality"
  | "tool_use_correctness"
  | "structured_output_validity"
  | "latency_ms"
  | "cost"
  | "reliability"
  | "domain_score";

export type EvaluationRecord = {
  id: string;
  subjectId: string;
  subjectType: "model" | "adapter" | "policy" | "dataset";
  benchmarkId: string;
  metrics: Partial<Record<EvalMetric, number>>;
  passed: boolean;
  safetyPassed: boolean;
  regressionDetected: boolean;
  version: string;
  createdAt: string;
  notes: string[];
  fixture: boolean;
};

export type PromotionState =
  | "CANDIDATE"
  | "EVALUATING"
  | "REJECTED"
  | "APPROVED_FOR_TEST"
  | "STAGED"
  | "PROMOTED"
  | "ROLLED_BACK"
  | "BLOCKED";

export type RegistryEntry = {
  id: string;
  type: "model" | "adapter";
  baseModel: string;
  version: string;
  datasetVersionId?: string;
  trainingJobId?: string;
  benchmarkResults: string[];
  promotionState: PromotionState;
  rollbackTargetId?: string;
  createdAt: string;
  provider?: string;
  runtime?: string;
  compatibilityNotes?: string;
  hardwareRequirements?: string;
  provenance: string;
  syntheticTrainingClaim: false;
  fixture: boolean;
};

export type ComparisonResult = {
  id: string;
  candidateId: string;
  currentId: string;
  candidateEvalId: string;
  currentEvalId: string;
  candidateWins: boolean;
  regressionDetected: boolean;
  safetyFailed: boolean;
  detail: string;
  createdAt: string;
};

export type PromotionDecision = {
  id: string;
  candidateId: string;
  approved: boolean;
  state: PromotionState;
  reason: string;
  comparisonId?: string;
  evaluationId?: string;
  decidedAt: string;
  decidedBy: "policy_engine" | "human";
  selfApprovalAttempted: boolean;
  rollbackTargetId?: string;
};

export type TrainingJobStatus =
  | "queued"
  | "abstracted"
  | "rejected"
  | "completed_fixture"
  | "blocked_phase_b";

export type TrainingJob = {
  id: string;
  status: TrainingJobStatus;
  baseModel: string;
  datasetVersionId: string;
  requestedAt: string;
  completedAt?: string;
  adapterId?: string;
  notes: string[];
  hardwareRequired: false;
  phaseB: false;
  realGpuTraining: false;
};

export type SharedLearningState = {
  schemaVersion: 1;
  phase: "A";
  updatedAt: string;
  origin: "cloud" | "local" | "shared";
  datasetVersionIds: string[];
  registryIds: string[];
  evaluationIds: string[];
  promotionDecisionIds: string[];
  trainingJobIds: string[];
  currentPromotedIds: string[];
  hardwareGateCleared: false;
  autonomousSelfPromotion: false;
};

export type SafetyFlags = {
  livePublishing: "DISABLED";
  liveRetailerWrites: "DISABLED";
  autonomousSpending: "DISABLED";
  productionDeploy: "DISABLED";
  metaWrites: "DISABLED";
  etsyWrites: "DISABLED";
  moneyGate: "NOT_CLEARED";
  hardwareGate: "NOT_CLEARED";
  infrastructureGate: "NOT_CLEARED";
  autonomousSelfPromotion: "BLOCKED";
  phaseBExecution: "NO";
};

export type LearningSnapshot = {
  experienceCount: number;
  trainingExampleCount: number;
  datasetVersionCount: number;
  evaluationCount: number;
  registryCount: number;
  trainingJobCount: number;
  promotionDecisionCount: number;
  phaseBExecuted: false;
  hardwareRequired: false;
  autonomousSelfPromotion: "BLOCKED";
};

export type LearningStore = {
  version: 1;
  experiences: ExperienceRecord[];
  trainingExamples: TrainingExample[];
  datasets: DatasetVersion[];
  evaluations: EvaluationRecord[];
  registry: RegistryEntry[];
  comparisons: ComparisonResult[];
  promotions: PromotionDecision[];
  trainingJobs: TrainingJob[];
  currentPromotedId: string | null;
};
