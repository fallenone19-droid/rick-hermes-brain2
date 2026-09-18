/**
 * TI-D3 public API facade — design / fixtures / dry-run ONLY.
 * Explicitly blocks live repartition / backfill / hermes mutation.
 */
import { d3LetterLockStamp } from "./letter-lock";
import {
  D3_BOUNDARY,
  TI_D6_PREREQUISITES,
  VERSIONING_DESIGN,
  JSON_PARTITION_STRATEGY,
  JSONL_PARTITION_STRATEGY,
  LEGACY_UNBOUND_POLICY,
  listD3Surfaces,
} from "./partition-design";
import { validateHermesRollbackPlan, designHermesRollbackPlan } from "./partition-ops";

const BLOCKED = "BLOCKED_BY_TI_D6";

function deny(api: string): never {
  throw new Error(
    `${api}: ${BLOCKED} — TI-D3 is hermes partition design/fixtures only`,
  );
}

export function getD3PartitionDesignStatusReadonly() {
  return Object.freeze({
    module: "rick-tenant-data-migration",
    phase: "TI-D3",
    locks: d3LetterLockStamp(),
    boundary: D3_BOUNDARY,
    versioning: VERSIONING_DESIGN,
    jsonStrategy: JSON_PARTITION_STRATEGY.strategy,
    jsonlStrategy: JSONL_PARTITION_STRATEGY.strategy,
    legacyPolicy: LEGACY_UNBOUND_POLICY,
    surfaces: listD3Surfaces().map((s) => s.component),
    rollback: validateHermesRollbackPlan(
      designHermesRollbackPlan("worker_store"),
    ),
    d6Prerequisites: TI_D6_PREREQUISITES,
    mutationAllowed: false as const,
    realHermesMutation: "NO" as const,
    realTenantRepartition: "NO" as const,
    tenantIsolationVerified: "NO" as const,
  });
}

// —— Forbidden production APIs (must throw; never execute) ——

export function executeHermesRepartition(_root?: string): never {
  return deny("executeHermesRepartition");
}

export function applyHermesPartition(_component?: string): never {
  return deny("applyHermesPartition");
}

export function migrateHermesStore(_path?: string): never {
  return deny("migrateHermesStore");
}

export function backfillHermesTenant(_tenantId?: string): never {
  return deny("backfillHermesTenant");
}

export function rewriteLiveHermesStore(_path?: string): never {
  return deny("rewriteLiveHermesStore");
}

export function bindLegacyToRick(_record?: unknown): never {
  return deny("bindLegacyToRick");
}

export function d3PublicApiCanExecuteRepartition(): false {
  return false;
}

export function d3PublicApiCanMigrateHermes(): false {
  return false;
}

export function d3PublicApiCanBackfill(): false {
  return false;
}

export function d3PublicApiCanRewriteLive(): false {
  return false;
}

export function d3AuthorizesD6(): false {
  return false;
}

export function d3ReopensC2B(): false {
  return false;
}
