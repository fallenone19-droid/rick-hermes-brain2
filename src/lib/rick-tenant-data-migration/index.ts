/**
 * Rick Tenant Data Migration — TI-D1 + TI-D2 + TI-D3 + TI-D4 + TI-D5
 *
 * TI-D1: migration architecture + fixture tooling + version markers + non-mutating dry-run.
 * TI-D2: app.db schema DESIGN + synthetic fixtures + compatibility/rollback design.
 * TI-D3: Hermes JSON/JSONL partition DESIGN + synthetic fixtures + dry-run/rollback/reconcile models.
 * TI-D4: Durable ledger / idempotency / claims / processedKeys / recovery DESIGN + fixtures.
 * TI-D5: Historical reconciliation DESIGN + evidence model + fixture dry-run (no live migration).
 *
 * Does NOT implement D6, C2B, C3–C5, TI-E/F.
 * Does NOT mutate live durable stores / real app.db / live .hermes / live ledgers.
 * Does NOT expose production executeMigration / applyMigration / backfill / repartition / reconcile.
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
  d4LetterLockStamp,
  d5LetterLockStamp,
  d1Authorizes,
  d2Authorizes,
  d3Authorizes,
  d4Authorizes,
  d5Authorizes,
  d1ReopensC2B,
  d2ReopensC2B,
  d3ReopensC2B,
  d4ReopensC2B,
  d5ReopensC2B,
  d2AuthorizesD3,
  d2AuthorizesD4,
  d2AuthorizesD5,
  d2AuthorizesD6,
  d3AuthorizesD4,
  d3AuthorizesD5,
  d3AuthorizesD6,
  d4AuthorizesD5,
  d4AuthorizesD6,
  d5AuthorizesD6,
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

// —— TI-D4 ledger / idempotency design ——
export {
  D4_MIGRATION_VERSION,
  D4_SCHEMA_VERSION,
  SELECTED_LEDGER_PATTERN,
  FORBIDDEN_DEFAULT_TENANT_ID as D4_FORBIDDEN_DEFAULT_TENANT_ID,
  LEDGER_BINDING_STATUSES,
  DEFAULT_LEGACY_BINDING_STATUS as D4_DEFAULT_LEGACY_BINDING_STATUS,
  D4_SURFACE_COMPONENTS,
  LIVE_LEDGER_PATHS,
  KEY_NAMESPACE_DESIGN,
  CLAIM_OWNERSHIP_DESIGN,
  PROCESSED_KEYS_DESIGN,
  RECOVERY_NAMESPACE_DESIGN,
  APPROVAL_KEY_SEMANTICS_DESIGN,
  LEGACY_UNBOUND_POLICY as D4_LEGACY_UNBOUND_POLICY,
  REPLAY_PROTECTION_DESIGN,
  VERSIONING_DESIGN as D4_VERSIONING_DESIGN,
  DRY_RUN_DESIGN as D4_DRY_RUN_DESIGN,
  ROLLBACK_DESIGN as D4_ROLLBACK_DESIGN,
  RECONCILE_STATES as D4_RECONCILE_STATES,
  BACKUP_REQUIREMENTS as D4_BACKUP_REQUIREMENTS,
  TI_D6_PREREQUISITES as D4_TI_D6_PREREQUISITES,
  D4_BOUNDARY,
  listD4Surfaces,
  isAllowedLedgerBindingStatus,
  validateLedgerBindingPair,
  rejectsSilentRickDefault as d4RejectsSilentRickDefault,
  defaultTenantIdForLegacyLedger,
  inferTenantFromDefaultNamespace as d4InferTenantFromDefaultNamespace,
} from "./ledger-design";

export {
  deriveBoundDurableKey,
  deriveLegacyUnboundDurableKey,
  classifyLedgerRawKey,
  tenantKeysCollide,
  assertTenantsDoNotCollideOnRawKey,
  hashDurableKey,
  designClaimRecord,
  handleStaleClaim,
  handleCrashAfterClaim,
  mayBlindReplayAfterCrash,
  crashAfterClaimDisposition,
  type DurableKeyIdentity,
  type ClaimRecord,
} from "./claim-namespace";

export {
  dryRunLedgerPartition,
  dryRunIsIdempotent as d4DryRunIsIdempotent,
  validateTenantContext as d4ValidateTenantContext,
  validateLedgerDryRun,
  detectVersionMismatchFailClosed as d4DetectVersionMismatchFailClosed,
  designLedgerRollbackPlan,
  validateLedgerRollbackPlan,
  simulateFixtureRollback as d4SimulateFixtureRollback,
  detectD4MigrationState,
  partialMigrationDisposition as d4PartialMigrationDisposition,
  evaluateCrashAfterClaim,
  resetD4ReplayGuard,
  claimDryRunProcessingKey as d4ClaimDryRunProcessingKey,
  writeSimulatedLedgerPartition,
  d4DryRunDesign,
  d4RollbackDesign,
  d4VersioningDesign,
  type LedgerDryRunReport,
  type D4RollbackPlan,
  type D4ReconcileState,
} from "./ledger-ops";

export {
  createD4SyntheticFixtures,
  destroyD4Fixtures,
  d4FixtureContainsSecrets,
  hashD4File,
  isForbiddenLiveLedgerPath,
  assertHarnessForbidsLiveLedger,
  fixtureRawKeysFromClaims,
  fixtureRawKeysFromProcessed,
  fixtureRawKeysFromRecovery,
  type D4FixtureBundle,
} from "./ledger-fixtures";

export {
  getD4LedgerDesignStatusReadonly,
  executeLedgerMigration,
  applyLedgerPartition,
  migrateLedgerStore,
  backfillLedgerTenant,
  rewriteLiveLedger,
  bindLegacyLedgerToRick,
  repartitionProcessedKeys,
  rewriteRecoveryHistory,
  d4PublicApiCanExecuteMigration,
  d4PublicApiCanMigrateLedger,
  d4PublicApiCanBackfill,
  d4PublicApiCanRewriteLive,
  d4AuthorizesD5 as d4FacadeAuthorizesD5,
  d4AuthorizesD6 as d4FacadeAuthorizesD6,
  d4ReopensC2B as d4FacadeReopensC2B,
} from "./d4-facade";

export { auditD4Scope } from "./d4-dependency-audit";

// —— TI-D5 historical reconciliation design ——
export {
  D5_MIGRATION_VERSION,
  D5_SCHEMA_VERSION,
  D5_RECONCILE_PLAN_MARKER,
  FORBIDDEN_DEFAULT_TENANT_ID as D5_FORBIDDEN_DEFAULT_TENANT_ID,
  HISTORICAL_DISPOSITIONS,
  DEFAULT_LEGACY_DISPOSITION,
  D5_SURFACE_COMPONENTS,
  LIVE_RECONCILE_PATHS,
  INSUFFICIENT_EVIDENCE_CLASSES,
  PROVEN_BOUND_EVIDENCE_CLASSES,
  EVIDENCE_FIELD_REQUIREMENTS,
  LEGACY_UNBOUND_POLICY as D5_LEGACY_UNBOUND_POLICY,
  AUDIT_RECEIPT_IMMUTABILITY,
  MIXED_TRUST_POLICY,
  CROSS_TENANT_REFERENCE_POLICY,
  LEDGER_RECONCILIATION_POLICY,
  REPLAY_PROTECTION_DESIGN as D5_REPLAY_PROTECTION_DESIGN,
  PARTIAL_RECONCILIATION_DESIGN,
  VERSIONING_DESIGN as D5_VERSIONING_DESIGN,
  DRY_RUN_DESIGN as D5_DRY_RUN_DESIGN,
  ROLLBACK_ACCESS_DESIGN,
  ASK_QUEUE_HUMAN_DECISION,
  TI_D6_PREREQUISITES as D5_TI_D6_PREREQUISITES,
  D5_BOUNDARY,
  listD5Surfaces,
  isAllowedReconcileDisposition,
  rejectsSilentRickDefault as d5RejectsSilentRickDefault,
  defaultTenantIdForLegacyHistory,
  inferTenantFromDefaultNamespace as d5InferTenantFromDefaultNamespace,
  inferTenantFromCurrentOperator,
  singleOperatorHistoryProvesTenant,
  type HistoricalReconcileDisposition,
  type InsufficientEvidenceClass,
  type ProvenBoundEvidenceClass,
  type D5SurfaceComponent,
} from "./reconcile-design";

export {
  buildProvenBoundEvidence,
  classifyHistoricalRecord,
  issueAssociationReceipt,
  rewriteOriginalAuditProvenance,
  rewriteOriginalReceiptProvenance,
  silentlyCopyLegacyKeyToTenantNamespace,
  legacyKeySuppressesTenantKey,
  isInsufficientEvidenceClass,
  isProvenBoundEvidenceClass,
  type BindingEvidenceRecord,
  type ClassificationInput,
  type ClassificationResult,
  type ReconciliationAssociationReceipt,
  type EvidenceTrustClass,
} from "./evidence-model";

export {
  reconcileLedgerHistoricalKey,
  sameRawKeyDistinctAcrossTenants,
  legacyClaimCanSuppressTenant,
  detectDurableKeyCollision,
  replayProtectionWeakened as d5ReplayProtectionWeakened,
  tenantBoundMayAliasLegacyUnbound,
  type LedgerKeyReconcileInput,
  type LedgerKeyReconcileResult,
} from "./reconcile-ledger";

export {
  dryRunHistoricalReconcile,
  dryRunIsIdempotent as d5DryRunIsIdempotent,
  validateReconcileDryRun,
  detectVersionMismatchFailClosed as d5DetectVersionMismatchFailClosed,
  detectD5ReconcileState,
  partialReconcileDisposition,
  claimCompleteWhilePartial,
  restartDeterministicReconcile,
  resetD5ReplayGuard,
  claimDryRunProcessingKey as d5ClaimDryRunProcessingKey,
  writeSimulatedReconcilePlan,
  d5DryRunDesign,
  d5VersioningDesign,
  d5RollbackAccessDesign,
  type D5DryRunReport,
  type D5ReconcileState,
} from "./reconcile-ops";

export {
  createD5SyntheticFixtures,
  destroyD5Fixtures,
  d5FixtureContainsSecrets,
  hashD5File,
  isForbiddenLiveReconcilePath,
  assertHarnessForbidsLiveReconcile,
  fixtureClassificationInputs,
  fixtureLedgerKeys,
  type D5FixtureBundle,
} from "./reconcile-fixtures";

export {
  getD5ReconcileDesignStatusReadonly,
  executeHistoricalReconcile,
  applyReconcilePlan,
  migrateHistoricalBindings,
  backfillHistoricalTenant,
  rewriteLiveHistory,
  bindLegacyHistoryToRick,
  rewriteAuditProvenanceLive,
  rewriteReceiptProvenanceLive,
  copyLegacyKeyIntoTenantSet,
  d5PublicApiCanExecuteReconcile,
  d5PublicApiCanMigrateHistory,
  d5PublicApiCanBackfill,
  d5PublicApiCanRewriteLive,
  d5AuthorizesD6 as d5FacadeAuthorizesD6,
  d5ReopensC2B as d5FacadeReopensC2B,
} from "./d5-facade";

export { auditD5Scope } from "./d5-dependency-audit";
