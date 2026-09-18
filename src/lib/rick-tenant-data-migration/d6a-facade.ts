/**
 * TI-D6A public API facade — backup / checksum / restore-to-copy / markers ONLY.
 * Explicitly blocks D6B–E executors and all mutation classes beyond backup/markers.
 */
import { d6aLetterLockStamp } from "./letter-lock";
import {
  D6A_BOUNDARY,
  D6A_MIGRATION_VERSION,
  D6A_SCHEMA_VERSION,
  PARTIAL_STATE_BEHAVIOR,
  RECONCILE_BEHAVIOR,
  RESTORE_POLICY,
  DATA_PROTECTION_POLICY,
  listD6ASurfaces,
} from "./backup-design";

const BLOCKED_B = "BLOCKED_BY_TI_D6B";
const BLOCKED_C = "BLOCKED_BY_TI_D6C";
const BLOCKED_D = "BLOCKED_BY_TI_D6D";
const BLOCKED_E = "BLOCKED_BY_TI_D6E";
const BLOCKED_D6 = "BLOCKED_BY_TI_D6";

function deny(api: string, code: string): never {
  throw new Error(
    `${api}: ${code} — TI-D6A is backup/markers only (APPROVED_BACKUP_MARKERS_ONLY)`,
  );
}

export function getD6ABackupMarkersStatusReadonly() {
  return Object.freeze({
    module: "rick-tenant-data-migration",
    phase: "TI-D6A",
    locks: d6aLetterLockStamp(),
    boundary: D6A_BOUNDARY,
    migrationVersion: D6A_MIGRATION_VERSION,
    schemaVersion: D6A_SCHEMA_VERSION,
    surfaces: listD6ASurfaces(),
    partialBehavior: PARTIAL_STATE_BEHAVIOR,
    reconcileBehavior: RECONCILE_BEHAVIOR,
    restorePolicy: RESTORE_POLICY,
    dataProtection: DATA_PROTECTION_POLICY,
    mutationAllowed: "BACKUP_AND_MARKERS_ONLY" as const,
    realAppDbSchemaMutation: "NO" as const,
    realHermesRepartition: "NO" as const,
    realLedgerMigration: "NO" as const,
    realRecoveryMigration: "NO" as const,
    realHistoricalBackfill: "NO" as const,
    tenantIsolationVerified: "NO" as const,
  });
}

// —— Forbidden D6B–E / broader mutation APIs (must throw; never execute) ——

export function executeD6BSchemaMigration(_root?: string): never {
  return deny("executeD6BSchemaMigration", BLOCKED_B);
}

export function applyControlCenterSchemaMigration(_db?: string): never {
  return deny("applyControlCenterSchemaMigration", BLOCKED_B);
}

export function executeD6CHermesRepartition(_root?: string): never {
  return deny("executeD6CHermesRepartition", BLOCKED_C);
}

export function applyHermesLiveRepartition(_path?: string): never {
  return deny("applyHermesLiveRepartition", BLOCKED_C);
}

export function executeD6DLedgerMigration(_root?: string): never {
  return deny("executeD6DLedgerMigration", BLOCKED_D);
}

export function migrateProcessedKeysLive(_path?: string): never {
  return deny("migrateProcessedKeysLive", BLOCKED_D);
}

export function migrateRecoveryStateLive(_path?: string): never {
  return deny("migrateRecoveryStateLive", BLOCKED_D);
}

export function executeD6EHistoricalReconcile(_root?: string): never {
  return deny("executeD6EHistoricalReconcile", BLOCKED_E);
}

export function applyHistoricalBindingsLive(_path?: string): never {
  return deny("applyHistoricalBindingsLive", BLOCKED_E);
}

export function bindLegacyHistoryToRickLive(_record?: unknown): never {
  return deny("bindLegacyHistoryToRickLive", BLOCKED_E);
}

export function rewriteAuditProvenanceInD6A(_id?: string): never {
  return deny("rewriteAuditProvenanceInD6A", BLOCKED_D6);
}

export function rewriteReceiptProvenanceInD6A(_id?: string): never {
  return deny("rewriteReceiptProvenanceInD6A", BLOCKED_D6);
}

export function inferTenantRickInD6A(_record?: unknown): never {
  return deny("inferTenantRickInD6A", BLOCKED_D6);
}

export function d6aPublicApiCanCallD6B(): false {
  return false;
}

export function d6aPublicApiCanCallD6C(): false {
  return false;
}

export function d6aPublicApiCanCallD6D(): false {
  return false;
}

export function d6aPublicApiCanCallD6E(): false {
  return false;
}

export function d6aAuthorizesD6B(): false {
  return false;
}

export function d6aAuthorizesD6C(): false {
  return false;
}

export function d6aAuthorizesD6D(): false {
  return false;
}

export function d6aAuthorizesD6E(): false {
  return false;
}

export function d6aReopensC2B(): false {
  return false;
}

export function d6aSetsTenantIsolationVerified(): false {
  return false;
}

export function d6aOpensBusinessOperationsGate(): false {
  return false;
}
