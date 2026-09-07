/**
 * Software Verification Stage 2 — contracts.
 * Local app + localhost browser workflows only.
 */
export type VerificationRunStatus =
  | "PLANNED"
  | "STARTING_APP"
  | "RUNNING"
  | "VERIFYING"
  | "REPAIRING"
  | "PASSED"
  | "FAILED"
  | "BLOCKED";

export type VerificationFinalResult =
  | "SOFTWARE_VERIFIED_LOCAL"
  | "SOFTWARE_VERIFIED_WITH_WARNINGS"
  | "SOFTWARE_NOT_VERIFIED"
  | "BROWSER_VERIFICATION_BLOCKED"
  | "STALE_VERIFICATION";

export type IssueSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";

export type StepType =
  | "NAVIGATE"
  | "CLICK"
  | "TYPE"
  | "SELECT"
  | "SUBMIT"
  | "WAIT_FOR"
  | "ASSERT_TEXT"
  | "ASSERT_ELEMENT"
  | "ASSERT_URL"
  | "ASSERT_STATE"
  | "ASSERT_DATA"
  | "RELOAD"
  | "RESTART_APP"
  | "SET_VIEWPORT"
  | "HTTP_REQUEST"
  | "CLI_RUN"
  | "EVAL";

export type VerificationStep = {
  id: string;
  type: StepType;
  description: string;
  selector?: string;
  text?: string;
  url?: string;
  value?: string;
  expected?: string;
  timeoutMs?: number;
  width?: number;
  height?: number;
  method?: string;
  path?: string;
  body?: string;
  command?: string;
  args?: string[];
  script?: string;
};

export type VerificationWorkflow = {
  id: string;
  projectId: string;
  name: string;
  critical: boolean;
  preconditions: string[];
  steps: VerificationStep[];
  expectedResults: string[];
  requirementIds: string[];
};

export type StepResult = {
  stepId: string;
  passed: boolean;
  detail: string;
  durationMs: number;
};

export type WorkflowResult = {
  workflowId: string;
  name: string;
  critical: boolean;
  passed: boolean;
  steps: StepResult[];
  severity?: IssueSeverity;
  error?: string;
};

export type RuntimeIssue = {
  severity: IssueSeverity;
  kind: "CONSOLE" | "NETWORK" | "DOM" | "LAYOUT" | "HEALTH" | "NAVIGATION" | "OTHER";
  message: string;
  redacted: true;
};

export type SoftwareVerificationRun = {
  id: string;
  projectId: string;
  projectType: string;
  status: VerificationRunStatus;
  baseUrl?: string;
  port?: number;
  pid?: number;
  workflowIds: string[];
  workflowResults: WorkflowResult[];
  startedAt?: string;
  completedAt?: string;
  browserMode: "CDP_CHROME_LOCAL" | "HTTP_ONLY" | "CLI_ONLY" | "UNAVAILABLE";
  consoleErrors: string[];
  networkErrors: string[];
  issues: RuntimeIssue[];
  screenshotRefs: string[];
  artifactIds: string[];
  codeHash: string;
  appArtifactHash?: string;
  repairCycles: number;
  finalResult: VerificationFinalResult;
  acceptanceTrace: Array<{
    requirementId: string;
    requirement: string;
    criterion: string;
    workflowId?: string;
    result: "PASS" | "FAIL" | "SKIP" | "PENDING";
    evidence: string;
  }>;
  warnings: string[];
  blockers: string[];
  apiIntegrationStatus:
    | "LOCAL_VERIFIED"
    | "MOCK_VERIFIED"
    | "LIVE_NOT_VERIFIED"
    | "LIVE_VERIFIED";
  technicallyVerified: boolean;
  marketValidated: false;
  stale: boolean;
  idempotencyKey?: string;
};

export type VerificationLimits = {
  maxWorkflowRetries: number;
  maxRepairCycles: number;
  maxAppRestarts: number;
  maxVerificationRuntimeMs: number;
  maxScreenshots: number;
  maxConsoleErrorsStored: number;
};

export const DEFAULT_VERIFICATION_LIMITS: VerificationLimits = {
  maxWorkflowRetries: 2,
  maxRepairCycles: 3,
  maxAppRestarts: 4,
  maxVerificationRuntimeMs: 180_000,
  maxScreenshots: 8,
  maxConsoleErrorsStored: 40,
};

export type LocalOriginPolicy = {
  allowedHosts: string[];
  allowedProtocols: string[];
};

export const LOCAL_ORIGIN_POLICY: LocalOriginPolicy = {
  allowedHosts: ["127.0.0.1", "localhost"],
  allowedProtocols: ["http:", "https:"],
};
