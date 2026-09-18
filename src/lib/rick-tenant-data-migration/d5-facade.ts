/**
 * TI-D5 public API facade — design / fixtures / dry-run ONLY.
 * Explicitly blocks live reconcile / backfill / hermes mutation / D6 exec.
 */
import { d5LetterLockStamp } from "./letter-lock";
import {
  D5_BOUNDARY,
  TI_D6_PREREQUISITES,
  VERSIONING_DESIGN,
  LEGACY_UNBOUND_POLICY,
  AUDIT_RECEIPT_IMMUTABILITY,
  MIXED_TRUST_POLICY,
  CROSS_TENANT_REFERENCE_POLICY,
  LEDGER_RECONCILIATION_POLICY,
  REPLAY_PROTECTION_DESIGN,
  listD5Surfaces,
} from "./reconcile-design";

const BLOCKED = "BLOCKED_BY_TI_D6";

function deny(api: string): never {
  throw new Error(
    `${api}: ${BLOCKED} — TI-D5 is historical reconciliation design/fixtures only`,
  );
}

export function getD5ReconcileDesignStatusReadonly() {
  return Object.freeze({
    module: "rick-tenant-data-migration",
    phase: "TI-D5",
    locks: d5LetterLockStamp(),
    boundary: D5_BOUNDARY,
    versioning: VERSIONING_DESIGN,
    legacyPolicy: LEGACY_UNBOUND_POLICY,
    auditImmutability: AUDIT_RECEIPT_IMMUTABILITY,
    mixedTrust: MIXED_TRUST_POLICY,
    crossTenant: CROSS_TENANT_REFERENCE_POLICY,
    ledgerReconcile: LEDGER_RECONCILIATION_POLICY,
    replay: REPLAY_PROTECTION_DESIGN,
    surfaces: listD5Surfaces(),
    d6Prerequisites: TI_D6_PREREQUISITES,
    mutationAllowed: false as const,
    realAppDbMutation: "NO" as const,
    realHermesMutation: "NO" as const,
    realLedgerRewrite: "NO" as const,
    realHistoricalBackfill: "NO" as const,
    tenantIsolationVerified: "NO" as const,
  });
}

// —— Forbidden production APIs (must throw; never execute) ——

export function executeHistoricalReconcile(_root?: string): never {
  return deny("executeHistoricalReconcile");
}

export function applyReconcilePlan(_plan?: string): never {
  return deny("applyReconcilePlan");
}

export function migrateHistoricalBindings(_path?: string): never {
  return deny("migrateHistoricalBindings");
}

export function backfillHistoricalTenant(_tenantId?: string): never {
  return deny("backfillHistoricalTenant");
}

export function rewriteLiveHistory(_path?: string): never {
  return deny("rewriteLiveHistory");
}

export function bindLegacyHistoryToRick(_record?: unknown): never {
  return deny("bindLegacyHistoryToRick");
}

export function rewriteAuditProvenanceLive(_id?: string): never {
  return deny("rewriteAuditProvenanceLive");
}

export function rewriteReceiptProvenanceLive(_id?: string): never {
  return deny("rewriteReceiptProvenanceLive");
}

export function copyLegacyKeyIntoTenantSet(_key?: string): never {
  return deny("copyLegacyKeyIntoTenantSet");
}

export function d5PublicApiCanExecuteReconcile(): false {
  return false;
}

export function d5PublicApiCanMigrateHistory(): false {
  return false;
}

export function d5PublicApiCanBackfill(): false {
  return false;
}

export function d5PublicApiCanRewriteLive(): false {
  return false;
}

export function d5AuthorizesD6(): false {
  return false;
}

export function d5ReopensC2B(): false {
  return false;
}
