/**
 * Tenant Isolation Verification — TI-B types (verification tooling only).
 * Never certifies TENANT_ISOLATION_VERIFIED=YES. No live enforcement.
 */

export type TenantDimensionStatus =
  | "UNKNOWN"
  | "NOT_CONFIGURED"
  | "FIXTURE_ONLY"
  | "DIMENSION_PASS_FIXTURE"
  | "OBSERVED_SINGLE_PLANE"
  | "LOGICALLY_SCOPED"
  | "PARTIALLY_ISOLATED"
  | "NOT_ISOLATED"
  | "MISCONFIGURED"
  | "CROSS_TENANT_ACCESS_DETECTED"
  | "EXTERNAL_VERIFICATION_REQUIRED"
  | "EXTERNALLY_ENFORCED"
  | "DIMENSION_STALE"
  | "RECONCILE_REQUIRED"
  | "NOT_APPLICABLE"
  | "ISOLATION_VERIFIED";

export type CompositeResult =
  | "BLOCKED"
  | "FIXTURE_ONLY"
  | "NOT_PASS"
  | "RECONCILE_REQUIRED"
  /** Live composite PASS — does NOT set TENANT_ISOLATION_VERIFIED=YES (GAP-04). */
  | "PASS";

export type SharedComponentClass =
  | "DEDICATED"
  | "SHARED_BUT_SCOPED"
  | "SHARED_UNSCOPED"
  | "UNKNOWN"
  | "EXTERNAL_VERIFICATION_REQUIRED"
  | "NOT_CONFIGURED"
  /**
   * Host/shared residual accepted under ACCEPT_GAP_03_RESIDUAL_* only
   * (never via APPROVE_GAP_03_COMPOSITE_LIVE_PATH alone) — non-blocking for composite PASS.
   */
  | "RESIDUAL_ACCEPTED";

export type TenantIsolationDimension =
  | "TENANT_IDENTITY"
  | "TENANT_CONTEXT_BINDING"
  | "DATA_STORAGE"
  | "FILESYSTEM"
  | "MEMORY"
  | "VECTOR_RETRIEVAL"
  | "JOB_TASK"
  | "WORKER"
  | "TOOL_CAPABILITY"
  | "SECRET_CREDENTIAL"
  | "NETWORK_ENDPOINT"
  | "LOG_AUDIT"
  | "MONITORING_ALERT"
  | "RECOVERY_BACKUP"
  | "CACHE"
  | "TEMPORARY_ARTIFACT"
  | "CONTROL_CENTER_SESSION"
  | "AUTHORIZATION_APPROVAL"
  | "CROSS_TENANT_REFERENCE"
  | "DELETION_RETENTION";

export const ALL_TENANT_DIMENSIONS: TenantIsolationDimension[] = [
  "TENANT_IDENTITY",
  "TENANT_CONTEXT_BINDING",
  "DATA_STORAGE",
  "FILESYSTEM",
  "MEMORY",
  "VECTOR_RETRIEVAL",
  "JOB_TASK",
  "WORKER",
  "TOOL_CAPABILITY",
  "SECRET_CREDENTIAL",
  "NETWORK_ENDPOINT",
  "LOG_AUDIT",
  "MONITORING_ALERT",
  "RECOVERY_BACKUP",
  "CACHE",
  "TEMPORARY_ARTIFACT",
  "CONTROL_CENTER_SESSION",
  "AUTHORIZATION_APPROVAL",
  "CROSS_TENANT_REFERENCE",
  "DELETION_RETENTION",
];

export const DEFAULT_TENANT_NAMESPACE = "rick" as const;

export const FIXTURE_TENANT_A = "TENANT_FIXTURE_A" as const;
export const FIXTURE_TENANT_B = "TENANT_FIXTURE_B" as const;

export const FIXTURE_LABELS = ["FIXTURE", "NOT_LIVE", "NOT_CUSTOMER"] as const;

export type TenantLabels = {
  FIXTURE: true;
  NOT_LIVE: true;
  NOT_CUSTOMER: true;
};

export type TenantContext = {
  tenantId: string;
  principalId?: string;
  userId?: string;
  organizationId?: string;
  workerId?: string;
  taskId?: string;
  runId?: string;
  sessionId?: string;
  resourceId?: string;
};

export type TenantContextValidation =
  | { ok: true; context: TenantContext }
  | {
      ok: false;
      reason:
        | "MISSING_TENANT"
        | "UNKNOWN_TENANT"
        | "AMBIGUOUS_TENANT"
        | "DEFAULT_NAMESPACE_FALLBACK_BLOCKED";
      detail: string;
    };

export type EvidenceSourceKind =
  | "DIRECT_OBSERVATION"
  | "FIXTURE"
  | "READ_ONLY_INSPECTION"
  | "METADATA_ONLY"
  | "HUMAN_ACCEPTED_EXCLUSION";

export type Freshness = "FRESH" | "STALE" | "UNKNOWN";

export type EvidenceItem = {
  evidenceId: string;
  dimension: TenantIsolationDimension;
  source: EvidenceSourceKind;
  observedAt: string;
  freshness: Freshness;
  summary: string;
  details?: Record<string, unknown>;
  /** Human acceptance token for NOT_APPLICABLE — never auto-filled. */
  humanAcceptanceId?: string;
};

export type DimensionAttestation = {
  dimension: TenantIsolationDimension;
  status: TenantDimensionStatus;
  evidence: EvidenceItem[];
  notes: string[];
  gaps?: string[];
  notApplicable?: {
    recorded: boolean;
    humanAccepted: boolean;
    humanAcceptanceId?: string;
  };
};

export type SharedComponentInspection = {
  componentId: string;
  pathOrName: string;
  classification: SharedComponentClass;
  evidence: EvidenceItem[];
  notes: string[];
  /** True if inspection performed zero writes/creates/migrations. */
  sideEffectFree: true;
};

export type SecretMetadata = {
  present: boolean;
  configured: boolean;
  architectureClass: SharedComponentClass;
  providerOrType?: string;
  sourceClass?: string;
  /** Never populated with secret material. */
  secretValueIncluded: false;
};

export type CompositeEvaluation = {
  result: CompositeResult;
  /** false until GAP-04 ACCEPT; true only after durable ACCEPT issued. */
  tenantIsolationVerified: boolean;
  blockingReasons: string[];
  dimensions: DimensionAttestation[];
  sharedComponents: SharedComponentInspection[];
  generatedAt: string;
  notes: string[];
};

export type TenantIsolationAuthority = {
  TI_A_DESIGN: "APPROVED";
  TI_B_VERIFICATION_TOOLING: "APPROVED";
  TI_C_LIVE_ENFORCEMENT: "NOT_AUTHORIZED";
  TI_D_DATA_MIGRATION: "NOT_AUTHORIZED";
  TI_E_CREDENTIAL_CHANGES: "NOT_AUTHORIZED";
  TI_F_PRODUCTION_TENANT_USE: "NOT_AUTHORIZED";
  BUSINESS_OPERATIONS_GATE: "CLOSED";
  GATE_OPEN_DECISION_C: "KEEP_CLOSED";
  LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED";
  TENANT_ISOLATION_VERIFIED: "NO";
  AUTHORITY_EXPANSION: "NO";
  IMPLEMENTATION_STARTED: "YES";
  REAL_TENANT_MUTATIONS_EXECUTED: "NO";
  CL_C_PERSISTENT_CONNECTION: "NOT_AUTHORIZED";
  CL_D_NETWORK_TUNNEL_RELAY: "NOT_AUTHORIZED";
  CL_E_REMOTE_EXECUTION: "NOT_AUTHORIZED";
  CL_F_CREDENTIAL_MUTATION: "NOT_AUTHORIZED";
  LEGACY_DEFAULT_TENANT_NAMESPACE: typeof DEFAULT_TENANT_NAMESPACE;
  LEGACY_DEFAULT_IS_FALLBACK_FOR_MULTI_TENANT: "NO";
};

export type TenantIsolationReport = {
  reportId: string;
  generatedAt: string;
  stageId: "rick-tenant-isolation-verification-stage1";
  classification: "SENSITIVE_HUMAN_REQUIRED";
  composite: CompositeEvaluation;
  authority: TenantIsolationAuthority;
  fixtureLabels: readonly string[];
  knownGaps: string[];
};
