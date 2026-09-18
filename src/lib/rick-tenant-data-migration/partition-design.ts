/**
 * TI-D3 — Hermes durable store tenant-partition DESIGN only.
 * Covers worker / execution / software-factory / events / scout / development ledgers.
 * NO live .hermes rewrite. NO TI-D6 execution. NO silent rick bind.
 */

export const D3_MIGRATION_VERSION = "d3-hermes-partition-design-v1" as const;
export const D3_SCHEMA_VERSION = "hermes.tenant-partition.v1" as const;
export const SELECTED_PARTITION_PATTERN = "DIRECTORY_PER_TENANT_PLUS_LEGACY_BUCKET" as const;

export const FORBIDDEN_DEFAULT_TENANT_ID = "rick" as const;

export const TENANT_BINDING_STATUSES = [
  "LEGACY_UNBOUND",
  "TENANT_BINDING_UNKNOWN",
  "BOUND",
  "QUARANTINED_LEGACY",
  "RECONCILE_REQUIRED",
  "SINGLE_OPERATOR_LEGACY_PARTITION",
] as const;

export type HermesBindingStatus = (typeof TENANT_BINDING_STATUSES)[number];

export const DEFAULT_LEGACY_BINDING_STATUS: HermesBindingStatus =
  "LEGACY_UNBOUND";

/** Surfaces authorized under TI-D3 design inventory. */
export const D3_SURFACE_COMPONENTS = [
  "worker_store",
  "worker_events",
  "execution_store",
  "software_factory_store",
  "scout_orchestrator_ledgers",
] as const;

export type D3SurfaceComponent = (typeof D3_SURFACE_COMPONENTS)[number];

export const LIVE_HERMES_PATHS = Object.freeze({
  worker_store: ".hermes/memory/workers/store.json",
  worker_events: ".hermes/memory/workers/events.jsonl",
  execution_store: ".hermes/memory/execution/store.json",
  software_factory_store: ".hermes/memory/software-factory/store.json",
  scout_orchestrator_ledgers: ".hermes/memory/scout-runs/",
  development_ledgers: ".hermes/development/",
} as const);

/**
 * Target layout (DESIGN). Relative to hermes memory root.
 * Tenant A and Tenant B never share a file. Legacy never shares with bound.
 */
export const PARTITION_LAYOUT = Object.freeze({
  pattern: SELECTED_PARTITION_PATTERN,
  rootRelative: ".hermes/memory",
  tenantsDir: "tenants",
  legacyDir: "legacy-unbound",
  migrationMetaDir: "_migration",
  perTenantRelative: {
    worker_store: "workers/store.json",
    worker_events: "workers/events.jsonl",
    execution_store: "execution/store.json",
    software_factory_store: "software-factory/store.json",
    scout_orchestrator_ledgers: "scout-runs/",
  },
  /** Shared mixed files are forbidden after partition. */
  mixedTrustAllowed: false as const,
  /** Default namespace "rick" is never an implicit bind target. */
  silentRickBindForbidden: true as const,
});

export type PartitionPathSpec = {
  component: D3SurfaceComponent;
  storageClass: "JSON" | "JSONL" | "FILE_TREE";
  livePath: string;
  tenantRelativePath: string;
  legacyRelativePath: string;
  orderingPreserved: boolean;
};

export const PARTITION_PATH_SPECS: readonly PartitionPathSpec[] = Object.freeze([
  {
    component: "worker_store",
    storageClass: "JSON",
    livePath: LIVE_HERMES_PATHS.worker_store,
    tenantRelativePath: "workers/store.json",
    legacyRelativePath: "workers/store.json",
    orderingPreserved: true,
  },
  {
    component: "worker_events",
    storageClass: "JSONL",
    livePath: LIVE_HERMES_PATHS.worker_events,
    tenantRelativePath: "workers/events.jsonl",
    legacyRelativePath: "workers/events.jsonl",
    orderingPreserved: true,
  },
  {
    component: "execution_store",
    storageClass: "JSON",
    livePath: LIVE_HERMES_PATHS.execution_store,
    tenantRelativePath: "execution/store.json",
    legacyRelativePath: "execution/store.json",
    orderingPreserved: true,
  },
  {
    component: "software_factory_store",
    storageClass: "JSON",
    livePath: LIVE_HERMES_PATHS.software_factory_store,
    tenantRelativePath: "software-factory/store.json",
    legacyRelativePath: "software-factory/store.json",
    orderingPreserved: true,
  },
  {
    component: "scout_orchestrator_ledgers",
    storageClass: "JSONL",
    livePath: LIVE_HERMES_PATHS.scout_orchestrator_ledgers,
    tenantRelativePath: "scout-runs/",
    legacyRelativePath: "scout-runs/",
    orderingPreserved: true,
  },
]);

export const LEGACY_UNBOUND_POLICY = Object.freeze({
  primaryDisposition: "LEGACY_UNBOUND" as const,
  /** Historical records without proven tenant stay here forever until D5/D6 with evidence. */
  bucket: "legacy-unbound",
  maySilentlyBindToRick: false as const,
  mayInferTenantFromDefaultNamespace: false as const,
  unprovableMustRemain: "LEGACY_UNBOUND" as const,
  alternateFailClosed: ["QUARANTINED_LEGACY", "TENANT_BINDING_UNKNOWN", "RECONCILE_REQUIRED"] as const,
});

export const JSON_PARTITION_STRATEGY = Object.freeze({
  strategy: "COPY_SPLIT_WRITE_NEW_FILES" as const,
  /** Source file is never destroyed under design/dry-run; D6 keeps backup then may retire. */
  sourceDestruction: "FORBIDDEN_UNDER_D3" as const,
  /** Deterministic key sort before write. */
  deterministicKeyOrder: true as const,
  recordEnvelope: {
    tenant_id: "string|null",
    tenant_binding_status: "HermesBindingStatus",
    payload: "original_record",
    provenance: "optional_evidence_ref",
  },
  mixedTenantInSameFile: "RECONCILE_REQUIRED" as const,
  missingTenantId: "LEGACY_UNBOUND" as const,
  ambiguousTenantId: "RECONCILE_REQUIRED" as const,
  emptyStringTenant: "fail_closed_missing" as const,
});

export const JSONL_PARTITION_STRATEGY = Object.freeze({
  strategy: "ROTATE_SOURCE_THEN_APPEND_SPLIT" as const,
  /** Preserve append order within each destination stream. */
  preserveEventOrdering: true as const,
  rotationSuffix: ".pre-d3-partition.jsonl" as const,
  sourceRewriteInPlace: "FORBIDDEN_UNDER_D3" as const,
  lineHashForReplayProtection: true as const,
  crossTenantReferenceDetection: true as const,
  partialStreamState: "RECONCILE_REQUIRED" as const,
});

export const VERSIONING_DESIGN = Object.freeze({
  schema: D3_SCHEMA_VERSION,
  migrationVersion: D3_MIGRATION_VERSION,
  markerFile: "_migration/version.json",
  fixtureOnlyUnderD3: true as const,
  liveMarkerWrite: "BLOCKED_BY_TI_D6" as const,
  versionMismatchDisposition: "fail_closed" as const,
});

export const DRY_RUN_DESIGN = Object.freeze({
  mutatesSource: false as const,
  mutatesLiveHermes: false as const,
  operatesOn: "FIXTURE_OR_TEMP_COPY" as const,
  idempotent: true as const,
  simulatedVsActual: "SIMULATED_ONLY_UNDER_D3" as const,
  receiptAction: "DRY_RUN" as const,
});

export const VALIDATION_DESIGN = Object.freeze({
  missingTenant: "fail_closed" as const,
  ambiguousTenant: "fail_closed" as const,
  mixedTrustStore: "detect_and_reconcile" as const,
  crossTenantReference: "detect_and_reconcile" as const,
  silentRickBind: "forbidden" as const,
  tenantIsolationVerifiedFromD3: false as const,
});

export const ROLLBACK_DESIGN = Object.freeze({
  backupRequirement: "REQUIRED" as const,
  restoreFromBackup: true as const,
  rollbackWidensAccess: false as const,
  accessEnvelopeAfterRollback: "SHARED_UNSCOPED_LEGACY_UNBOUND" as const,
  deterministic: true as const,
  liveRollbackExecution: "BLOCKED_BY_TI_D6" as const,
});

export const RECONCILE_STATES = Object.freeze({
  PARTIALLY_MIGRATED: "RECONCILE_REQUIRED" as const,
  VERSION_MISMATCH: "fail_closed" as const,
  DUPLICATE_PROCESSING: "prevented_by_receipt_hash" as const,
  MIXED_TRUST: "RECONCILE_REQUIRED" as const,
  CROSS_TENANT_REF: "RECONCILE_REQUIRED" as const,
  UNKNOWN_TENANT: "fail_closed" as const,
});

export const BACKUP_REQUIREMENTS = Object.freeze({
  beforeAnyLiveMutation: "REQUIRED" as const,
  underD3: "N_A_DESIGN_AND_FIXTURE_ONLY" as const,
  checksumAlgorithm: "sha256" as const,
  retainSourceUntilVerified: true as const,
});

export const IDEMPOTENCE_DESIGN = Object.freeze({
  dryRunRepeated: "same_evidence_hash" as const,
  duplicateReceiptPrevention: true as const,
  replayProtectionKey: "component+sourceHash+migrationVersion" as const,
});

export const AUDIT_EVIDENCE_DESIGN = Object.freeze({
  schema: "rick.tenant-data-migration.d3-partition.audit.v1" as const,
  requiredFields: [
    "component",
    "sourceHash",
    "plannedTenantPaths",
    "legacyUnboundCount",
    "wouldMutate",
    "migrationVersion",
  ] as const,
  claimsTenantIsolationVerified: false as const,
});

/** Exact prerequisites before any later TI-D6 hermes execution may be considered. */
export const TI_D6_PREREQUISITES = Object.freeze({
  TI_D3_DESIGN_APPROVED: true,
  TI_D4_LEDGER_IDEMPOTENCY_DESIGN: "REQUIRED_BEFORE_KEY_LEDGERS" as const,
  TI_D5_HISTORICAL_RECONCILIATION: "REQUIRED_BEFORE_BINDING_LEGACY" as const,
  HUMAN_APPROVE_TI_D6: "REQUIRED" as const,
  BACKUP_COMPLETE: "REQUIRED" as const,
  DRY_RUN_PASS_ON_BACKUP_COPY: "REQUIRED" as const,
  VALIDATION_PASS: "REQUIRED" as const,
  TENANT_ISOLATION_VERIFIED: "STILL_NO_UNTIL_FULL_STAGE" as const,
  C2B_REQUIRES_SEPARATE_DECISION: true as const,
  executablePathAuthorizedUnderD3: false as const,
});

export const D3_BOUNDARY = Object.freeze({
  D3_CAN_REPRESENT_LEGACY_UNBOUND: "YES" as const,
  D3_REQUIRES_SILENT_HISTORICAL_BIND: "NO" as const,
  REAL_HERMES_MUTATION: "NO" as const,
  REAL_TENANT_REPARTITION: "NO" as const,
  REAL_HISTORICAL_BACKFILL: "NO" as const,
  SELECTED_PARTITION_PATTERN,
  MIXED_TRUST_STORES: "FORBIDDEN" as const,
  TENANT_ISOLATION_VERIFIED_FROM_D3: "NO" as const,
  TI_D6_STATUS: "NOT_AUTHORIZED" as const,
  TI_C2B_STATUS: "DEFERRED_BLOCKED_BY_TI_D" as const,
});

export function getPartitionSpec(
  component: string,
): PartitionPathSpec | undefined {
  return PARTITION_PATH_SPECS.find((s) => s.component === component);
}

export function listD3Surfaces(): readonly PartitionPathSpec[] {
  return PARTITION_PATH_SPECS;
}

export function isAllowedHermesBindingStatus(
  status: string,
): status is HermesBindingStatus {
  return (TENANT_BINDING_STATUSES as readonly string[]).includes(status);
}

export function validateHermesBindingPair(
  tenantId: string | null | undefined,
  status: string,
): { ok: boolean; reason?: string } {
  if (!isAllowedHermesBindingStatus(status)) {
    return { ok: false, reason: "unknown_binding_status" };
  }
  if (status === "BOUND") {
    if (tenantId == null || tenantId === "") {
      return { ok: false, reason: "BOUND_requires_non_null_tenant_id" };
    }
    return { ok: true };
  }
  if (tenantId != null && tenantId !== "") {
    return { ok: false, reason: "non_BOUND_requires_null_tenant_id" };
  }
  return { ok: true };
}

export function rejectsSilentRickDefault(): true {
  return true;
}

export function defaultTenantIdForLegacyHermes(): null {
  return null;
}

export function inferTenantFromDefaultNamespace(
  _defaultNs?: string,
): { allowed: false; disposition: "LEGACY_UNBOUND" } {
  return { allowed: false, disposition: "LEGACY_UNBOUND" };
}
