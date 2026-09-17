/**
 * C2A letter locks — C2A APPROVED; everything else remains locked.
 */
export function c2aLetterLockStamp() {
  return Object.freeze({
    TI_C1_CONTEXT_FRAMEWORK: "APPROVED" as const,
    TI_C1_IMPLEMENTATION_RESULT: "PASS" as const,
    TI_C2A_EPHEMERAL_PROPAGATION: "APPROVED" as const,
    TI_C2B_DURABLE_PROPAGATION: "NOT_AUTHORIZED" as const,
    TI_C3_WORKER_TOOL_AUTHORIZATION: "NOT_AUTHORIZED" as const,
    TI_C4_RESOURCE_ACCESS_WRAPPERS: "NOT_AUTHORIZED" as const,
    TI_C5_CONTROL_CENTER_TENANT_VIEWS: "NOT_AUTHORIZED" as const,
    TI_D_DATA_MIGRATION: "NOT_AUTHORIZED" as const,
    TI_E_CREDENTIAL_CHANGES: "NOT_AUTHORIZED" as const,
    TI_F_PRODUCTION_TENANT_USE: "NOT_AUTHORIZED" as const,
    TENANT_ISOLATION_VERIFIED: "NO" as const,
    BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
    GATE_OPEN_DECISION_C: "KEEP_CLOSED" as const,
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" as const,
    AUTHORITY_EXPANSION: "NO" as const,
    REAL_TENANT_MUTATIONS_EXECUTED: "NO" as const,
    IMPLEMENTATION_STARTED: "YES" as const,
    IMPLEMENTATION_AUTHORIZED_SCOPE: "C2A_ONLY" as const,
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
