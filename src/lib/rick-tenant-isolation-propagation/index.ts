/**
 * Rick Tenant Isolation Propagation — TI-C2A ephemeral + TI-C2B durable (NEW writes).
 * No C3–C5. No TI-E/F. No TENANT_ISOLATION_VERIFIED=YES. No BOG / Decision D.
 * No historical D6 rebind.
 */
export type * from "./types";
export {
  bindAuthenticatedIngress,
  bindFromSignedSessionClaims,
  rejectClientTenantForge,
} from "./ingress";
export {
  createRequestScopedCarrier,
  readCarrierContext,
  getCurrentTenantGlobal,
  assertNoProcessGlobalTenant,
  assertNoAsyncLocalStorageTenant,
  type RequestScopedTenantCarrier,
} from "./carrier";
export {
  requirePropagationContext,
  assertSameTenantLineage,
  spawnChildContext,
  assertRetryPreservesTenant,
  assertResumePreservesTenant,
  assertReplayPreservesTenant,
  rejectStaleContext,
  reconcileCrossTenantAmbiguity,
  ephemeralEnqueue,
  ephemeralDequeue,
  workerHandoffPropagation,
  multiAiRoutingCorrelation,
  collaborationHandoffDoesNotGrantAuthority,
} from "./propagate";
export {
  serializeContextForTransport,
  loadSerializedContext,
  castPayloadToTrusted,
  jsonCannotMintAuthoritativeContext,
} from "./serialization";
export {
  classifyLegacyDurableRecord,
  silentlyAssignRickToHistorical,
  elevateLegacyUnboundToTrusted,
  mixedTrustDurableStoreAllowed,
  attemptMixedTrustDurableWrite,
  PRIMARY_STATUS_FOR_UNSCOPED_HISTORY,
} from "./legacy";
export {
  refuseDurableTenantPersist,
  authorizeDurableTenantPersist,
  listDurableSurfacesBlockedUnderC2A,
  durableMutationExecutedUnderC2A,
} from "./durable-wall";
export {
  c2aLetterLockStamp,
  c2bLetterLockStamp,
  C2A_AUTHORITY_WALL,
  C2B_AUTHORITY_WALL,
} from "./letter-lock";
export { auditC2aScope } from "./dependency-audit";
export {
  C2B_AUTHORIZATION,
  C2B_MIGRATION_VERSION,
  resolveDurableBinding,
  resolveHermesMemoryRelPath,
  resolveHermesAbsPath,
  resolveLedgerKey,
  proveMultiTenantKeyIsolation,
  assertTenantPreservedAcross,
  forbidInventedRick,
  ccBindingPair,
  c2bGrantsToolAuthority,
  c2bGrantsActionAuthority,
  c2bSetsTenantIsolationVerified,
  c2bOpensBusinessOperationsGate,
  c2bAuthorizesC3,
  c2bAuthorizesHistoricalRebind,
  HIGH_RISK_SURFACES,
  type DurableBinding,
  type DurableBindingStatus,
  type ResolveBindingInput,
  type ResolveBindingResult,
} from "./c2b-durable";
export {
  resolveC2bHermesPath,
  readC2bHermesText,
  writeC2bHermesText,
  appendC2bHermesLine,
  allowHistoricalFlatRead,
  isWorkersHistoricalRelative,
  type C2bHermesWriteOpts,
  type C2bIsolationMode,
  type HermesPathResolution,
} from "./c2b-hermes-io";
