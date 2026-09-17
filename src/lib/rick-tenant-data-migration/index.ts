/**
 * Rick Tenant Data Migration — TI-D1 ONLY
 * Migration architecture + fixture tooling + version markers + non-mutating dry-run.
 *
 * Does NOT implement D2–D6, C2B, C3–C5, TI-E/F.
 * Does NOT mutate live durable stores.
 * Does NOT expose executeMigration / applyMigration / backfill / repartition APIs.
 */
export type * from "./types";

export {
  DURABLE_SURFACE_DESCRIPTORS,
  getDescriptor,
  listDescriptors,
  validateDescriptor,
} from "./descriptors";

export {
  inventoryStore,
  planMigration,
  validateMigrationPlan,
  reloadPlan,
  planCanSelfExecute,
} from "./inventory";

export {
  dryRunMigration,
  detectTenantCollision,
  hashPath,
} from "./dry-run";

export {
  createSyntheticFixtures,
  destroyFixtures,
  fixtureContainsSecrets,
  type FixtureBundle,
} from "./fixtures";

export {
  createFixtureVersionMarker,
  writeVersionMarker,
  isLiveDurablePath,
  detectVersionMismatch,
} from "./version-model";

export {
  issueReceipt,
  isAllowedReceiptAction,
  isForbiddenReceiptAction,
  receiptGrantsAuthority,
  promoteDryRunToExecuted,
} from "./receipts";

export {
  describeRollback,
  buildRollbackFromDescriptor,
  validateRollbackPlan,
  executeLiveRollback,
} from "./rollback-model";

export {
  detectMigrationState,
  readFixturePartialMarker,
  d1MayCreatePartialOnRealStore,
} from "./partial-state";

export {
  PRIMARY_STATUS_FOR_UNSCOPED_HISTORY,
  ALLOWED_DISPOSITIONS,
  classifyLegacyRecord,
  silentlyAssignRickToHistorical,
  inferOwnershipFromSingleOperatorHistory,
  promoteUnboundToBoundWithoutEvidence,
  rewriteAuditProvenance,
  rewriteReceiptProvenance,
  singleOperatorPartitionIsMtProof,
  recommendDisposition,
} from "./provenance";

export { auditD1Scope } from "./dependency-audit";
export { d1LetterLockStamp, d1Authorizes, d1ReopensC2B } from "./letter-lock";
export { getTenantDataMigrationStatusReadonly } from "./read-only-facade";
export { assertWithinRoot, rejectPathTraversal } from "./path-guard";
