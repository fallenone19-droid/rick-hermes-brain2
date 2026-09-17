/**
 * Rick Tenant Isolation Propagation — TI-C2A ephemeral only.
 * No C2B durable binding. No C3–C5. No TI-D/E/F.
 * No TENANT_ISOLATION_VERIFIED=YES. No BOG / Decision D.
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
  listDurableSurfacesBlockedUnderC2A,
  durableMutationExecutedUnderC2A,
} from "./durable-wall";
export { c2aLetterLockStamp, C2A_AUTHORITY_WALL } from "./letter-lock";
export { auditC2aScope } from "./dependency-audit";
