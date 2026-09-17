/**
 * Rick Cloud↔Local Secure Transport — CL-B verification foundation.
 * Fixture-only transport. No live connector. No credential mutation.
 * Live identity inspection = READ_EXISTING_IDENTITY only.
 */
export * from "./types";
export * from "./endpoint-identity";
export * from "./identity-readonly";
export * from "./evidence";
export * from "./status";
export * from "./protocol-version";
export * from "./envelope";
export * from "./command-classifier";
export * from "./authorization-boundary";
export * from "./replay-idempotency";
export * from "./session-fixture";
export * from "./fixture-transport";
export * from "./fixtures";
export * from "./inspect";
export {
  buildTransportReport,
  stampReport,
  reportContainsSecrets,
  clBExposesLiveConnector,
  clBExposesArbitraryShellExecutor,
  clBMutatesNetworkOrCredentials,
} from "./report";
export {
  assertDependencyGraphIsolated,
  collectReachableModules,
  mutationModulesReachableFromClB,
  facadeReExportsMutationApis,
  publicApiExportsLoadOrCreateNodeIdentity,
  liveReadOnlyPathCallsLoadOrCreate,
} from "./dependency-graph";
export {
  MUTATION_SYMBOL_DENYLIST,
  MUTATION_MODULE_DENYLIST,
  APPROVED_FACADE_EXPORTS,
  auditCloudLocalTransport,
  authenticateNodeClaim,
  vaultNoteGrantsAuthorization,
  readExistingNodeIdentity,
  fingerprintCannotCertifyRemotePeer,
  createIdentityAuthorizedOnLivePath,
} from "./read-only-facade";
