/**
 * TI-D6A — Backup / checksum / restore-to-copy / marker DESIGN + OPS boundary.
 * AUTHORIZED: APPROVED_BACKUP_MARKERS_ONLY
 * NOT AUTHORIZED: D6B schema DDL, D6C Hermes repartition, D6D ledger/recovery,
 *                 D6E historical reconcile apply, C2B, C3–C5, E/F, BOG open.
 */

export const D6A_MIGRATION_VERSION = "d6a-backup-markers-v1" as const;
export const D6A_SCHEMA_VERSION = "rick.tenant-backup.v1" as const;
export const D6A_MARKER_FILENAME = "_migration/d6a-backup-markers-version.json" as const;
export const D6A_MANIFEST_FILENAME = "BACKUP_MANIFEST.json" as const;
export const D6A_CHECKSUM_ALGORITHM = "sha256" as const;

export const FORBIDDEN_DEFAULT_TENANT_ID = "rick" as const;

/** Marker states D6A may truthfully record. */
export const D6A_MARKER_STATES = [
  "NOT_STARTED",
  "BACKUP_IN_PROGRESS",
  "BACKUP_VERIFIED",
  "READY_FOR_NEXT_SEGMENT",
  "PARTIAL",
  "RECONCILE_REQUIRED",
  "FAILED",
] as const;

export type D6AMarkerState = (typeof D6A_MARKER_STATES)[number];

/**
 * States that MUST NEVER appear on a D6A marker — they imply later segments.
 */
export const FORBIDDEN_D6A_MARKER_IMPLICATIONS = [
  "SCHEMA_MIGRATED",
  "HERMES_REPARTITIONED",
  "LEDGER_MIGRATED",
  "HISTORICAL_RECONCILED",
  "TENANT_ISOLATION_VERIFIED",
  "D6B_COMPLETE",
  "D6C_COMPLETE",
  "D6D_COMPLETE",
  "D6E_COMPLETE",
] as const;

export type ForbiddenD6AMarkerImplication =
  (typeof FORBIDDEN_D6A_MARKER_IMPLICATIONS)[number];

/**
 * Inventoried surfaces later D6 segments may mutate.
 * D6A backs these up; it does not mutate their semantic contents.
 */
export const D6A_BACKUP_SURFACES = [
  {
    id: "cc_app_db",
    label: "Control Center app.db",
    relativePath: "control-center/data/app.db",
    storageClass: "SQLITE" as const,
    includesSidecars: true as const,
    laterSegment: "TI-D6B" as const,
  },
  {
    id: "hermes_memory_json",
    label: "Hermes memory JSON surfaces",
    relativePath: ".hermes/memory",
    glob: "**/*.json",
    storageClass: "JSON" as const,
    laterSegment: "TI-D6C" as const,
  },
  {
    id: "hermes_memory_jsonl",
    label: "Hermes memory JSONL surfaces",
    relativePath: ".hermes/memory",
    glob: "**/*.jsonl",
    storageClass: "JSONL" as const,
    laterSegment: "TI-D6C" as const,
  },
  {
    id: "ago_execution_claims",
    label: "Execution claim ledger",
    relativePath: ".hermes/memory/rick-ordered-execution-claims.json",
    storageClass: "DURABLE_KEY_LEDGER" as const,
    laterSegment: "TI-D6D" as const,
  },
  {
    id: "worker_processed_keys",
    label: "Worker processedKeys state",
    relativePath: ".hermes/memory/workers/store.json",
    storageClass: "DURABLE_KEY_LEDGER" as const,
    laterSegment: "TI-D6D" as const,
  },
  {
    id: "approval_idempotency",
    label: "Approval/idempotency ledger (CC)",
    relativePath: "control-center/data/app.db",
    note: "approval_consumptions table lives in app.db; covered by cc_app_db backup",
    storageClass: "SQLITE" as const,
    laterSegment: "TI-D6D" as const,
  },
  {
    id: "recovery_state",
    label: "Recovery state",
    relativePath: ".hermes/development/recovery",
    storageClass: "FILE_TREE" as const,
    laterSegment: "TI-D6D" as const,
  },
  {
    id: "migration_marker_roots",
    label: "Migration/version-marker roots",
    relativePath: "_migration",
    storageClass: "FILE_TREE" as const,
    laterSegment: "TI-D6A" as const,
  },
] as const;

export type D6ABackupSurfaceId = (typeof D6A_BACKUP_SURFACES)[number]["id"];

/** Fixture-relative layout mirroring live inventory (no live mutation required). */
export const D6A_FIXTURE_SURFACE_LAYOUT = Object.freeze({
  cc_app_db: "control-center/data/app.db",
  cc_app_db_wal: "control-center/data/app.db-wal",
  cc_app_db_shm: "control-center/data/app.db-shm",
  hermes_json: ".hermes/memory/shared/store.json",
  hermes_jsonl: ".hermes/memory/shared/events.jsonl",
  ago_execution_claims: ".hermes/memory/rick-ordered-execution-claims.json",
  worker_processed_keys: ".hermes/memory/workers/store.json",
  recovery_state: ".hermes/development/recovery/last-effect.json",
  migration_marker_roots: "_migration/.keep",
} as const);

export const BACKUP_RECORD_FIELDS = [
  "SOURCE_PATH",
  "BACKUP_PATH",
  "SOURCE_SIZE",
  "BACKUP_SIZE",
  "SOURCE_CHECKSUM",
  "BACKUP_CHECKSUM",
  "CHECKSUM_MATCH",
  "BACKUP_TIMESTAMP",
  "BACKUP_VERSION",
  "ACCESS_CLASS",
] as const;

export const ACCESS_CLASSES = [
  "OWNER_ONLY",
  "OWNER_READWRITE_GROUP_NONE_OTHER_NONE",
  "FIXTURE_TEMP",
  "ISOLATED_SANDBOX",
] as const;

export type AccessClass = (typeof ACCESS_CLASSES)[number];

export const RESTORE_POLICY = Object.freeze({
  restoreOverLiveSources: "FORBIDDEN" as const,
  restoreTargetsAllowed: ["TEMP", "FIXTURE", "ISOLATED_COPY", "SANDBOX"] as const,
  RESTORE_TARGET_IS_LIVE_REQUIRED: "NO" as const,
  SOURCE_MUTATED_BY_RESTORE_TEST_REQUIRED: "NO" as const,
});

export const PARTIAL_STATE_BEHAVIOR = Object.freeze({
  incompleteBackup: "BLOCKED" as const,
  checksumMismatch: "BLOCKED" as const,
  corruptBackup: "BLOCKED" as const,
  crashDuringBackup: "PARTIAL_OR_RECONCILE_REQUIRED" as const,
  overwriteKnownGoodBlindly: "FORBIDDEN" as const,
  authorizeDownstreamMutation: "FORBIDDEN" as const,
  blindRetryAfterUncertainEffect: "FORBIDDEN" as const,
  preserveEvidence: true as const,
  requireDeterministicReconciliation: true as const,
});

export const RECONCILE_BEHAVIOR = Object.freeze({
  onPartial: "RECONCILE_REQUIRED" as const,
  onUnknownMarkerVersion: "FAIL_CLOSED" as const,
  onUnknownMarkerState: "FAIL_CLOSED" as const,
  onVersionMismatch: "FAIL_CLOSED" as const,
  sameVersionWrite: "SAFE_NOOP" as const,
});

export const DATA_PROTECTION_POLICY = Object.freeze({
  mayContainOperatorData: true as const,
  broadenAccess: "FORBIDDEN" as const,
  permissionsNoBroaderThanSource: true as const,
  uploadExternally: "FORBIDDEN" as const,
  publishBackups: "FORBIDDEN" as const,
  exposeSecretsInLogs: "FORBIDDEN" as const,
  printCredentialContents: "FORBIDDEN" as const,
  secretInspection: "METADATA_CHECKSUM_ONLY" as const,
});

export const D6A_BOUNDARY = Object.freeze({
  TI_D6A_AUTHORIZATION: "APPROVED_BACKUP_MARKERS_ONLY" as const,
  TI_D6B_STATUS: "NOT_AUTHORIZED" as const,
  TI_D6C_STATUS: "NOT_AUTHORIZED" as const,
  TI_D6D_STATUS: "NOT_AUTHORIZED" as const,
  TI_D6E_STATUS: "NOT_AUTHORIZED" as const,
  TI_D6_MIGRATION_EXECUTION: "NOT_AUTHORIZED" as const,
  TI_C2B_STATUS: "DEFERRED_BLOCKED_BY_TI_D" as const,
  REAL_APP_DB_SCHEMA_MUTATION: "NO" as const,
  REAL_HERMES_REPARTITION: "NO" as const,
  REAL_LEDGER_MIGRATION: "NO" as const,
  REAL_RECOVERY_MIGRATION: "NO" as const,
  REAL_HISTORICAL_BACKFILL: "NO" as const,
  TENANT_ISOLATION_VERIFIED_FROM_D6A: "NO" as const,
  BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
  GATE_OPEN_DECISION_C: "KEEP_CLOSED" as const,
  LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" as const,
  AUTHORITY_EXPANSION: "NO" as const,
  AUTO_MERGE: false as const,
  CLAIMS_OVERALL_TI_D6_PASS: false as const,
});

export function listD6ASurfaces() {
  return D6A_BACKUP_SURFACES.map((s) => ({ ...s }));
}

export function isAllowedD6AMarkerState(state: string): state is D6AMarkerState {
  return (D6A_MARKER_STATES as readonly string[]).includes(state);
}

export function isForbiddenD6AMarkerImplication(state: string): boolean {
  return (FORBIDDEN_D6A_MARKER_IMPLICATIONS as readonly string[]).includes(state);
}

export function rejectsSilentRickDefault(): true {
  return true;
}

export function defaultTenantIdForBackup(): null {
  return null;
}

export function inferTenantFromDefaultNamespace(_ns?: string): {
  allowed: false;
  reason: string;
} {
  return {
    allowed: false,
    reason: "D6A never infers tenantId; default namespace is not ownership proof",
  };
}
