/**
 * TI-D1 — Tenant data migration architecture types (design/tooling only).
 * No D2–D6 execution. No C2B. No real durable mutation.
 */

export type StorageClass =
  | "SQLITE"
  | "JSON"
  | "JSONL"
  | "FILE_TREE"
  | "DURABLE_KEY_LEDGER"
  | "OBSERVATIONAL_QUEUE"
  | "EPHEMERAL_RAM";

export type CurrentScope = "SHARED_UNSCOPED" | "PROCESS_LOCAL" | "UNKNOWN";

export type LegacyStatus =
  | "LEGACY_UNBOUND"
  | "TENANT_BINDING_UNKNOWN"
  | "QUARANTINED_LEGACY"
  | "SINGLE_OPERATOR_LEGACY_PARTITION"
  | "RECONCILE_REQUIRED"
  | "N_A_EPHEMERAL";

export type HistoricalDisposition =
  | "LEGACY_UNBOUND"
  | "TENANT_BINDING_UNKNOWN"
  | "QUARANTINED_LEGACY"
  | "SINGLE_OPERATOR_LEGACY_PARTITION"
  | "RECONCILE_REQUIRED";

export type DesignPhase =
  | "TI-D1"
  | "TI-D2"
  | "TI-D3"
  | "TI-D4"
  | "TI-D5"
  | "TI-D6"
  | "TI-D6A";

export type RiskClass = "LOW" | "MED" | "HIGH" | "CRITICAL";

export type MigrationState =
  | "NOT_STARTED"
  | "DRY_RUN_ONLY"
  | "MIGRATION_PLANNED"
  | "PARTIALLY_MIGRATED"
  | "MIGRATION_COMPLETE_UNVERIFIED"
  | "RECONCILE_REQUIRED";

export type ReceiptAction =
  | "INVENTORY"
  | "PLAN"
  | "DRY_RUN"
  | "VALIDATE"
  | "RECONCILE_PLAN";

/** Forbidden under D1 — rejected if attempted */
export type ForbiddenReceiptAction =
  | "MIGRATED"
  | "BACKFILLED"
  | "REPARTITIONED"
  | "BOUND"
  | "EXECUTED";

export type MigrationDescriptor = {
  component: string;
  pathPattern: string;
  storageClass: StorageClass;
  currentScope: CurrentScope;
  legacyStatus: LegacyStatus;
  schemaVersion: string | null;
  migrationVersion: string | null;
  historicalBindingProvable: boolean;
  targetDesignPhase: DesignPhase;
  requiresD2: boolean;
  requiresD3: boolean;
  requiresD4: boolean;
  requiresD5: boolean;
  requiresD6: boolean;
  riskClass: RiskClass;
  rollbackStrategy: string;
  dryRunSupport: boolean;
  mutationAllowed: false;
};

export type VersionMarker = {
  schema: "rick.tenant-data-migration.version.v1";
  component: string;
  migrationVersion: string;
  designPhase: DesignPhase;
  fixtureOnly: true;
  writtenAt: string;
  /** Must never point at a live durable store under D1 */
  locationClass: "FIXTURE" | "TEMP" | "ISOLATED_TEST_DB" | "IN_MEMORY" | "DRY_RUN_REPORT";
};

export type DryRunResult = {
  component: string;
  storageClass: StorageClass;
  sourceVersion: string | null;
  targetDesignPhase: DesignPhase;
  recordItemCount: number | null;
  legacyUnboundCount: number;
  unknownBindingCount: number;
  collisionCount: number;
  duplicateKeyCount: number;
  mixedTrustDetected: boolean;
  migrationRequired: boolean;
  repartitionRequired: boolean;
  backfillRequired: boolean;
  reconciliationRequired: boolean;
  recommendedDisposition: HistoricalDisposition;
  risk: RiskClass;
  blockedBy: string[];
  wouldMutate: false;
  receiptId: string;
  timestamp: string;
  sourceProvenance: string;
};

export type MigrationReceipt = {
  schema: "rick.tenant-data-migration.receipt.v1";
  receiptId: string;
  action: ReceiptAction;
  component: string | "MULTI";
  timestamp: string;
  evidenceHash: string;
  wouldMutate: false;
  notes: string[];
};

export type RollbackPlan = {
  component: string;
  backupRequirement: "REQUIRED" | "N_A_EPHEMERAL";
  restoreStrategy: string;
  accessEnvelopeBefore: string;
  accessEnvelopeAfter: string;
  rollbackWidensAccess: false;
  partialMigrationDetection: string;
  resumeMarkerModel: string;
};

export type MigrationPlan = {
  schema: "rick.tenant-data-migration.plan.v1";
  planId: string;
  descriptors: MigrationDescriptor[];
  authoritative: false;
  canSelfExecute: false;
  createdAt: string;
};

export type LetterLockStamp = {
  TI_D1_MIGRATION_ARCHITECTURE: "APPROVED";
  TI_D1_IMPLEMENTATION_RESULT?: "PASS";
  TI_D1_CLOSEOUT_STATUS?: "PASS";
  TI_D2_APP_DB_SCHEMA_DESIGN: "APPROVED" | "NOT_AUTHORIZED";
  TI_D3_HERMES_PARTITION_DESIGN: "APPROVED" | "NOT_AUTHORIZED";
  TI_D4_LEDGER_IDEMPOTENCY_DESIGN: "APPROVED" | "NOT_AUTHORIZED";
  TI_D5_HISTORICAL_RECONCILIATION: "APPROVED" | "NOT_AUTHORIZED";
  /** D6A backup/markers segment only — does not authorize D6B–E. */
  TI_D6A_BACKUP_MARKERS?: "APPROVED" | "NOT_AUTHORIZED";
  /** D6B Control Center schema migration only (APPROVED after named APPROVE_TI_D6B_*). */
  TI_D6B_CC_SCHEMA?: "APPROVED" | "NOT_AUTHORIZED";
  TI_D6C_HERMES_REPARTITION?: "APPROVED" | "NOT_AUTHORIZED";
  TI_D6D_LEDGER_RECOVERY?: "APPROVED" | "NOT_AUTHORIZED";
  TI_D6E_HISTORICAL_RECONCILE?: "APPROVED" | "NOT_AUTHORIZED";
  /** Full / unscoped D6 migration execution remains locked even when D6A/D6B segments are APPROVED. */
  TI_D6_MIGRATION_EXECUTION: "NOT_AUTHORIZED";
  TI_C2B_DURABLE_PROPAGATION: "DEFERRED_BLOCKED_BY_TI_D";
  TI_C3_WORKER_TOOL_AUTHORIZATION: "NOT_AUTHORIZED";
  TI_C4_RESOURCE_ACCESS_WRAPPERS: "NOT_AUTHORIZED";
  TI_C5_CONTROL_CENTER_TENANT_VIEWS: "NOT_AUTHORIZED";
  TI_E_CREDENTIAL_CHANGES: "NOT_AUTHORIZED";
  TI_F_PRODUCTION_TENANT_USE: "NOT_AUTHORIZED";
  TENANT_ISOLATION_VERIFIED: "NO";
  BUSINESS_OPERATIONS_GATE: "CLOSED";
  GATE_OPEN_DECISION_C: "KEEP_CLOSED";
  LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED";
  AUTHORITY_EXPANSION: "NO";
  REAL_TENANT_MUTATIONS_EXECUTED: "NO";
};
