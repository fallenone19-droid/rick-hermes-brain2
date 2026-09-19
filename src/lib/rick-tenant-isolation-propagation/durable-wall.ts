/**
 * Durable wall — C2A refuses; C2B authorizes NEW-write persistence only.
 */
import type { C2AResult } from "./types";
import { C2B_AUTHORIZATION } from "./c2b-durable";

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
 * C2A path — any attempt to write tenant identity into durable shared store.
 * Still blocked under C2A-only callers.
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

/**
 * C2B path — authorize NEW durable write after APPROVE_TI_C2B_IMPLEMENTATION.
 * Does not authorize historical rewrite / D6 replay / C3.
 */
export function authorizeDurableTenantPersist(opts: {
  surface: DurableSurface;
  historicalRewrite?: boolean;
}):
  | { ok: true; authorization: typeof C2B_AUTHORIZATION }
  | { ok: false; code: string; detail: string } {
  if (opts.historicalRewrite) {
    return {
      ok: false,
      code: "HISTORICAL_REWRITE_FORBIDDEN",
      detail: "C2B does not authorize historical rebind or D6 replay",
    };
  }
  if (C2B_AUTHORIZATION !== "APPROVED_TI_C2B_IMPLEMENTATION") {
    return {
      ok: false,
      code: "BLOCKED_BY_C2B",
      detail: "C2B not authorized",
    };
  }
  return { ok: true, authorization: C2B_AUTHORIZATION };
}

export function durableMutationExecutedUnderC2A(): false {
  return false;
}
