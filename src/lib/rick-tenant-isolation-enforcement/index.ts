/**
 * Rick Tenant Isolation Enforcement — TI-C1 framework only.
 * No C2–C5 wiring. No TI-D/E/F. No TENANT_ISOLATION_VERIFIED=YES.
 * No BOG / Decision D. No production tenants.
 */
export * from "./types";
export * from "./tenancy-mode";
export * from "./provenance";
export * from "./mismatch";
export * from "./validation";
export * from "./trusted-context";
export * from "./tenant-context";
export * from "./guards";
export * from "./receipts";
export {
  assertDependencyGraphIsolated,
  collectReachableModules,
  mutationModulesReachableFromC1,
  c2c5SurfacesReachableFromC1,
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
