/**
 * Multi-Agent Workers Stage 1 — contracts.
 * Rick remains manager. Workers execute bounded assignments only.
 */
export type WorkerType =
  | "RESEARCH"
  | "CODING"
  | "VERIFICATION"
  | "WRITING"
  | "ANALYSIS"
  | "MEDIA"
  | "GENERAL";

export type WorkerStatus =
  | "AVAILABLE"
  | "BUSY"
  | "DEGRADED"
  | "OFFLINE"
  | "DISABLED"
  | "NOT_CONFIGURED";

export type ExecutionLocation = "LOCAL" | "CLOUD" | "AUTO" | "UNAVAILABLE";

export type WorkerDefinition = {
  id: string;
  type: WorkerType;
  name: string;
  capabilities: string[];
  allowedTools: string[];
  deniedTools: string[];
  maxConcurrentTasks: number;
  defaultTimeoutMs: number;
  status: WorkerStatus;
  executionLocation: ExecutionLocation;
  modelProvider?: string;
  modelName?: string;
  costTier: "LOW" | "MEDIUM" | "HIGH";
};

export type WorkerTaskStatus =
  | "QUEUED"
  | "ASSIGNED"
  | "RUNNING"
  | "WAITING"
  | "FAILED"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED"
  | "TIMEOUT"
  | "STALLED";

export type WorkerTask = {
  id: string;
  parentTaskId?: string;
  projectId?: string;
  opportunityId?: string;
  scoutRunId?: string;
  workTaskId?: string;
  workerType: WorkerType;
  assignedWorkerId?: string;
  objective: string;
  inputs: {
    refs: string[];
    contextSummary?: string;
    fixture?: string;
  };
  constraints: string[];
  acceptanceCriteria: string[];
  allowedTools: string[];
  timeoutMs: number;
  status: WorkerTaskStatus;
  depth: number;
  retryCount: number;
  maxRetries: number;
  retryReason?: string;
  dependsOn: string[];
  failureType?: FailureType;
  cost: WorkerCost;
  heartbeat?: {
    startedAt?: string;
    lastActivityAt?: string;
    phase?: string;
  };
  resultId?: string;
  acceptance?: RickAcceptance;
  createdAt: string;
  updatedAt: string;
  idempotencyKey?: string;
  origin: "rick_manager" | "scout" | "software_factory" | "system" | "smoke";
};

export type FailureType =
  | "WORKER_FAILURE"
  | "TOOL_FAILURE"
  | "ENVIRONMENT_FAILURE"
  | "TASK_SPEC_FAILURE"
  | "VERIFICATION_FAILURE"
  | "POLICY_BLOCK"
  | "CAPABILITY_MISMATCH"
  | "TIMEOUT"
  | "STALLED"
  | "NO_CAPABLE_WORKER";

export type WorkerCost = {
  runtimeMs: number;
  apiCalls: number;
  braveRequests: number;
  tokensEstimate?: number;
  notes: string[];
};

export type WorkerResultStatus = "SUCCESS" | "PARTIAL" | "FAILED" | "BLOCKED";

export type WorkerConfidence = "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";

export type WorkerResult = {
  id: string;
  workerTaskId: string;
  workerId: string;
  status: WorkerResultStatus;
  summary: string;
  outputs: {
    artifactRefs?: string[];
    fileRefs?: string[];
    researchRunRefs?: string[];
    evidenceRefs?: string[];
  };
  verificationSuggested?: string[];
  warnings: string[];
  confidence: WorkerConfidence;
  needsAdditionalWork?: string;
  memoryUpdateSuggestion?: string;
  completedAt: string;
  idempotencyKey?: string;
};

export type RickAcceptance =
  | "ACCEPTED"
  | "REJECTED"
  | "NEEDS_REPAIR"
  | "NEEDS_VERIFICATION"
  | "NEEDS_MORE_EVIDENCE"
  | "PENDING";

export type ConcurrencyLimits = {
  globalMaxWorkers: number;
  maxWorkersPerProject: number;
  maxTasksPerWorker: number;
  maxConcurrentResearch: number;
  maxConcurrentExecution: number;
  maxWorkerTaskDepth: number;
  maxChildTasksPerParent: number;
  maxTasksPerRun: number;
  dailyTaskCap: number;
};

export const DEFAULT_CONCURRENCY: ConcurrencyLimits = {
  globalMaxWorkers: 3,
  maxWorkersPerProject: 2,
  maxTasksPerWorker: 1,
  maxConcurrentResearch: 2,
  maxConcurrentExecution: 2,
  maxWorkerTaskDepth: 3,
  maxChildTasksPerParent: 4,
  maxTasksPerRun: 12,
  dailyTaskCap: 40,
};

export type WorkerReliabilitySample = {
  workerId: string;
  workerType: WorkerType;
  taskKind: string;
  success: number;
  failure: number;
  timeout: number;
  policyBlock: number;
  verificationReject: number;
  sampleSize: number;
  note: string;
};

export type ManagerPauseState = {
  paused: boolean;
  reason?: string;
  updatedAt: string;
};
