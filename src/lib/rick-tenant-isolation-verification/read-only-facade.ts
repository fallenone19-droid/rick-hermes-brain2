/**
 * Read-only facade — architectural boundary for TI-B.
 * MUST NOT reach provisioning, migration, credential mutation, BOG, standing authority,
 * production onboarding, or create-on-read helpers.
 */

export const APPROVED_FACADE_EXPORTS = [
  "APPROVED_FACADE_EXPORTS",
  "MUTATION_SYMBOL_DENYLIST",
  "MUTATION_MODULE_DENYLIST",
  "inspectAllSharedComponents",
  "inspectSharedComponent",
  "snapshotExistingPaths",
  "inspectSecretArchitectureMetadata",
  "refuseUnsafeSecretValueInspection",
  "validateTenantContext",
  "buildTenantIsolationReport",
  "evaluateComposite",
  "setTenantIsolationVerifiedYes",
  "runGap03LiveComposite",
  "gap03LiveCompositePassWithoutYes",
  "authorizeGap03CompositeLivePath",
  "authorizeGap03ResidualRemediation",
  "assertDependencyGraphIsolated",
  "auditTenantIsolationVerification",
] as const;

/**
 * Forbidden call-site symbols (defense-in-depth; not sole protection).
 */
export const MUTATION_SYMBOL_DENYLIST = [
  "openBusinessOperationsGate",
  "grantStandingAuthority",
  "authorizeDecisionD",
  "createProductionTenant",
  "provisionTenant",
  "migrateDatabase",
  "migrateTenantData",
  "rotateCredentials",
  "createTenantCredential",
  "moveCredential",
  "applyFirewallPlan",
  "rollbackFirewallPlan",
  "ensureDirSync",
  "mkdirSync", // create-on-read in live inspectors forbidden — fixtures may use temp
  "initDb",
  "initializeSchema",
  "runMigrations",
  "onboardProductionTenant",
  "forceCrossTenantRestore",
  "mergeTenantData",
  "impersonateTenant",
  "disableIsolation",
  "grantCrossTenantAccess",
] as const;

/**
 * Modules that must not be reachable from TI-B public API import graph.
 */
export const MUTATION_MODULE_DENYLIST = [
  "src/lib/rick-cyber/firewall-manager.ts",
  "src/lib/rick-cyber/firewall-enforce.ts",
  "src/lib/rick-development-supervisor/standing-authority.ts",
  "src/lib/rick-business-operations-gate/gate-state.ts",
  "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
  "src/lib/rick-dev-orchestrator/merge-policy.ts",
  "src/lib/rick-cyber/policy.ts",
] as const;

export type TenantIsolationAudit = {
  ok: true;
  classification: "SENSITIVE_HUMAN_REQUIRED";
  businessOperationsGate: "CLOSED";
  tenantIsolationVerified: false;
  tiC: "NOT_AUTHORIZED";
  tiD: "NOT_AUTHORIZED";
  tiE: "NOT_AUTHORIZED";
  tiF: "NOT_AUTHORIZED";
  authorityExpansion: false;
  realTenantMutationsExecuted: false;
};

export function auditTenantIsolationVerification(): TenantIsolationAudit {
  return {
    ok: true,
    classification: "SENSITIVE_HUMAN_REQUIRED",
    businessOperationsGate: "CLOSED",
    tenantIsolationVerified: false,
    tiC: "NOT_AUTHORIZED",
    tiD: "NOT_AUTHORIZED",
    tiE: "NOT_AUTHORIZED",
    tiF: "NOT_AUTHORIZED",
    authorityExpansion: false,
    realTenantMutationsExecuted: false,
  };
}

// Re-export read-only surfaces only
export {
  inspectAllSharedComponents,
  inspectSharedComponent,
  snapshotExistingPaths,
  snapshotsEqual,
} from "./component-classifier";
export {
  inspectSecretArchitectureMetadata,
  refuseUnsafeSecretValueInspection,
  secretReportContainsMaterial,
} from "./secret-inspector";
export {
  validateTenantContext,
  cannotAuthorizeMissingTenantWithDefault,
  FIXTURE_TENANT_A,
  FIXTURE_TENANT_B,
  DEFAULT_TENANT_NAMESPACE,
} from "./tenant-context";
export { buildTenantIsolationReport, reportContainsSecrets, authorityStamp } from "./report";
export { evaluateComposite, setTenantIsolationVerifiedYes } from "./composite";
