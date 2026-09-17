/**
 * Rick Tenant Data Migration — TI-D1 + TI-D2
 *
 * TI-D1: migration architecture + fixture tooling + version markers + non-mutating dry-run.
 * TI-D2: app.db schema DESIGN + synthetic fixtures + compatibility/rollback design.
 *
 * Does NOT implement D3–D6, C2B, C3–C5, TI-E/F.
 * Does NOT mutate live durable stores / real app.db.
 * Does NOT expose production executeMigration / applyMigration / backfill / repartition.
 * D2 deny stubs (executeDDL, etc.) throw BLOCKED_BY_TI_D6 only.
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
  d1Authorizes,
  d2Authorizes,
  d1ReopensC2B,
  d2ReopensC2B,
  d2AuthorizesD3,
  d2AuthorizesD4,
  d2AuthorizesD5,
  d2AuthorizesD6,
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
