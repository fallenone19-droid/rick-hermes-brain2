/**
 * Rick Worker Sandbox Isolation — WS-B read-only verification foundation.
 * No runtime hardening. No BOG open. No Decision D. No capability expansion.
 */
export * from "./types";
export * from "./runtime-identity";
export * from "./evidence";
export * from "./status";
export * from "./fixtures";
export * from "./inspect";
export {
  attestWorkerIsolation,
  buildIsolationReport,
  reportContainsSecrets,
  wsBExposesArbitraryShellExecutor,
} from "./report";
export {
  assertDependencyGraphIsolated,
  collectReachableModules,
  mutationModulesReachableFromWsB,
  facadeReExportsMutationApis,
  publicApiExportsRunInWorkerSandbox,
} from "./dependency-graph";
export {
  MUTATION_SYMBOL_DENYLIST,
  MUTATION_MODULE_DENYLIST,
  APPROVED_FACADE_EXPORTS,
  detectSandboxIsolationReadOnly,
  defaultWorkerSandboxPolicy,
  resolveSandboxPath,
  resolveSandboxPathSafe,
  filterWorkerEnv,
  prepareConstrainedSpawnEnv,
  workerCannotImpersonate,
  tenantFoundationStatus,
  makePrincipalId,
  attemptForbidden,
  assertAgentNonAuthority,
} from "./read-only-facade";
