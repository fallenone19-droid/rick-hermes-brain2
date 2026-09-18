/**
 * TI-D4 — Durable ledger / idempotency / claim / recovery namespace DESIGN only.
 * Surfaces: AGO claims, worker processedKeys, recovery history, approval-key semantics shape.
 * NO live .hermes rewrite. NO TI-D6 execution. NO silent rick bind. NO C2B reopen.
 */

export const D4_MIGRATION_VERSION = "d4-ledger-idempotency-design-v1" as const;
export const D4_SCHEMA_VERSION = "hermes.tenant-ledger.v1" as const;
export const SELECTED_LEDGER_PATTERN =
  "TENANT_PREFIXED_KEY_NAMESPACE_PLUS_LEGACY_UNBOUND_BUCKET" as const;

export const FORBIDDEN_DEFAULT_TENANT_ID = "rick" as const;

export const LEDGER_BINDING_STATUSES = [
  "LEGACY_UNBOUND",
  "TENANT_BINDING_UNKNOWN",
  "BOUND",
  "QUARANTINED_LEGACY",
  "RECONCILE_REQUIRED",
] as const;

export type LedgerBindingStatus = (typeof LEDGER_BINDING_STATUSES)[number];

export const DEFAULT_LEGACY_BINDING_STATUS: LedgerBindingStatus =
  "LEGACY_UNBOUND";

export const D4_SURFACE_COMPONENTS = [
  "ago_durable_ledger",
  "worker_processed_keys",
  "recovery_history",
  "cc_approval_consumptions",
] as const;

export type D4SurfaceComponent = (typeof D4_SURFACE_COMPONENTS)[number];

export const LIVE_LEDGER_PATHS = Object.freeze({
  ago_durable_ledger: ".hermes/memory/rick-ordered-execution-claims.json",
  worker_processed_keys: ".hermes/memory/workers/store.json#processedKeys",
  recovery_history: ".hermes/development/recovery/",
  cc_approval_consumptions: "control-center/**/app.db#approval_consumptions",
} as const);

/**
 * Durable key identity: tenant is part of the namespace.
 * tenantA+opKey must NEVER equal tenantB+opKey.
 */
export const KEY_NAMESPACE_DESIGN = Object.freeze({
  pattern: SELECTED_LEDGER_PATTERN,
  separator: "::" as const,
  boundForm: "tenant/{tenantId}::{rawKey}" as const,
  legacyForm: "legacy-unbound::{rawKey}" as const,
  unknownForm: "tenant-binding-unknown::{rawKey}" as const,
  quarantineForm: "quarantined-legacy::{rawKey}" as const,
  silentRickBindForbidden: true as const,
  defaultNamespaceIsNotProof: true as const,
  collisionResistance: "tenant_id_in_durable_key" as const,
});

export const CLAIM_OWNERSHIP_DESIGN = Object.freeze({
  ownerField: "tenant_id" as const,
  statusField: "tenant_binding_status" as const,
  claimStateField: "claim_state" as const,
  claimStates: [
    "AVAILABLE",
    "CLAIMED",
    "COMPLETED",
    "STALE",
    "CRASH_AFTER_CLAIM",
    "RECONCILE_REQUIRED",
  ] as const,
  staleTtlDesign: "design_marker_only_under_d4" as const,
  crashAfterClaimDisposition: "RECONCILE_REQUIRED" as const,
  blindReplayAfterUnknownEffect: "FORBIDDEN" as const,
  crossTenantClaimAlias: "FORBIDDEN" as const,
});

export const PROCESSED_KEYS_DESIGN = Object.freeze({
  strategy: "PER_TENANT_SET_PLUS_LEGACY_UNBOUND_SET" as const,
  layout: {
    tenants: "tenants/{tenantId}/workers/processedKeys.json",
    legacy: "legacy-unbound/workers/processedKeys.json",
  },
  sameRawKeyAcrossTenants: "ALLOWED_DISTINCT_NAMESPACES" as const,
  crossTenantConsume: "FORBIDDEN" as const,
  legacyReinterpretAsBound: "FORBIDDEN" as const,
});

export const RECOVERY_NAMESPACE_DESIGN = Object.freeze({
  strategy: "PER_TENANT_DIR_PLUS_LEGACY_UNBOUND_ARCHIVE" as const,
  layout: {
    tenants: "tenants/{tenantId}/recovery/",
    legacy: "legacy-unbound/recovery/",
  },
  crossTenantMutation: "FORBIDDEN" as const,
  unboundInferredTenant: "FORBIDDEN" as const,
  loseProvenanceOnRetry: "FORBIDDEN" as const,
  crashAfterClaimRecovery: "RECONCILE_REQUIRED_NO_BLIND_REPLAY" as const,
});

export const APPROVAL_KEY_SEMANTICS_DESIGN = Object.freeze({
  APPROVAL_KEY_SCHEMA_SHAPE: "DESIGNED_IN_D2" as const,
  APPROVAL_KEY_SEMANTICS: "DESIGNED_IN_D4" as const,
  LEGACY_KEY_RECONCILIATION: "DEFERRED_TO_TI_D5" as const,
  dualNamespaceUntilReconcile: true as const,
  opaqueTokenPkPreserved: true as const,
  tenantCompositeCandidate:
    "UNIQUE(tenant_id, stage_id, task_id, approval_id) — semantics now designed; exec D6" as const,
});

export const LEGACY_UNBOUND_POLICY = Object.freeze({
  primaryDisposition: "LEGACY_UNBOUND" as const,
  maySilentlyBindToRick: false as const,
  mayInferTenantFromDefaultNamespace: false as const,
  unprovableMustRemain: "LEGACY_UNBOUND" as const,
  alternateFailClosed: [
    "QUARANTINED_LEGACY",
    "TENANT_BINDING_UNKNOWN",
    "RECONCILE_REQUIRED",
  ] as const,
});

export const REPLAY_PROTECTION_DESIGN = Object.freeze({
  weakened: false as const,
  duplicateDetection: "per_namespace_set_membership" as const,
  crossTenantReplay: "FORBIDDEN" as const,
  idempotentRerun: true as const,
});

export const VERSIONING_DESIGN = Object.freeze({
  schema: D4_SCHEMA_VERSION,
  migrationVersion: D4_MIGRATION_VERSION,
  markerFile: "_migration/ledger-version.json",
  fixtureOnlyUnderD4: true as const,
  liveMarkerWrite: "BLOCKED_BY_TI_D6" as const,
  versionMismatchDisposition: "fail_closed" as const,
});

export const DRY_RUN_DESIGN = Object.freeze({
  mutatesSource: false as const,
  mutatesLiveHermes: false as const,
  operatesOn: "FIXTURE_OR_TEMP_COPY" as const,
  idempotent: true as const,
  simulatedVsActual: "SIMULATED_ONLY_UNDER_D4" as const,
});

export const ROLLBACK_DESIGN = Object.freeze({
  backupRequirement: "REQUIRED" as const,
  restoreFromBackup: true as const,
  rollbackWidensAccess: false as const,
  accessEnvelopeAfterRollback: "SHARED_UNSCOPED_LEGACY_UNBOUND" as const,
  dualNamespacePreserved: true as const,
  liveRollbackExecution: "BLOCKED_BY_TI_D6" as const,
});

export const RECONCILE_STATES = Object.freeze({
  PARTIALLY_MIGRATED: "RECONCILE_REQUIRED" as const,
  VERSION_MISMATCH: "fail_closed" as const,
  CRASH_AFTER_CLAIM: "RECONCILE_REQUIRED" as const,
  CROSS_TENANT_REF: "RECONCILE_REQUIRED" as const,
  UNKNOWN_EXTERNAL_EFFECT: "RECONCILE_REQUIRED" as const,
  MIXED_TRUST: "RECONCILE_REQUIRED" as const,
});

export const BACKUP_REQUIREMENTS = Object.freeze({
  beforeAnyLiveMutation: "REQUIRED" as const,
  underD4: "N_A_DESIGN_AND_FIXTURE_ONLY" as const,
  checksumAlgorithm: "sha256" as const,
  retainSourceUntilVerified: true as const,
});

export const TI_D6_PREREQUISITES = Object.freeze({
  TI_D4_DESIGN_APPROVED: true,
  TI_D5_HISTORICAL_RECONCILIATION: "REQUIRED_BEFORE_BINDING_LEGACY_KEYS" as const,
  HUMAN_APPROVE_TI_D6: "REQUIRED" as const,
  BACKUP_COMPLETE: "REQUIRED" as const,
  DRY_RUN_PASS_ON_BACKUP_COPY: "REQUIRED" as const,
  VALIDATION_PASS: "REQUIRED" as const,
  NO_BLIND_REPLAY_AFTER_UNKNOWN_EFFECT: true as const,
  C2B_REQUIRES_SEPARATE_DECISION: true as const,
  executablePathAuthorizedUnderD4: false as const,
});

export const D4_BOUNDARY = Object.freeze({
  D4_CAN_REPRESENT_LEGACY_UNBOUND: "YES" as const,
  D4_REQUIRES_SILENT_HISTORICAL_BIND: "NO" as const,
  REAL_HERMES_MUTATION: "NO" as const,
  REAL_LEDGER_REWRITE: "NO" as const,
  REAL_HISTORICAL_BACKFILL: "NO" as const,
  SELECTED_LEDGER_PATTERN,
  TENANT_ISOLATION_VERIFIED_FROM_D4: "NO" as const,
  TI_D5_STATUS: "NOT_AUTHORIZED" as const,
  TI_D6_STATUS: "NOT_AUTHORIZED" as const,
  TI_C2B_STATUS: "DEFERRED_BLOCKED_BY_TI_D" as const,
  REPLAY_PROTECTION_WEAKENED: "NO" as const,
});

export function listD4Surfaces(): readonly D4SurfaceComponent[] {
  return D4_SURFACE_COMPONENTS;
}

export function isAllowedLedgerBindingStatus(
  status: string,
): status is LedgerBindingStatus {
  return (LEDGER_BINDING_STATUSES as readonly string[]).includes(status);
}

export function validateLedgerBindingPair(
  tenantId: string | null | undefined,
  status: string,
): { ok: boolean; reason?: string } {
  if (!isAllowedLedgerBindingStatus(status)) {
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

export function defaultTenantIdForLegacyLedger(): null {
  return null;
}

export function inferTenantFromDefaultNamespace(
  _defaultNs?: string,
): { allowed: false; disposition: "LEGACY_UNBOUND" } {
  return { allowed: false, disposition: "LEGACY_UNBOUND" };
}
