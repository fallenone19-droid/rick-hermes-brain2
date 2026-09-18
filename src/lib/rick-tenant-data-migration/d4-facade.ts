/**
 * TI-D4 public API facade — design / fixtures / dry-run ONLY.
 * Explicitly blocks live ledger rewrite / backfill / hermes mutation / D6 exec.
 */
import { d4LetterLockStamp } from "./letter-lock";
import {
  D4_BOUNDARY,
  TI_D6_PREREQUISITES,
  VERSIONING_DESIGN,
  KEY_NAMESPACE_DESIGN,
  CLAIM_OWNERSHIP_DESIGN,
  PROCESSED_KEYS_DESIGN,
  RECOVERY_NAMESPACE_DESIGN,
  LEGACY_UNBOUND_POLICY,
  REPLAY_PROTECTION_DESIGN,
  listD4Surfaces,
} from "./ledger-design";
import {
  validateLedgerRollbackPlan,
  designLedgerRollbackPlan,
} from "./ledger-ops";

const BLOCKED = "BLOCKED_BY_TI_D6";

function deny(api: string): never {
  throw new Error(
    `${api}: ${BLOCKED} — TI-D4 is ledger/idempotency design/fixtures only`,
  );
}

export function getD4LedgerDesignStatusReadonly() {
  return Object.freeze({
    module: "rick-tenant-data-migration",
    phase: "TI-D4",
    locks: d4LetterLockStamp(),
    boundary: D4_BOUNDARY,
    versioning: VERSIONING_DESIGN,
    keyNamespace: KEY_NAMESPACE_DESIGN.pattern,
    claimOwnership: CLAIM_OWNERSHIP_DESIGN.crashAfterClaimDisposition,
    processedKeys: PROCESSED_KEYS_DESIGN.strategy,
    recovery: RECOVERY_NAMESPACE_DESIGN.strategy,
    legacyPolicy: LEGACY_UNBOUND_POLICY,
    replay: REPLAY_PROTECTION_DESIGN,
    surfaces: listD4Surfaces(),
    rollback: validateLedgerRollbackPlan(
      designLedgerRollbackPlan("ago_durable_ledger"),
    ),
    d6Prerequisites: TI_D6_PREREQUISITES,
    mutationAllowed: false as const,
    realHermesMutation: "NO" as const,
    realLedgerRewrite: "NO" as const,
    realHistoricalBackfill: "NO" as const,
    tenantIsolationVerified: "NO" as const,
  });
}

// —— Forbidden production APIs (must throw; never execute) ——

export function executeLedgerMigration(_root?: string): never {
  return deny("executeLedgerMigration");
}

export function applyLedgerPartition(_component?: string): never {
  return deny("applyLedgerPartition");
}

export function migrateLedgerStore(_path?: string): never {
  return deny("migrateLedgerStore");
}

export function backfillLedgerTenant(_tenantId?: string): never {
  return deny("backfillLedgerTenant");
}

export function rewriteLiveLedger(_path?: string): never {
  return deny("rewriteLiveLedger");
}

export function bindLegacyLedgerToRick(_record?: unknown): never {
  return deny("bindLegacyLedgerToRick");
}

export function repartitionProcessedKeys(_path?: string): never {
  return deny("repartitionProcessedKeys");
}

export function rewriteRecoveryHistory(_path?: string): never {
  return deny("rewriteRecoveryHistory");
}

export function d4PublicApiCanExecuteMigration(): false {
  return false;
}

export function d4PublicApiCanMigrateLedger(): false {
  return false;
}

export function d4PublicApiCanBackfill(): false {
  return false;
}

export function d4PublicApiCanRewriteLive(): false {
  return false;
}

export function d4AuthorizesD5(): false {
  return false;
}

export function d4AuthorizesD6(): false {
  return false;
}

export function d4ReopensC2B(): false {
  return false;
}
