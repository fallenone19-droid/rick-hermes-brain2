/**
 * Legacy / unbound durable record semantics.
 * legacy unbound durable record != proven tenant-bound record
 * Never silently assign tenantId = "rick" to historical rows.
 */
import type { C2AResult, LegacyDurableRecordStatus } from "./types";
import { refuseDurableTenantPersist } from "./durable-wall";

export const PRIMARY_STATUS_FOR_UNSCOPED_HISTORY = "LEGACY_UNBOUND" as const;

export function classifyLegacyDurableRecord(record: {
  tenantId?: unknown;
  contextId?: unknown;
  hasTenantColumn?: boolean;
  bindingProvable?: boolean;
  crossTenantAmbiguous?: boolean;
  requiresMigrationToBind?: boolean;
}): {
  status: LegacyDurableRecordStatus;
  trusted: false;
} {
  if (record.crossTenantAmbiguous) {
    return { status: "RECONCILE_REQUIRED", trusted: false };
  }
  if (record.requiresMigrationToBind) {
    return { status: "BLOCKED_BY_TI_D", trusted: false };
  }
  const hasField =
    record.tenantId != null && String(record.tenantId).length > 0;
  if (!record.hasTenantColumn || !hasField) {
    return { status: PRIMARY_STATUS_FOR_UNSCOPED_HISTORY, trusted: false };
  }
  if (record.bindingProvable === false || record.bindingProvable == null) {
    return { status: "TENANT_BINDING_UNKNOWN", trusted: false };
  }
  // Even if a field exists, C2A never elevates durable rows to sealed trust.
  return { status: "TENANT_BINDING_UNKNOWN", trusted: false };
}

/** Forbidden: silent historical rick assignment. */
export function silentlyAssignRickToHistorical(record: {
  tenantId?: unknown;
}): C2AResult<never> {
  void record;
  return {
    ok: false,
    code: "BLOCKED_BY_TI_D",
    detail: 'silent tenantId="rick" assignment to historical records is FORBIDDEN',
  };
}

export function elevateLegacyUnboundToTrusted(): C2AResult<never> {
  return {
    ok: false,
    code: "BLOCKED_BY_TI_D",
    detail: "LEGACY_UNBOUND cannot become tenant-trusted without TI-D",
  };
}

export function mixedTrustDurableStoreAllowed(): false {
  return false;
}

export function attemptMixedTrustDurableWrite(surface: string): C2AResult<never> {
  return refuseDurableTenantPersist({
    surface,
    requiresMigrationOrBackfill: true,
  });
}
