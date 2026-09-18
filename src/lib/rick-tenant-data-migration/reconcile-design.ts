/**
 * TI-D5 — Historical reconciliation DESIGN only.
 * Surfaces: CC historical rows, Hermes D3 partitions, D4 ledgers.
 * NO live migration. NO silent rick bind. NO audit/receipt rewrite.
 * NO TI-D6 execution. NO C2B reopen.
 */

export const D5_MIGRATION_VERSION =
  "d5-historical-reconciliation-design-v1" as const;
export const D5_SCHEMA_VERSION = "rick.tenant-reconcile.v1" as const;
export const D5_RECONCILE_PLAN_MARKER =
  "_migration/reconcile-plan-version.json" as const;

export const FORBIDDEN_DEFAULT_TENANT_ID = "rick" as const;

/** Explicit disposition set — never collapse into one generic legacy state. */
export const HISTORICAL_DISPOSITIONS = [
  "LEGACY_UNBOUND",
  "TENANT_BINDING_UNKNOWN",
  "QUARANTINED_LEGACY",
  "SINGLE_OPERATOR_LEGACY_PARTITION",
  "RECONCILE_REQUIRED",
  "PROVEN_BOUND",
  "PARTIAL_RECONCILE",
] as const;

export type HistoricalReconcileDisposition =
  (typeof HISTORICAL_DISPOSITIONS)[number];

export const DEFAULT_LEGACY_DISPOSITION: HistoricalReconcileDisposition =
  "LEGACY_UNBOUND";

export const D5_SURFACE_COMPONENTS = [
  "cc_sessions",
  "cc_tasks",
  "cc_task_commands",
  "cc_audits",
  "cc_receipts",
  "cc_approvals",
  "hermes_json_shared_unscoped",
  "hermes_jsonl_legacy_unbound",
  "ago_durable_ledger",
  "worker_processed_keys",
  "recovery_history",
  "cc_approval_consumptions",
] as const;

export type D5SurfaceComponent = (typeof D5_SURFACE_COMPONENTS)[number];

export const LIVE_RECONCILE_PATHS = Object.freeze({
  cc_sessions: "control-center/**/app.db#sessions",
  cc_tasks: "control-center/**/app.db#tasks",
  cc_task_commands: "control-center/**/app.db#task_commands",
  cc_audits: "control-center/**/app.db#audit_events",
  cc_receipts: "control-center/**/app.db#receipts",
  cc_approvals: "control-center/**/app.db#approvals",
  hermes_json: ".hermes/memory/**/*.json",
  hermes_jsonl: ".hermes/memory/**/*.jsonl",
  ago_durable_ledger: ".hermes/memory/rick-ordered-execution-claims.json",
  worker_processed_keys: ".hermes/memory/workers/store.json#processedKeys",
  recovery_history: ".hermes/development/recovery/",
} as const);

/**
 * Evidence that is NEVER sufficient for PROVEN_BOUND.
 * Historical existence in Michael's single-operator Rick env is not proof.
 */
export const INSUFFICIENT_EVIDENCE_CLASSES = Object.freeze([
  "FILE_LOCATION_ALONE",
  "DEFAULT_NAMESPACE_RICK",
  "CURRENT_OPERATOR_IDENTITY",
  "FILENAME_NAMING",
  "PROCESS_GLOBAL_STATE",
  "NARRATIVE_TEXT",
  "CURRENT_SINGLE_USER_DEPLOYMENT",
  "INFERRED_FROM_ADJACENT_RECORDS",
  "MISSING_TENANT_FIELD",
  "STALE_MEMORY_SUMMARY",
  "GENERATED_METADATA_WITHOUT_ORIGINAL_PROVENANCE",
] as const);

export type InsufficientEvidenceClass =
  (typeof INSUFFICIENT_EVIDENCE_CLASSES)[number];

/**
 * Evidence classes that MAY classify PROVEN_BOUND when fully populated
 * and contradiction-free. Most still require human acceptance.
 */
export const PROVEN_BOUND_EVIDENCE_CLASSES = Object.freeze([
  "EXPLICIT_TENANT_FIELD_WITH_DURABLE_PROVENANCE",
  "CRYPTOGRAPHIC_TENANT_BINDING",
  "HUMAN_ACCEPTED_BINDING_RECEIPT",
  "MIGRATION_ERA_TENANT_SCOPED_WRITE",
] as const);

export type ProvenBoundEvidenceClass =
  (typeof PROVEN_BOUND_EVIDENCE_CLASSES)[number];

export const EVIDENCE_FIELD_REQUIREMENTS = Object.freeze({
  requiredFields: [
    "evidenceSource",
    "provenance",
    "tenantIdentifier",
    "recordOrResourceId",
    "timestampOrFreshness",
    "confidenceTrustClass",
    "cryptographicOrDurableBinding",
    "contradictions",
    "sufficientByItself",
    "humanAcceptanceRequired",
  ] as const,
});

export const LEGACY_UNBOUND_POLICY = Object.freeze({
  primaryDisposition: "LEGACY_UNBOUND" as const,
  whenEvidenceInsufficient: "LEAVE_UNBOUND" as const,
  maySilentlyBindToRick: false as const,
  mayInferTenantFromDefaultNamespace: false as const,
  currentOperatorIsNotHistoricalProof: true as const,
  singleOperatorHistoryIsNotMtProof: true as const,
  forceAssignToEaseMigration: "FORBIDDEN" as const,
});

export const AUDIT_RECEIPT_IMMUTABILITY = Object.freeze({
  rewriteOriginalAuditProvenance: "FORBIDDEN" as const,
  rewriteOriginalReceiptProvenance: "FORBIDDEN" as const,
  fabricateOriginalTenantBinding: "FORBIDDEN" as const,
  associationViaSeparateReceipt: "REQUIRED" as const,
  originalRecordPreservedUnchanged: true as const,
  retroactivePretendOriginalCarriedTenant: "FORBIDDEN" as const,
});

export const MIXED_TRUST_POLICY = Object.freeze({
  conflictingTenantEvidence: "RECONCILE_REQUIRED" as const,
  automaticTieBreak: "FORBIDDEN" as const,
  mixedTrustStream: "RECONCILE_REQUIRED" as const,
});

export const CROSS_TENANT_REFERENCE_POLICY = Object.freeze({
  recordARefsTenantBResource: "RECONCILE_REQUIRED" as const,
  unknownRefsProvenTenant: "RECONCILE_REQUIRED" as const,
  provenRefsLegacyUnbound: "RECONCILE_REQUIRED" as const,
  conflictingParentChild: "RECONCILE_REQUIRED" as const,
  duplicatedHistoricalIds: "RECONCILE_REQUIRED" as const,
  failClosed: true as const,
  automaticResolution: "FORBIDDEN" as const,
});

export const LEDGER_RECONCILIATION_POLICY = Object.freeze({
  claimKeys: "RECONCILE_OR_LEAVE_LEGACY_UNBOUND" as const,
  approvalKeys: "RECONCILE_OR_LEAVE_LEGACY_UNBOUND" as const,
  processedKeys: "RECONCILE_OR_LEAVE_LEGACY_UNBOUND" as const,
  idempotencyKeys: "RECONCILE_OR_LEAVE_LEGACY_UNBOUND" as const,
  recoveryIds: "RECONCILE_OR_LEAVE_LEGACY_UNBOUND" as const,
  replayLedgers: "RECONCILE_OR_LEAVE_LEGACY_UNBOUND" as const,
  unprovableRemainIn: "LEGACY_UNBOUND" as const,
  silentCopyIntoTenantNamespace: "FORBIDDEN" as const,
});

export const REPLAY_PROTECTION_DESIGN = Object.freeze({
  oldKeyReplay: "FORBIDDEN" as const,
  duplicateClaimAcceptance: "FORBIDDEN" as const,
  duplicateProcessedKeyConsumption: "FORBIDDEN" as const,
  tenantAKeySuppressesTenantB: "FORBIDDEN" as const,
  tenantBoundAliasesLegacyUnbound: "FORBIDDEN" as const,
  collisionChecks: "DETERMINISTIC_REQUIRED" as const,
  weakened: false as const,
});

export const PARTIAL_RECONCILIATION_DESIGN = Object.freeze({
  halfwayStopDispositions: [
    "PARTIAL_RECONCILE",
    "RECONCILE_REQUIRED",
  ] as const,
  falseCompletion: "FORBIDDEN" as const,
  claimCompleteWhilePartial: "FORBIDDEN" as const,
  rerunDeterministic: true as const,
  rerunIdempotent: true as const,
});

export const VERSIONING_DESIGN = Object.freeze({
  schema: D5_SCHEMA_VERSION,
  migrationVersion: D5_MIGRATION_VERSION,
  markerFile: D5_RECONCILE_PLAN_MARKER,
  fixtureOnlyUnderD5: true as const,
  liveMarkerWrite: "BLOCKED_BY_TI_D6" as const,
  versionMismatchDisposition: "fail_closed" as const,
  unknownVersionDisposition: "fail_closed" as const,
});

export const DRY_RUN_DESIGN = Object.freeze({
  mutatesSource: false as const,
  mutatesLiveHermes: false as const,
  mutatesLiveAppDb: false as const,
  mutatesLiveLedger: false as const,
  operatesOn: "FIXTURE_OR_TEMP_COPY" as const,
  idempotent: true as const,
  returnsDispositionCounts: true as const,
  returnsPlanHash: true as const,
  identifiesUnresolved: true as const,
  identifiesCrossTenantRefs: true as const,
  identifiesCollisions: true as const,
  identifiesMixedTrust: true as const,
  simulatedVsActual: "SIMULATED_ONLY_UNDER_D5" as const,
});

export const ROLLBACK_ACCESS_DESIGN = Object.freeze({
  d5WidensResourceAccess: false as const,
  classificationGrantsReadWrite: "FORBIDDEN" as const,
  d6RollbackRequiresSourceBackup: true as const,
  d6RestorePreMigrationLayout: true as const,
  d5ExecutesRollback: false as const,
  d5ExecutesRealMigration: false as const,
});

export const ASK_QUEUE_HUMAN_DECISION = Object.freeze({
  defaultForPotentialBind: "LEAVE_UNBOUND" as const,
  humanDecisionCreatesSeparateReceipt: true as const,
  humanApprovalRewritesOriginalProvenance: "FORBIDDEN" as const,
});

export const TI_D6_PREREQUISITES = Object.freeze({
  TI_D5_DESIGN_APPROVED: true,
  HUMAN_APPROVE_TI_D6: "REQUIRED" as const,
  BACKUP_COMPLETE: "REQUIRED" as const,
  DRY_RUN_PASS_ON_BACKUP_COPY: "REQUIRED" as const,
  VALIDATION_PASS: "REQUIRED" as const,
  NO_SILENT_RICK_BIND: true as const,
  NO_AUDIT_RECEIPT_REWRITE: true as const,
  C2B_REQUIRES_SEPARATE_DECISION: true as const,
  executablePathAuthorizedUnderD5: false as const,
});

export const D5_BOUNDARY = Object.freeze({
  D5_CAN_REPRESENT_ALL_DISPOSITIONS: "YES" as const,
  D5_REQUIRES_SILENT_HISTORICAL_BIND: "NO" as const,
  REAL_APP_DB_MUTATION: "NO" as const,
  REAL_HERMES_MUTATION: "NO" as const,
  REAL_LEDGER_REWRITE: "NO" as const,
  REAL_HISTORICAL_BACKFILL: "NO" as const,
  TENANT_ISOLATION_VERIFIED_FROM_D5: "NO" as const,
  TI_D5_AUTHORIZATION: "APPROVED_DESIGN_ONLY" as const,
  TI_D6_STATUS: "NOT_AUTHORIZED" as const,
  TI_C2B_STATUS: "DEFERRED_BLOCKED_BY_TI_D" as const,
  AUTHORITY_EXPANSION: "NO" as const,
  REPLAY_PROTECTION_WEAKENED: "NO" as const,
});

export function listD5Surfaces(): readonly D5SurfaceComponent[] {
  return D5_SURFACE_COMPONENTS;
}

export function isAllowedReconcileDisposition(
  status: string,
): status is HistoricalReconcileDisposition {
  return (HISTORICAL_DISPOSITIONS as readonly string[]).includes(status);
}

export function rejectsSilentRickDefault(): true {
  return true;
}

export function defaultTenantIdForLegacyHistory(): null {
  return null;
}

export function inferTenantFromDefaultNamespace(_ns?: string): {
  allowed: false;
  disposition: "LEGACY_UNBOUND";
} {
  return { allowed: false, disposition: "LEGACY_UNBOUND" };
}

export function inferTenantFromCurrentOperator(_owner?: string): {
  allowed: false;
  disposition: "LEGACY_UNBOUND";
} {
  return { allowed: false, disposition: "LEGACY_UNBOUND" };
}

export function singleOperatorHistoryProvesTenant(): false {
  return false;
}
