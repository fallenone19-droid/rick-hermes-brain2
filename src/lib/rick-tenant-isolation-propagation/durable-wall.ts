/**
 * Durable wall — C2A must not persist tenant identity into shared stores.
 */
import type { C2AResult } from "./types";

const DURABLE_SURFACES = [
  "control-center/app.db",
  "sessions",
  "tasks",
  "task_commands",
  "audit_events",
  ".hermes/memory/workers/store.json",
  "worker_event_logs",
  "durable_retry_ledgers",
  "durable_idempotency_ledgers",
  "recovery_durable_state",
  "historical_shared_records",
] as const;

export type DurableSurface = (typeof DURABLE_SURFACES)[number] | string;

export function listDurableSurfacesBlockedUnderC2A(): readonly string[] {
  return DURABLE_SURFACES;
}

/**
 * Any attempt to write tenant/context identity into a durable shared store.
 */
export function refuseDurableTenantPersist(opts: {
  surface: DurableSurface;
  requiresMigrationOrBackfill?: boolean;
}): C2AResult<never> {
  if (opts.requiresMigrationOrBackfill) {
    return {
      ok: false,
      code: "BLOCKED_BY_TI_D",
      detail: `honest durable tenant bind on ${opts.surface} requires TI-D`,
    };
  }
  return {
    ok: false,
    code: "BLOCKED_BY_C2B",
    detail: `durable tenant persistence on ${opts.surface} is C2B — not authorized under C2A`,
  };
}

export function durableMutationExecutedUnderC2A(): false {
  return false;
}
