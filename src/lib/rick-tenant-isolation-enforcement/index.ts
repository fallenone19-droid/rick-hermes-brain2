/**
 * Rick Tenant Isolation Enforcement — TI-C1 framework only.
 * No C2–C5 wiring. No TI-D/E/F. No TENANT_ISOLATION_VERIFIED=YES.
 * No BOG / Decision D. No production tenants.
 *
 * Test-only MT fixture helpers live under `./testing` and are NOT re-exported here.
 */
export * from "./types";
export {
  DEFAULT_TENANCY_MODE,
  resolveTenancyMode,
  parseTenancyModeToken,
  configStringGrantsMultiTenantAuthority,
  callerCanEnableMultiTenantMode,
  environmentEnablesMultiTenantMode,
  isValidTenancyMode,
} from "./tenancy-mode";
export * from "./provenance";
export * from "./mismatch";
export * from "./validation";
export {
  createSingleOperatorContext,
  createTenantContext,
  replaceTenantContext,
  isTrustedTenantContext,
  castToTrustedContext,
  deserializeContextJson,
  contextCreationGrantsActionAuthority,
  contextCreationOpensBog,
  contextCreationAuthorizesDecisionD,
  contextCreationAuthorizesC2C5,
  authenticationEqualsTenantAuthorization,
  tenantAuthorizationEqualsActionAuthority,
  roleEqualsAuthority,
  getCurrentTenantGlobal,
} from "./trusted-context";
export * from "./tenant-context";
export * from "./guards";
export * from "./receipts";
export {
  assertDependencyGraphIsolated,
  collectReachableModules,
  mutationModulesReachableFromC1,
  c2c5SurfacesReachableFromC1,
  productionReachesTestHelper,
  blockedByTiD,
  blockedByTiE,
} from "./dependency-graph";
export {
  MUTATION_SYMBOL_DENYLIST,
  MUTATION_MODULE_DENYLIST,
  C2_C5_SURFACE_DENYLIST,
  APPROVED_FACADE_EXPORTS,
  auditTenantIsolationEnforcementC1,
  letterLockStamp,
  facadeExposesBypassConstructor,
} from "./read-only-facade";
