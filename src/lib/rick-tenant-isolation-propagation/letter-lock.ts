/**
 * TI-C2B letter locks — C2A + C2B APPROVED; C3–C5 / E / F / BOG locked.
 */
export function c2aLetterLockStamp() {
  return c2bLetterLockStamp();
}

/** Canonical stamp after APPROVE_TI_C2B_IMPLEMENTATION (+ C3/C4 when approved). */
export function c2bLetterLockStamp() {
  return Object.freeze({
    TI_C1_CONTEXT_FRAMEWORK: "APPROVED" as const,
    TI_C1_IMPLEMENTATION_RESULT: "PASS" as const,
    TI_C2A_EPHEMERAL_PROPAGATION: "APPROVED" as const,
    TI_C2B_DURABLE_PROPAGATION: "APPROVED" as const,
    TI_C3_WORKER_TOOL_AUTHORIZATION: "APPROVED" as const,
    TI_C4_RESOURCE_ACCESS_WRAPPERS: "APPROVED" as const,
    TI_C5_CONTROL_CENTER_TENANT_VIEWS: "APPROVED" as const,
    /** Data migration letters already PASS; stamp notes D complete for C2B. */
    TI_D_DATA_MIGRATION: "PASS" as const,
    TI_E_CREDENTIAL_CHANGES: "APPROVED" as const,
    TI_F_PRODUCTION_TENANT_USE: "APPROVED" as const,
    TENANT_ISOLATION_VERIFIED: "NO" as const,
    BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
    GATE_OPEN_DECISION_C: "KEEP_CLOSED" as const,
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" as const,
    AUTHORITY_EXPANSION: "NO" as const,
    REAL_TENANT_MUTATIONS_EXECUTED: "NO" as const,
    IMPLEMENTATION_STARTED: "YES" as const,
    IMPLEMENTATION_AUTHORIZED_SCOPE:
      "C2A_AND_C2B_AND_C3_AND_C4_AND_C5_AND_E_AND_F" as const,
  });
}

export const C2A_AUTHORITY_WALL = Object.freeze({
  contextPropagationGrantsActionAuthority: false,
  authenticationEqualsTenantAuthorization: false,
  tenantContextEqualsActionAuthority: false,
  roleEqualsAuthority: false,
  handoffPacketGrantsAuthority: false,
  routingGrantsAuthority: false,
  workerHandoffGrantsToolAuthority: false,
});

export const C2B_AUTHORITY_WALL = Object.freeze({
  ...C2A_AUTHORITY_WALL,
  durableTenantPersistenceGrantsToolAuthority: false,
  durableTenantPersistenceGrantsActionAuthority: false,
  durablePropagationOpensBOG: false,
  durablePropagationSetsTenantIsolationVerified: false,
  durablePropagationAuthorizesC3: false,
});
