/**
 * TI-C1 — Tenant Context Enforcement Framework types.
 * Framework only. Does not authorize C2–C5 / TI-D/E/F.
 * Does not set TENANT_ISOLATION_VERIFIED=YES. Does not open BOG / Decision D.
 */

export const DEFAULT_TENANT_NAMESPACE = "rick" as const;

export const FIXTURE_TENANT_A = "TENANT_FIXTURE_A" as const;
export const FIXTURE_TENANT_B = "TENANT_FIXTURE_B" as const;

export const FIXTURE_LABELS = ["FIXTURE", "NOT_LIVE", "NOT_CUSTOMER"] as const;

export type TenancyMode = "SINGLE_OPERATOR" | "MULTI_TENANT_ENFORCEMENT";

export type AuthorityLayer =
  | "AUTHENTICATED_IDENTITY"
  | "TENANT_AUTHORIZATION"
  | "ACTION_AUTHORITY";

export type ContextMismatchCode =
  | "TENANT_CONTEXT_MISSING"
  | "TENANT_CONTEXT_UNKNOWN"
  | "TENANT_CONTEXT_AMBIGUOUS"
  | "TENANT_CONTEXT_MISMATCH"
  | "TENANCY_MODE_INVALID"
  | "PRINCIPAL_TENANT_MISMATCH"
  | "AUTHORITY_TENANT_MISMATCH"
  | "RESOURCE_TENANT_MISMATCH"
  | "CONTEXT_PROVENANCE_INVALID"
  | "CONTEXT_STALE"
  | "RECONCILE_REQUIRED"
  | "MALFORMED_TENANT_ID"
  | "MALFORMED_PRINCIPAL"
  | "MALFORMED_AUTHORITY_CONTEXT"
  | "UNTRUSTED_CONTEXT"
  | "FORGED_CONTEXT_ID"
  | "FORGED_PROVENANCE"
  | "CAST_REJECTED"
  | "DESERIALIZED_UNTRUSTED"
  | "PARTIAL_CONTEXT_REJECTED"
  | "BLOCKED_BY_TI_D"
  | "BLOCKED_BY_TI_E";

export type ContextProvenance = Readonly<{
  source:
    | "TRUSTED_INTERNAL_SINGLE_OPERATOR"
    | "TRUSTED_INTERNAL_TENANT"
    | "TEST_FIXTURE";
  constructedBy: string;
  boundary: "INTERNAL_TRUSTED" | "TEST_ONLY";
  notes?: string;
}>;

export type AuthorityContextBind = Readonly<{
  /** Opaque authority provenance / decision source — not caller override. */
  sourceId: string;
  layer: AuthorityLayer;
  /** Bound tenant for authority checks; must match tenantId when present. */
  boundTenantId?: string;
}>;

/**
 * Canonical immutable tenant security context (trusted only when sealed brand present).
 */
export type TenantSecurityContext = Readonly<{
  tenancyMode: TenancyMode;
  tenantId: string;
  principalId: string;
  userId: string;
  organizationId?: string;
  sessionId?: string;
  taskId?: string;
  runId?: string;
  workerId?: string;
  resourceId?: string;
  authorityContext: AuthorityContextBind;
  issuedAt: string;
  provenance: ContextProvenance;
  contextId: string;
  parentContextId?: string;
  requestId?: string;
  correlationId?: string;
}>;

export type TrustedTenantSecurityContext = TenantSecurityContext & {
  readonly __brand: "rick.tenantSecurityContext.v1";
};

export type ContextConstructionInput = {
  tenantId: string;
  principalId: string;
  userId: string;
  organizationId?: string;
  sessionId?: string;
  taskId?: string;
  runId?: string;
  workerId?: string;
  resourceId?: string;
  authorityContext: AuthorityContextBind;
  parentContextId?: string;
  requestId?: string;
  correlationId?: string;
  /** Optional issuedAt override for stale-context tests only. */
  issuedAt?: string;
  /** Max age ms for staleness (default none / generous). */
  maxAgeMs?: number;
  knownTenants?: ReadonlySet<string>;
  allowOnlyFixtures?: boolean;
};

export type ContextValidationOk = {
  ok: true;
  context: TrustedTenantSecurityContext;
};

export type ContextValidationErr = {
  ok: false;
  reason: ContextMismatchCode;
  detail: string;
};

export type ContextValidationResult = ContextValidationOk | ContextValidationErr;

export type GuardResult =
  | { ok: true; context: TrustedTenantSecurityContext }
  | { ok: false; reason: ContextMismatchCode; detail: string };

export type C1Decision = "ALLOW" | "DENY";

export type C1Receipt = Readonly<{
  receiptId: string;
  contextId?: string;
  tenantId?: string;
  principalId?: string;
  decision: C1Decision;
  reasonCode: ContextMismatchCode | "OK";
  provenance?: ContextProvenance;
  timestamp: string;
  resourceId?: string;
  authoritySourceId?: string;
  tenancyMode?: TenancyMode;
}>;

export type LetterLockStamp = Readonly<{
  TI_C1_CONTEXT_FRAMEWORK: "APPROVED";
  TI_C2_PROPAGATION: "NOT_AUTHORIZED";
  TI_C3_WORKER_TOOL_AUTHORIZATION: "NOT_AUTHORIZED";
  TI_C4_RESOURCE_ACCESS_WRAPPERS: "NOT_AUTHORIZED";
  TI_C5_CONTROL_CENTER_TENANT_VIEWS: "NOT_AUTHORIZED";
  TI_D_DATA_MIGRATION: "NOT_AUTHORIZED";
  TI_E_CREDENTIAL_CHANGES: "NOT_AUTHORIZED";
  TI_F_PRODUCTION_TENANT_USE: "NOT_AUTHORIZED";
  TENANT_ISOLATION_VERIFIED: "NO";
  BUSINESS_OPERATIONS_GATE: "CLOSED";
  GATE_OPEN_DECISION_C: "KEEP_CLOSED";
  LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED";
  AUTHORITY_EXPANSION: "NO";
  IMPLEMENTATION_STARTED: "YES";
  REAL_TENANT_MUTATIONS_EXECUTED: "NO";
}>;
