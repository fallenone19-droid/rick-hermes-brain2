/**
 * GAP-03 residual remediation authorization.
 * APPROVE_GAP_03_RESIDUAL_REMEDIATION_HERMES_TREE_AUDIT_LOGS
 * Does NOT accept residuals. Does NOT set TENANT_ISOLATION_VERIFIED=YES.
 */
export const GAP_03_REMEDIATION_AUTHORIZATION =
  "APPROVE_GAP_03_RESIDUAL_REMEDIATION_HERMES_TREE_AUDIT_LOGS" as const;

let remediationAuthorized = false;

export function authorizeGap03ResidualRemediation(
  token: typeof GAP_03_REMEDIATION_AUTHORIZATION,
): boolean {
  if (token !== GAP_03_REMEDIATION_AUTHORIZATION) return false;
  remediationAuthorized = true;
  return true;
}

export function gap03ResidualRemediationAuthorized(): boolean {
  return remediationAuthorized;
}

/** Test/reset only. */
export function resetGap03ResidualRemediationForTests(): void {
  remediationAuthorized = false;
}

export function gap03RemediationLetterLockStamp() {
  return Object.freeze({
    GAP_03_RESIDUAL_REMEDIATION: remediationAuthorized
      ? ("APPROVED" as const)
      : ("NOT_AUTHORIZED" as const),
    GAP_03_REMEDIATION_AUTHORIZATION,
    REMEDIATION_SCOPE: "hermes_tree,audit_logs" as const,
    RESIDUAL_ACCEPTANCE_EXECUTED: "NO" as const,
    TENANT_ISOLATION_VERIFIED: "NO" as const,
    ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED" as const,
    BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" as const,
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO" as const,
    AUTHORITY_EXPANSION: "NO" as const,
    LIVE_SECRET_ROTATION: "NO" as const,
    MONITORING_HISTORY_REMEDIATED: "NO" as const,
    RECOVERY_ARTIFACTS_REMEDIATED: "NO" as const,
    TOOL_REGISTRIES_REMEDIATED: "NO" as const,
    TRANSPORT_METADATA_REMEDIATED: "NO" as const,
  });
}
