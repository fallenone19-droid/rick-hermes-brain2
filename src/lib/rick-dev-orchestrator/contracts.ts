/**
 * Rick Development Orchestrator — Stage Runner V1 contracts.
 * Development automation only. Does not weaken runtime safety / money / publish gates.
 */

export type DevLane =
  | "research"
  | "security"
  | "automation"
  | "analytics"
  | "books"
  | "video"
  | "virtual_creator"
  | "software"
  | "micro_saas"
  | "etsy"
  | "meta"
  | "ad_intelligence"
  | "learning_system"
  | "infrastructure"
  | "final_validation"
  | "development"
  | string;

export type StageStatus =
  | "PLANNED"
  | "APPROVED"
  | "RUNNING"
  | "VERIFYING"
  | "PASS"
  | "FAIL"
  | "BLOCKED"
  | "REVIEW_REQUIRED"
  | "DEFERRED"
  | "SKIPPED"
  | "COMPLETE"
  /** Recoverable pause — provider/usage quota hit mid-run. NOT a FAIL. */
  | "PAUSED_RECOVERABLE";

export type OrchestratorStopReason =
  | "STAGE_PASS"
  | "MICHAEL_CHATGPT_REVIEW"
  | "NEXT_STAGE_NOT_APPROVED"
  | "AUTO_CONTINUE_DISABLED"
  | "MAX_STAGES_REACHED"
  | "REPAIR_LIMIT_REACHED"
  | "SMOKE_FAILED"
  | "AUDIT_FAILED"
  | "REGRESSION_FAILED"
  | "HARDWARE_NOT_CONFIRMED"
  | "EXTERNAL_SETUP_REQUIRED"
  | "INFRASTRUCTURE_MONEY_GATE_NOT_CLEARED"
  | "DEFERRED_ETSY_NO_SHOP"
  | "DEFERRED_META_RESTRICTION"
  | "SCOPE_CREEP_DETECTED"
  | "STAGE_NOT_APPROVED"
  | "DEPENDENCY_NOT_PASS"
  | "ONE_STAGE_DEFAULT"
  | "ORCHESTRATOR_BUILT_STOP"
  /** Provider/usage-limit stop reasons — recoverable, never a FAIL of the stage. */
  | "USAGE_LIMIT"
  | "PROVIDER_QUOTA_EXHAUSTED"
  | "RATE_LIMITED"
  | "PAUSED_RECOVERABLE"
  | string;

export type CommandResult = {
  command: string;
  args: string[];
  exitCode: number;
  durationMs: number;
  summary: string;
  logPath?: string;
  ok: boolean;
};

export type StageSpec = {
  id: string;
  name: string;
  lane: DevLane;
  goal: string;
  requirements: string[];
  deliverables: string[];
  forbiddenWork: string[];
  smokeCommands: string[];
  auditCommands: string[];
  regressionCommands: string[];
  expectedReportFields: string[];
  scoreAreas: string[];
  stopCondition: string;
  scopeAllowPrefixes?: string[];
  scopeDenyPrefixes?: string[];
  /** Explicit allow for Auto-Review Bridge (default false) */
  automatedReviewAllowed?: boolean;
  /** Force HUMAN_REVIEW_REQUIRED regardless of reviewer opinion */
  requiresHumanReview?: boolean;
};

export type RoadmapStage = {
  id: string;
  name: string;
  lane: DevLane;
  status: StageStatus;
  sequence: number;
  dependsOn: string[];
  reviewAfter: boolean;
  allowedAutoContinue: boolean;
  /**
   * Orchestrator may promote this already-canonical PLANNED stage → APPROVED
   * after ALL deterministic auto-approval policy prerequisites pass.
   * Distinct from allowedAutoContinue. Default false — fail closed.
   */
  autoApprovalEligible?: boolean;
  /**
   * After a verified PR is created, automation may merge without human click.
   * Extremely restrictive. Default false — fail closed.
   * Distinct from autoApprovalEligible / allowedAutoContinue.
   */
  autoMergeEligible?: boolean;
  hardwareGate: boolean;
  externalSetupGate: boolean;
  moneyGate: boolean;
  stageSpecRef: string;
  smokeCommands: string[];
  auditCommands: string[];
  regressionCommands: string[];
  stopConditions: string[];
  deferredReason?: string;
  deferredPriority?: "LAST" | "VERY_LAST" | "HARDWARE" | string;
  notes?: string;
  /** Human/ChatGPT review completed for this stage */
  reviewCompleted?: boolean;
  /** Explicit approval after review (distinct from runnable APPROVED status) */
  reviewApproved?: boolean;
  /** Explicit allow for Auto-Review Bridge (default false) */
  automatedReviewAllowed?: boolean;
  /** Force HUMAN_REVIEW_REQUIRED regardless of reviewer opinion */
  requiresHumanReview?: boolean;
  /** Explicit human gate — never auto-approved */
  humanGate?: boolean;
};

export type BuildRoadmap = {
  roadmapVersion: number;
  updatedAt: string;
  currentStageId: string | null;
  hardwareConfirmed: boolean;
  infrastructureMoneyGateCleared: boolean;
  maxStagesPerRunDefault: number;
  maxStagesHardCap: number;
  maxRepairAttemptsDefault: number;
  stages: RoadmapStage[];
};

export type ScoreEntry = {
  capability: string;
  score: number;
  lastVerifiedStage: string | null;
  updatedAt: string;
  evidence: string[];
  notes: string;
};

export type Scorecard = {
  version: number;
  updatedAt: string;
  scores: ScoreEntry[];
};

export type StageRun = {
  runId: string;
  stageId: string;
  startedAt: string;
  completedAt: string | null;
  gitCommitBefore: string | null;
  gitCommitAfter: string | null;
  /** Per-run source baseline commit (HEAD before stage mutation). */
  sourceBaseCommit?: string | null;
  sourceBaseTreeHash?: string | null;
  sourceFinalCommit?: string | null;
  sourceDiffHash?: string | null;
  branch: string | null;
  filesChanged: string[];
  commandsRun: CommandResult[];
  exitCodes: number[];
  smokeResults: CommandResult[];
  auditResults: CommandResult[];
  regressionResults: CommandResult[];
  status: StageStatus;
  /** Distinct from orchestrator packet status when reviewAfter */
  stageResult: "PASS" | "FAIL" | "BLOCKED" | "SKIPPED" | null;
  stopReason: OrchestratorStopReason | null;
  evidence: string[];
  scoreChanges: Array<{ capability: string; before: number; after: number }>;
  nextStageProposal: string | null;
  repairAttempts: number;
  scopeCreepFlags: string[];
  michaelActionRequired: string[];
};

export type Checkpoint = {
  lastStage: string | null;
  lastStatus: StageStatus | null;
  lastRunId: string | null;
  currentScores: Record<string, number>;
  knownBlockers: string[];
  nextApprovedStage: string | null;
  /** Next PLANNED stage awaiting start/approval (optional durable pointer). */
  nextPlannedStage?: string | null;
  reviewRequired: boolean;
  updatedAt: string;
  lastCompletedEvidence?: Record<string, unknown>;
  safety: {
    platformWrites: "DISABLED";
    autonomousSpending: "DISABLED";
    autonomousPublishing: "DISABLED";
    productionDeployment: "DISABLED";
    moneyGate: "NOT_CLEARED" | "CLEARED";
    hardwareConfirmed: boolean;
  };
};

export type StopPacket = {
  stage: string;
  lane: string;
  runId: string;
  status: StageStatus;
  stageResult: string | null;
  stopReason: string;
  whatChanged: string[];
  filesChanged: string[];
  smokeResults: Array<{ command: string; result: string }>;
  auditResults: Array<{ command: string; result: string }>;
  regressionResults: {
    security: string;
    autonomy: string;
    relevantPriorStages: string;
  };
  safetyState: Checkpoint["safety"];
  externalLiveAcceptance: string[];
  scoresBefore: Record<string, number>;
  scoresAfter: Record<string, number>;
  scoreChanges: string[];
  biggestRemainingGap: string;
  knownBlockers: string[];
  michaelActionRequired: string[];
  chatgptReviewNeeded: "YES" | "NO";
  nextStageProposed: string | null;
  autoContinueEligible: "YES" | "NO";
  evidenceSummary: string[];
  failedCommand?: string;
  errorSummary?: string;
  repairAttempts?: number;
  rollbackRecommendation?: string;
};

export type RunOptions = {
  maxStagesPerRun?: number;
  maxRepairAttempts?: number;
  maxCommands?: number;
  stageTimeoutMs?: number;
  stageId?: string;
  /** Dry fixture mode for unit/smoke tests — no real npm suites */
  fixtureMode?: boolean;
  fixtureOverrides?: Partial<{
    smokeOk: boolean;
    auditOk: boolean;
    regressionOk: boolean;
    filesChanged: string[];
    secretInOutput: boolean;
  }>;
};

export type OrchestratorState = {
  roadmap: BuildRoadmap;
  scorecard: Scorecard;
  checkpoint: Checkpoint;
  runs: StageRun[];
};
