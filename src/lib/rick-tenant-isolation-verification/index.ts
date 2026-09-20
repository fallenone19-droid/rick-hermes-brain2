/**
 * Rick Tenant Isolation Verification — TI-B bounded verification tooling / fixtures.
 * No live enforcement. No TENANT_ISOLATION_VERIFIED=YES. No BOG / Decision D.
 */
export * from "./types";
export * from "./status";
export * from "./evidence";
export * from "./tenant-context";
export * from "./component-classifier";
export * from "./secret-inspector";
export * from "./data-fixtures";
export * from "./filesystem-fixtures";
export * from "./memory-fixtures";
export * from "./worker-fixtures";
export * from "./authority-boundary";
export * from "./monitoring-recovery-fixtures";
export * from "./not-applicable";
export * from "./composite";
export * from "./gap03-residuals";
export * from "./gap03-live-composite";
export * from "./gap03-remediation-auth";
export * from "./gap03-hermes-remediation";
export * from "./gap03-hermes-read-guard";
export * from "./gap03-audit-remediation";
export * from "./gap03-flat-historical-auth";
export * from "./gap03-flat-historical-remediation";
export * from "./gap04-acceptance";
export {
  buildTenantIsolationReport,
  reportContainsSecrets,
  authorityStamp,
  buildFixtureDimensionAttestations,
} from "./report";
export {
  assertDependencyGraphIsolated,
  collectReachableModules,
  mutationModulesReachableFromTiB,
  facadeReachesCreateOnReadHelpers,
} from "./dependency-graph";
export {
  MUTATION_SYMBOL_DENYLIST,
  MUTATION_MODULE_DENYLIST,
  APPROVED_FACADE_EXPORTS,
  auditTenantIsolationVerification,
} from "./read-only-facade";
