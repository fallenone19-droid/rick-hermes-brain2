/**
 * GAP-03 flat historical workers remediation authorization.
 * APPROVE_GAP_03_RESIDUAL_REMEDIATION_FLAT_HISTORICAL_WORKERS
 * Does NOT accept residuals. Does NOT set TENANT_ISOLATION_VERIFIED=YES.
 * Does NOT delete historical files.
 */
export const GAP_03_FLAT_HISTORICAL_REMEDIATION_AUTHORIZATION =
  "APPROVE_GAP_03_RESIDUAL_REMEDIATION_FLAT_HISTORICAL_WORKERS" as const;

let flatHistoricalRemediationAuthorized = false;

export function authorizeGap03FlatHistoricalRemediation(
  token: typeof GAP_03_FLAT_HISTORICAL_REMEDIATION_AUTHORIZATION,
): boolean {
  if (token !== GAP_03_FLAT_HISTORICAL_REMEDIATION_AUTHORIZATION) return false;
  flatHistoricalRemediationAuthorized = true;
  return true;
}

export function gap03FlatHistoricalRemediationAuthorized(): boolean {
  return flatHistoricalRemediationAuthorized;
}

/** Test/reset only. */
export function resetGap03FlatHistoricalRemediationForTests(): void {
  flatHistoricalRemediationAuthorized = false;
}

export function gap03FlatHistoricalRemediationLetterLockStamp() {
  return Object.freeze({
    GAP_03_FLAT_HISTORICAL_REMEDIATION: flatHistoricalRemediationAuthorized
      ? ("APPROVED" as const)
      : ("NOT_AUTHORIZED" as const),
    GAP_03_FLAT_HISTORICAL_REMEDIATION_AUTHORIZATION,
    REMEDIATION_SCOPE: "hermes_flat_historical_residue,hermes_host_runtime_separation" as const,
    RESIDUAL_ACCEPTANCE_EXECUTED: "NO" as const,
    TENANT_ISOLATION_VERIFIED: "NO" as const,
    ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED" as const,
    BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" as const,
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO" as const,
    GAP_04_STARTED: "NO" as const,
    AUTHORITY_EXPANSION: "NO" as const,
    DELETION_EXECUTED: "NO" as const,
  });
}
