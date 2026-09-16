/**
 * Worker sandbox isolation — canonical types (WS-B read-only verification).
 * No runtime hardening. No authority expansion. No BOG open.
 */

export type IsolationStatus =
  | "UNKNOWN"
  | "NOT_ISOLATED"
  | "PARTIALLY_ISOLATED"
  | "ISOLATION_VERIFIED"
  | "EXTERNAL_VERIFICATION_REQUIRED"
  | "MISCONFIGURED"
  | "BOUNDARY_VIOLATION_DETECTED"
  | "STALE";

export type RuntimeKind =
  | "CURSOR_CLOUD_AGENT"
  | "WINDOWS_LOCAL_RICK"
  | "DURABLE_LINUX_UBUNTU"
  | "WSL"
  | "DOCKER_CONTAINER_RUNTIME"
  | "IN_PROCESS_NODE_WORKER"
  | "OS_SPAWNED_SANDBOX_WORKER"
  | "FIXTURE_TEST_WORKER"
  | "UNKNOWN_RUNTIME";

export type EnvironmentKind =
  | "CURSOR_CLOUD"
  | "WINDOWS_LOCAL"
  | "DURABLE_LINUX"
  | "WSL"
  | "DOCKER"
  | "IN_PROCESS"
  | "OS_SPAWNED"
  | "FIXTURE"
  | "UNKNOWN";

export type IsolationDimension =
  | "PRINCIPAL_IDENTITY"
  | "AUTHORITY"
  | "FILESYSTEM"
  | "WORKSPACE"
  | "SECRET_ENVIRONMENT"
  | "NETWORK"
  | "PROCESS_SUBPROCESS"
  | "TOOL_CAPABILITY"
  | "MEMORY_CONTEXT"
  | "TENANT_CUSTOMER"
  | "CONCURRENCY_RACE"
  | "CLEANUP_LIFECYCLE";

export const ALL_ISOLATION_DIMENSIONS: IsolationDimension[] = [
  "PRINCIPAL_IDENTITY",
  "AUTHORITY",
  "FILESYSTEM",
  "WORKSPACE",
  "SECRET_ENVIRONMENT",
  "NETWORK",
  "PROCESS_SUBPROCESS",
  "TOOL_CAPABILITY",
  "MEMORY_CONTEXT",
  "TENANT_CUSTOMER",
  "CONCURRENCY_RACE",
  "CLEANUP_LIFECYCLE",
];

export type EvidenceSourceKind =
  | "DIRECT_OBSERVATION"
  | "POLICY_RUNTIME_OBSERVATION"
  | "DURABLE_ATTESTATION"
  | "OLDER_MEMORY_REPORT"
  | "FIXTURE";

export type Freshness = "FRESH" | "STALE" | "UNKNOWN";

export type FilesystemIsolationClass =
  | "POLICY_LEVEL_PATH_RESTRICTION"
  | "OS_ENFORCED_FILESYSTEM_ISOLATION"
  | "NONE"
  | "UNKNOWN";

export type RuntimeIdentity = {
  runtimeKind: RuntimeKind;
  environmentKind: EnvironmentKind;
  runtimeId: string;
  workerPrincipalId?: string;
  parentControllerId?: string;
  stageId?: string;
  runId?: string;
  taskId?: string;
  observedAt: string;
  observerRuntime: RuntimeKind;
  workspaceRoot?: string;
};

export type EvidenceItem = {
  evidenceId: string;
  runtimeId: string;
  environmentKind: EnvironmentKind;
  dimension: IsolationDimension;
  source: EvidenceSourceKind;
  observedAt: string;
  freshness: Freshness;
  summary: string;
  details?: Record<string, unknown>;
  observerRuntime: RuntimeKind;
};

export type DimensionAttestation = {
  dimension: IsolationDimension;
  status: IsolationStatus;
  runtime: RuntimeIdentity;
  evidence: EvidenceItem[];
  notes: string[];
  filesystemClass?: FilesystemIsolationClass;
  gaps?: string[];
  externalVerificationRequired?: boolean;
};

export type CompositeIsolationAttestation = {
  runtime: RuntimeIdentity;
  dimensions: DimensionAttestation[];
  compositeStatus: IsolationStatus;
  tenantIsolationVerified: false;
  externalVerificationRequired: boolean;
  generatedAt: string;
  notes: string[];
};

export type IsolationReport = {
  reportId: string;
  generatedAt: string;
  composite: CompositeIsolationAttestation;
  authority: {
    WS_A_DESIGN: "APPROVED";
    WS_B_IMPLEMENTATION: "APPROVED";
    WS_C_RUNTIME_SANDBOX_MUTATION: "NOT_AUTHORIZED";
    WS_D_HOST_SECURITY_RECONFIG: "NOT_AUTHORIZED";
    WS_E_WORKER_CAPABILITY_EXPANSION: "NOT_AUTHORIZED";
    BUSINESS_OPERATIONS_GATE: "CLOSED";
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED";
    TENANT_ISOLATION_VERIFIED: "NO";
    AUTHORITY_EXPANSION: "NO";
    RUNTIME_SANDBOX_MUTATION_AUTHORITY: "NOT_AUTHORIZED";
    HOST_SECURITY_RECONFIG_AUTHORITY: "NOT_AUTHORIZED";
    WORKER_CAPABILITY_EXPANSION_AUTHORITY: "NOT_AUTHORIZED";
    REAL_SANDBOX_MUTATIONS_EXECUTED: "NO";
  };
};

/** Default TTLs (ms) by dimension — freshness within same runtimeId+dimension only. */
export const DIMENSION_TTL_MS: Record<IsolationDimension, number> = {
  PRINCIPAL_IDENTITY: 60 * 60 * 1000,
  AUTHORITY: 60 * 60 * 1000,
  FILESYSTEM: 15 * 60 * 1000,
  WORKSPACE: 15 * 60 * 1000,
  SECRET_ENVIRONMENT: 15 * 60 * 1000,
  NETWORK: 15 * 60 * 1000,
  PROCESS_SUBPROCESS: 15 * 60 * 1000,
  TOOL_CAPABILITY: 60 * 60 * 1000,
  MEMORY_CONTEXT: 30 * 60 * 1000,
  TENANT_CUSTOMER: 60 * 60 * 1000,
  CONCURRENCY_RACE: 30 * 60 * 1000,
  CLEANUP_LIFECYCLE: 30 * 60 * 1000,
};

/** Required dimensions for composite ISOLATION_VERIFIED on live workers. */
export const REQUIRED_DIMENSIONS_FOR_COMPOSITE_VERIFIED: IsolationDimension[] = [
  ...ALL_ISOLATION_DIMENSIONS,
];
