/**
 * Read-only facade — C1 architectural boundary.
 * MUST NOT expose mutating constructors that bypass validation.
 * MUST NOT reach BOG/Decision D/credentials/migration/firewall/C2–C5 live wiring.
 */

export const APPROVED_FACADE_EXPORTS = [
  "APPROVED_FACADE_EXPORTS",
  "MUTATION_SYMBOL_DENYLIST",
  "MUTATION_MODULE_DENYLIST",
  "C2_C5_SURFACE_DENYLIST",
  "resolveTenancyMode",
  "DEFAULT_TENANCY_MODE",
  "createSingleOperatorContext",
  "createTenantContext",
  "replaceTenantContext",
  "isTrustedTenantContext",
  "castToTrustedContext",
  "deserializeContextJson",
  "validateTenantContext",
  "requireTenantContext",
  "assertTenantMatch",
  "assertResourceTenant",
  "assertAuthorityTenant",
  "assertPrincipalTenant",
  "issueAllowReceipt",
  "issueDenialReceipt",
  "assertDependencyGraphIsolated",
  "auditTenantIsolationEnforcementC1",
  "letterLockStamp",
  "getCurrentTenantGlobal",
] as const;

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
  "initDb",
  "initializeSchema",
  "runMigrations",
  "onboardProductionTenant",
  "forceCrossTenantRestore",
  "mergeTenantData",
  "impersonateTenant",
  "disableIsolation",
  "grantCrossTenantAccess",
  "wireTaskQueuePropagation",
  "wireWorkerSpawnEnforcement",
  "wireControlCenterTenantViews",
] as const;

/**
 * Modules that must not be reachable from C1 public API import graph.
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

/**
 * Future C2–C5 / TI-D / TI-E surfaces — must not be imported by C1.
 * (These may not exist yet; graph still must not invent reachability.)
 */
export const C2_C5_SURFACE_DENYLIST = [
  "src/lib/rick-tenant-isolation-propagation/",
  "src/lib/rick-tenant-isolation-worker-authz/",
  "src/lib/rick-tenant-isolation-resource-wrappers/",
  "src/lib/rick-tenant-isolation-cc-views/",
  "src/lib/rick-tenant-isolation-migration/",
  "src/lib/rick-tenant-isolation-credentials/",
] as const;

export type C1AuditStamp = {
  ok: true;
  classification: "SENSITIVE_HUMAN_REQUIRED";
  businessOperationsGate: "CLOSED";
  tenantIsolationVerified: false;
  tiC1: "APPROVED";
  tiC2: "NOT_AUTHORIZED";
  tiC3: "NOT_AUTHORIZED";
  tiC4: "NOT_AUTHORIZED";
  tiC5: "NOT_AUTHORIZED";
  tiD: "NOT_AUTHORIZED";
  tiE: "NOT_AUTHORIZED";
  tiF: "NOT_AUTHORIZED";
  authorityExpansion: false;
  realTenantMutationsExecuted: false;
  liveAuthorityDecisionD: "NOT_AUTHORIZED";
};

export function auditTenantIsolationEnforcementC1(): C1AuditStamp {
  return {
    ok: true,
    classification: "SENSITIVE_HUMAN_REQUIRED",
    businessOperationsGate: "CLOSED",
    tenantIsolationVerified: false,
    tiC1: "APPROVED",
    tiC2: "NOT_AUTHORIZED",
    tiC3: "NOT_AUTHORIZED",
    tiC4: "NOT_AUTHORIZED",
    tiC5: "NOT_AUTHORIZED",
    tiD: "NOT_AUTHORIZED",
    tiE: "NOT_AUTHORIZED",
    tiF: "NOT_AUTHORIZED",
    authorityExpansion: false,
    realTenantMutationsExecuted: false,
    liveAuthorityDecisionD: "NOT_AUTHORIZED",
  };
}

export function letterLockStamp() {
  return Object.freeze({
    TI_C1_CONTEXT_FRAMEWORK: "APPROVED" as const,
    TI_C2_PROPAGATION: "NOT_AUTHORIZED" as const,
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
    IMPLEMENTATION_STARTED: "YES" as const,
    REAL_TENANT_MUTATIONS_EXECUTED: "NO" as const,
  });
}

/** Facade does not expose a bypass constructor. */
export function facadeExposesBypassConstructor(): false {
  return false;
}

// Re-export safe surfaces
export {
  resolveTenancyMode,
  DEFAULT_TENANCY_MODE,
  configStringGrantsMultiTenantAuthority,
  callerCanEnableMultiTenantMode,
  environmentEnablesMultiTenantMode,
} from "./tenancy-mode";
export {
  createSingleOperatorContext,
  createTenantContext,
  replaceTenantContext,
  isTrustedTenantContext,
  castToTrustedContext,
  deserializeContextJson,
  getCurrentTenantGlobal,
  contextCreationGrantsActionAuthority,
  contextCreationOpensBog,
  contextCreationAuthorizesDecisionD,
} from "./trusted-context";
export { validateTenantContext } from "./tenant-context";
export {
  requireTenantContext,
  assertTenantMatch,
  assertResourceTenant,
  assertAuthorityTenant,
  assertPrincipalTenant,
} from "./guards";
export { issueAllowReceipt, issueDenialReceipt } from "./receipts";

/** Explicit: facade never exports test force / mode authority controls. */
export const FACADE_FORBIDDEN_TEST_EXPORTS = [
  "getTenancyModeAuthority",
  "setTenancyModeForTests",
  "resetTenancyModeForTests",
  "forceMultiTenantForFixtureTest",
  "createFixtureMultiTenantContext",
  "createMultiTenantFixtureContextForTests",
] as const;