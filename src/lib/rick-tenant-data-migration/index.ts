/**
 * Rick Tenant Data Migration — TI-D1 + TI-D2 + TI-D3
 *
 * TI-D1: migration architecture + fixture tooling + version markers + non-mutating dry-run.
 * TI-D2: app.db schema DESIGN + synthetic fixtures + compatibility/rollback design.
 * TI-D3: Hermes JSON/JSONL partition DESIGN + synthetic fixtures + dry-run/rollback/reconcile models.
 *
 * Does NOT implement D4–D6, C2B, C3–C5, TI-E/F.
 * Does NOT mutate live durable stores / real app.db / live .hermes.
 * Does NOT expose production executeMigration / applyMigration / backfill / repartition.
 * Deny stubs throw BLOCKED_BY_TI_D6 only.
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
export {
  d1LetterLockStamp,
  d2LetterLockStamp,
  d3LetterLockStamp,
  d1Authorizes,
  d2Authorizes,
  d3Authorizes,
  d1ReopensC2B,
  d2ReopensC2B,
  d3ReopensC2B,
  d2AuthorizesD3,
  d2AuthorizesD4,
  d2AuthorizesD5,
  d2AuthorizesD6,
  d3AuthorizesD4,
  d3AuthorizesD5,
  d3AuthorizesD6,
} from "./letter-lock";
export { getTenantDataMigrationStatusReadonly } from "./read-only-facade";
export { assertWithinRoot, rejectPathTraversal } from "./path-guard";

// —— TI-D2 schema design ——
export {
  CURRENT_SCHEMA_VERSION,
  TARGET_SCHEMA_VERSION,
  MIGRATION_VERSION,
  SELECTED_PATTERN,
  PATTERN_A_TABLES,
  PATTERN_E_TABLES,
  GLOBAL_TABLES,
  TENANT_RELEVANT_TABLES,
  TENANT_BINDING_STATUSES,
  DEFAULT_LEGACY_BINDING_STATUS,
  FORBIDDEN_DEFAULT_TENANT_ID,
  BINDING_STATUS_CHECK_SQL,
  TARGET_TABLE_DESIGNS,
  PROVENANCE_SIDE_TABLE_DESIGN,
  SCHEMA_VERSION_DESIGN,
  APPROVAL_KEY_WALL,
  AUDIT_IMMUTABILITY,
  D2_BOUNDARY,
  getTableDesign,
  listTenantRelevantDesigns,
  tableHasTenantColumns,
  isGlobalTable,
  isAllowedBindingStatus,
  validateBindingPair,
  rejectsSilentRickDefault,
  defaultTenantIdForLegacy,
} from "./schema-design";

export {
  designCreateTableSql,
  designCreateIndexSql,
  designV2LegacySchemaSql,
  designV3TenantSchemaSql,
  designMigration003AlterSql,
  listDesignedSchemaDiff,
} from "./sqlite-schema-model";

export {
  createD2SyntheticFixtures,
  destroyD2Fixtures,
  d2FixtureContainsSecrets,
  hashFile,
  listSqliteSidecars,
  openFixtureDb,
  tableColumns,
  tryInsertBinding,
  provenanceRowCount,
  assertHarnessForbidsProductionPath,
  isForbiddenProductionDbPath,
  type D2FixtureBundle,
} from "./sqlite-fixtures";

export {
  assertBindingInvariant,
  evaluateParentChildTenant,
  nullCompositeFkIsTenantProof,
  evaluateNullFkSemantics,
  sessionEvidenceIsTenantProof,
  legacySessionBindingStatus,
  mayInvalidateLegacySessionsLater,
  silentRickAssignmentForbidden,
  mtReadPolicy,
  durableResumeAllowedUnderMt,
} from "./binding-invariants";

export {
  detectSchemaPresence,
  evaluateMixedVersion,
  missingTenantColumnsMeanRick,
  compatibilityDefaultTenant,
  forbidsRickAsMissingColumnDefault,
} from "./schema-compatibility";

export {
  SCHEMA_ROLLBACK_DESIGNS,
  designRollbackSql,
  rollbackWidensAccess,
  boundRowsAfterDowngradeBecome,
  preferInvalidateOverSharedAccess,
  validateRollbackDesignPlan,
} from "./schema-rollback-design";

export {
  getD2SchemaDesignStatusReadonly,
  inspectTableDesign,
  executeDDL,
  applySchemaMigration,
  migrateAppDb,
  alterTenantSchema,
  writeSchemaVersion,
  backfillTenantRows,
  d2PublicApiCanExecuteDdl,
  d2PublicApiCanMigrateSchema,
  d2PublicApiCanBackfillRows,
  d2PublicApiCanWriteSchemaVersion,
} from "./d2-facade";

export { auditD2Scope } from "./d2-dependency-audit";

// —— TI-D3 Hermes partition design ——
export {
  D3_MIGRATION_VERSION,
  D3_SCHEMA_VERSION,
  SELECTED_PARTITION_PATTERN,
  FORBIDDEN_DEFAULT_TENANT_ID as D3_FORBIDDEN_DEFAULT_TENANT_ID,
  TENANT_BINDING_STATUSES as D3_TENANT_BINDING_STATUSES,
  DEFAULT_LEGACY_BINDING_STATUS as D3_DEFAULT_LEGACY_BINDING_STATUS,
  D3_SURFACE_COMPONENTS,
  LIVE_HERMES_PATHS,
  PARTITION_LAYOUT,
  PARTITION_PATH_SPECS,
  LEGACY_UNBOUND_POLICY,
  JSON_PARTITION_STRATEGY,
  JSONL_PARTITION_STRATEGY,
  VERSIONING_DESIGN,
  DRY_RUN_DESIGN,
  VALIDATION_DESIGN,
  ROLLBACK_DESIGN,
  RECONCILE_STATES,
  BACKUP_REQUIREMENTS,
  IDEMPOTENCE_DESIGN,
  AUDIT_EVIDENCE_DESIGN,
  TI_D6_PREREQUISITES,
  D3_BOUNDARY,
  getPartitionSpec,
  listD3Surfaces,
  isAllowedHermesBindingStatus,
  validateHermesBindingPair,
  rejectsSilentRickDefault as d3RejectsSilentRickDefault,
  defaultTenantIdForLegacyHermes,
  inferTenantFromDefaultNamespace,
} from "./partition-design";

export {
  normalizeTenantId,
  rejectSilentRickBind,
  tenantPartitionDir,
  legacyPartitionDir,
  designedTenantStorePath,
  designedLegacyStorePath,
  tenantLayoutsAlias,
  assertTenantsDoNotAlias,
} from "./partition-paths";

export {
  planJsonPartition,
  writeSimulatedJsonPartition,
  hashJsonContent,
  jsonPartitionStrategyId,
  type JsonPartitionPlan,
  type JsonRecordEnvelope,
} from "./json-partition";

export {
  planJsonlPartition,
  planJsonlPartitionFromFile,
  writeSimulatedJsonlPartition,
  verifyJsonlOrdering,
  jsonlPartitionStrategyId,
  hashJsonlSourceFile,
  type JsonlPartitionPlan,
  type JsonlLinePlan,
} from "./jsonl-partition";

export {
  dryRunJsonPartition,
  dryRunJsonlPartition,
  dryRunIsIdempotent,
  validateTenantContext,
  validatePartitionPlan,
  detectVersionMismatchFailClosed,
  designHermesRollbackPlan,
  validateHermesRollbackPlan,
  simulateFixtureRollback,
  detectD3MigrationState,
  partialMigrationDisposition,
  resetD3ReplayGuard,
  claimDryRunProcessingKey,
  d3DryRunDesign,
  d3ValidationDesign,
  d3RollbackDesign,
  d3VersioningDesign,
  d3SchemaVersion,
  type D3DryRunReport,
  type D3ValidationResult,
  type D3RollbackPlan,
  type D3ReconcileState,
} from "./partition-ops";

export {
  createD3SyntheticFixtures,
  destroyD3Fixtures,
  d3FixtureContainsSecrets,
  hashFile as hashD3File,
  isForbiddenLiveHermesPath,
  assertHarnessForbidsLiveHermes,
  type D3FixtureBundle,
} from "./hermes-fixtures";

export {
  getD3PartitionDesignStatusReadonly,
  executeHermesRepartition,
  applyHermesPartition,
  migrateHermesStore,
  backfillHermesTenant,
  rewriteLiveHermesStore,
  bindLegacyToRick,
  d3PublicApiCanExecuteRepartition,
  d3PublicApiCanMigrateHermes,
  d3PublicApiCanBackfill,
  d3PublicApiCanRewriteLive,
  d3AuthorizesD6 as d3FacadeAuthorizesD6,
  d3ReopensC2B as d3FacadeReopensC2B,
} from "./d3-facade";

export { auditD3Scope } from "./d3-dependency-audit";
