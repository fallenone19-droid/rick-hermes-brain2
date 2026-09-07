/**
 * Execution Engine Stage 1 — canonical contracts.
 * Safe local work only. No spend/publish/deploy/payments.
 */

export type ExecutionActionType =
  | "READ_FILE"
  | "WRITE_FILE"
  | "PATCH_FILE"
  | "CREATE_DIRECTORY"
  | "MOVE_FILE"
  | "RUN_COMMAND"
  | "RUN_TEST"
  | "RUN_BUILD"
  | "RUN_SCRIPT"
  | "GENERATE_ARTIFACT"
  | "GIT_INSPECT";

export type ExecutionMode = "DRY_RUN" | "APPLY_LOCAL";

export type ExecutionStatus =
  | "SUCCESS"
  | "FAILED"
  | "TIMEOUT"
  | "BLOCKED"
  | "PARTIAL"
  | "VERIFICATION_FAILED"
  | "APPROVAL_REQUIRED";

export type ExecutionErrorCategory =
  | "SYNTAX_ERROR"
  | "TEST_FAILURE"
  | "BUILD_FAILURE"
  | "DEPENDENCY_FAILURE"
  | "MISSING_FILE"
  | "PERMISSION_DENIED"
  | "TIMEOUT"
  | "POLICY_BLOCKED"
  | "ENVIRONMENT_FAILURE"
  | "VERIFICATION_FAILURE"
  | "NETWORK_BLOCKED"
  | "PATH_ESCAPE"
  | "UNKNOWN";

export type CommandRiskClass =
  | "SAFE_LOCAL"
  | "PACKAGE_INSTALL"
  | "GIT_INSPECT"
  | "GIT_MUTATE_REMOTE"
  | "NETWORK"
  | "DESTRUCTIVE"
  | "PRIVILEGE"
  | "SHELL_META"
  | "UNKNOWN_RISK";

export type VerificationCheckKind =
  | "FILE_EXISTS"
  | "CONTENT_MATCH"
  | "EXIT_ZERO"
  | "TEST_PASS"
  | "BUILD_PASS"
  | "ARTIFACT_EXISTS"
  | "HASH_MATCH"
  | "NO_UNEXPECTED_CHANGES"
  | "CUSTOM";

export type VerificationCheck = {
  kind: VerificationCheckKind;
  description: string;
  path?: string;
  pattern?: string;
  expectedHash?: string;
};

export type VerificationResult = {
  kind: VerificationCheckKind;
  description: string;
  passed: boolean;
  detail: string;
};

export type RetryPolicy = {
  maxRetries: number;
  backoffMs?: number;
};

export type ExecutionRequest = {
  id: string;
  taskId: string;
  projectId?: string;
  actionType: ExecutionActionType;
  description: string;
  workingDirectory?: string;
  command?: string;
  args?: string[];
  /** Relative to allowed root, or absolute under allowed root */
  targetPaths?: string[];
  /** For PATCH: search/replace pairs */
  patchOps?: Array<{ search: string; replace: string }>;
  /** For WRITE: file content */
  content?: string;
  timeoutMs?: number;
  retryPolicy?: RetryPolicy;
  verificationPlan?: VerificationCheck[];
  mode?: ExecutionMode;
  idempotencyKey?: string;
  createdAt: string;
  createdBy: string;
};

export type FileChangeRecord = {
  path: string;
  operation: "CREATE" | "WRITE" | "PATCH" | "MOVE" | "DELETE";
  beforeHash?: string;
  afterHash?: string;
  at: string;
  taskId: string;
  requestId: string;
};

export type ExecutionResult = {
  id: string;
  requestId: string;
  taskId: string;
  startedAt: string;
  completedAt: string;
  status: ExecutionStatus;
  exitCode?: number;
  changedFiles: string[];
  createdArtifacts: string[];
  stdoutSummary?: string;
  stderrSummary?: string;
  verification: {
    passed: boolean;
    checks: VerificationResult[];
  };
  retryCount: number;
  repairCycle?: number;
  errorCategory?: ExecutionErrorCategory;
  blockedReason?: string;
  commandRisk?: CommandRiskClass;
  mode: ExecutionMode;
  dryRunWouldApply?: string[];
  durationMs: number;
  isolationLabel?: string;
};

export type ArtifactRecord = {
  artifactId: string;
  taskId: string;
  projectId?: string;
  path: string;
  type: string;
  createdAt: string;
  hash: string;
  verificationStatus: "PENDING" | "VERIFIED" | "FAILED";
  requestId?: string;
};

export type ExecutionEventKind =
  | "EXECUTION_STARTED"
  | "FILE_CHANGED"
  | "TEST_STARTED"
  | "TEST_FAILED"
  | "TEST_PASSED"
  | "BUILD_STARTED"
  | "BUILD_PASSED"
  | "BUILD_FAILED"
  | "REPAIR_STARTED"
  | "REPAIR_LIMIT_REACHED"
  | "VERIFICATION_FAILED"
  | "VERIFICATION_PASSED"
  | "ARTIFACT_CREATED"
  | "EXECUTION_COMPLETED"
  | "EXECUTION_BLOCKED"
  | "EXECUTION_TIMEOUT"
  | "ORPHAN_RECOVERED";

export type ExecutionEvent = {
  id: string;
  kind: ExecutionEventKind;
  at: string;
  taskId?: string;
  requestId?: string;
  resultId?: string;
  message: string;
  significance: "routine" | "notable" | "important";
};

export type ToolReliabilityStat = {
  tool: string;
  taskType: string;
  workflow: string;
  successCount: number;
  failureCount: number;
  timeoutCount: number;
  recentFailureReasons: string[];
  updatedAt: string;
};

export type ExecutionLimits = {
  maxExecutionRetries: number;
  maxRepairCycles: number;
  maxChildTasks: number;
  maxRuntimeMs: number;
  maxStdoutBytes: number;
  maxFileReadBytes: number;
};

export const DEFAULT_EXECUTION_LIMITS: ExecutionLimits = {
  maxExecutionRetries: 2,
  maxRepairCycles: 3,
  maxChildTasks: 5,
  maxRuntimeMs: 60_000,
  maxStdoutBytes: 64_000,
  maxFileReadBytes: 512_000,
};

export type CodingAcceptanceResult = {
  status: "VERIFIED_COMPLETE" | "FAILED" | "PARTIAL";
  resultIds: string[];
  repairCycles: number;
  text: string;
};
