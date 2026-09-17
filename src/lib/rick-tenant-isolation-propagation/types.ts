/**
 * TI-C2A — Ephemeral / request-scoped tenant context propagation.
 * APPROVED boundary only. Does NOT authorize C2B / C3–C5 / TI-D/E/F.
 * Does NOT set TENANT_ISOLATION_VERIFIED=YES. Does NOT open BOG / Decision D.
 * No durable tenant binding. No process-global currentTenant.
 */

export type C2APropagationCode =
  | "OK"
  | "TENANT_CONTEXT_MISSING"
  | "TENANT_CONTEXT_MISMATCH"
  | "TENANT_CONTEXT_AMBIGUOUS"
  | "UNTRUSTED_CONTEXT"
  | "FORGED_CONTEXT_ID"
  | "FORGED_PROVENANCE"
  | "FORGED_TENANT_ID"
  | "FORGED_TENANCY_MODE"
  | "PARTIAL_CONTEXT_REJECTED"
  | "CONTEXT_STALE"
  | "DESERIALIZED_UNTRUSTED"
  | "CAST_REJECTED"
  | "RECONCILE_REQUIRED"
  | "LEGACY_UNBOUND"
  | "TENANT_BINDING_UNKNOWN"
  | "BLOCKED_BY_C2B"
  | "BLOCKED_BY_TI_D"
  | "BLOCKED_BY_TI_E"
  | "AUTH_REQUIRED"
  | "HEALTH_PATH_UNBOUND"
  | "AUTHORITY_NOT_GRANTED";

export type C2AResultOk<T = unknown> = {
  ok: true;
  code: "OK";
  value: T;
};

export type C2AResultErr = {
  ok: false;
  code: Exclude<C2APropagationCode, "OK">;
  detail: string;
};

export type C2AResult<T = unknown> = C2AResultOk<T> | C2AResultErr;

export type LegacyDurableRecordStatus =
  | "LEGACY_UNBOUND"
  | "TENANT_BINDING_UNKNOWN"
  | "BLOCKED_BY_TI_D"
  | "RECONCILE_REQUIRED";

export type AuthenticatedIngressInput = {
  authenticated: boolean;
  principalId: string;
  userId: string;
  sessionId?: string;
  requestId?: string;
  /** Unauthenticated / health paths must not bind. */
  path?: string;
  /** Caller-supplied body/query/headers — inspected for forge attempts. */
  callerFields?: Record<string, unknown> | null;
};

/** Ephemeral in-memory queue item — not a durable store row. */
export type EphemeralQueueItem = {
  taskId: string;
  task: string;
  tenantId: string;
  contextId: string;
  parentContextId?: string;
};
