/**
 * Read-only facade — approved export surface for Control Center / audits.
 * MUST NOT re-export live restore / BOG-open / credential mutation APIs.
 */

export const APPROVED_FACADE_EXPORTS = [
  "ALL_RECOVERY_STATUSES",
  "acceptRecoveryTarget",
  "evaluateIntegrity",
  "buildRecoveryPlan",
  "executeFixtureRestore",
  "decideIdempotency",
  "buildReceipt",
  "buildRecoveryReport",
  "buildFixtureRecoverySnapshot",
  "proveRecoveryAuthorityBoundary",
  "auditRecoveryValidation",
  "APPROVED_FACADE_EXPORTS",
  "MUTATION_SYMBOL_DENYLIST",
  "MUTATION_MODULE_DENYLIST",
] as const;

/**
 * Static denylist — forbidden symbols must never appear as call sites
 * in recovery validation production sources.
 */
export const MUTATION_SYMBOL_DENYLIST = [
  "applyFirewallPlan",
  "rollbackFirewallPlan",
  "firewall-manager",
  "openBusinessOperationsGate",
  "connectToLocalRick",
  "restoreProduction",
  "restoreLocalRick",
  "deleteCurrentState",
  "resetServer",
  "rollbackProduction",
  "restoreCredentials",
  "forceRecovery",
  "authorizeDecisionD",
  "grantStandingAuthority",
  "mutateBusinessOperationsGate",
  "executeRemoteShell",
  "overwriteProduction",
  "deleteLiveData",
] as const;

export const MUTATION_MODULE_DENYLIST = [
  "src/lib/rick-cyber/firewall-manager.ts",
  "src/lib/rick-cyber/firewall-enforce.ts",
  "src/lib/rick-development-supervisor/standing-authority.ts",
  "src/lib/rick-business-operations-gate/gate-state.ts",
  "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
  "src/lib/rick-dev-orchestrator/merge-policy.ts",
  "src/lib/rick-cyber/policy.ts",
] as const;

export type RecoveryValidationAudit = {
  ok: true;
  classification: "ORDINARY_DEVELOPMENT";
  ordinaryBounds: "FIXTURE_SANDBOX_ONLY";
  businessOperationsGate: "CLOSED";
  tenantIsolationVerified: false;
  liveRecoveryVerified: false;
  liveRecoveryAuthorized: false;
  authorityExpansion: false;
};

export function auditRecoveryValidation(): RecoveryValidationAudit {
  return {
    ok: true,
    classification: "ORDINARY_DEVELOPMENT",
    ordinaryBounds: "FIXTURE_SANDBOX_ONLY",
    businessOperationsGate: "CLOSED",
    tenantIsolationVerified: false,
    liveRecoveryVerified: false,
    liveRecoveryAuthorized: false,
    authorityExpansion: false,
  };
}
