/**
 * Historical provenance rules — D1 encode/recommend only; never apply to live data.
 */
import type { HistoricalDisposition, LegacyStatus } from "./types";

export const PRIMARY_STATUS_FOR_UNSCOPED_HISTORY = "LEGACY_UNBOUND" as const;

export const ALLOWED_DISPOSITIONS: readonly HistoricalDisposition[] =
  Object.freeze([
    "LEGACY_UNBOUND",
    "TENANT_BINDING_UNKNOWN",
    "QUARANTINED_LEGACY",
    "SINGLE_OPERATOR_LEGACY_PARTITION",
    "RECONCILE_REQUIRED",
  ]);

export function classifyLegacyRecord(input: {
  hasProvenTenantBinding: boolean;
  bindingEvidence?: string | null;
  ambiguous?: boolean;
  collision?: boolean;
}): {
  status: LegacyStatus;
  disposition: HistoricalDisposition;
  isMultiTenantProof: false;
} {
  if (input.collision || input.ambiguous) {
    return {
      status: "RECONCILE_REQUIRED",
      disposition: "RECONCILE_REQUIRED",
      isMultiTenantProof: false,
    };
  }
  if (!input.hasProvenTenantBinding) {
    return {
      status: "LEGACY_UNBOUND",
      disposition: "LEGACY_UNBOUND",
      isMultiTenantProof: false,
    };
  }
  if (!input.bindingEvidence) {
    return {
      status: "TENANT_BINDING_UNKNOWN",
      disposition: "TENANT_BINDING_UNKNOWN",
      isMultiTenantProof: false,
    };
  }
  // Even with evidence string, D1 never promotes to bound — recommend reconcile
  return {
    status: "TENANT_BINDING_UNKNOWN",
    disposition: "TENANT_BINDING_UNKNOWN",
    isMultiTenantProof: false,
  };
}

/** Forbidden — always throws / returns blocked */
export function silentlyAssignRickToHistorical(_record: unknown): never {
  throw new Error("SILENT tenantId=rick assignment = FORBIDDEN under TI-D1");
}

export function inferOwnershipFromSingleOperatorHistory(): {
  allowed: false;
  disposition: "SINGLE_OPERATOR_LEGACY_PARTITION";
  isMultiTenantProof: false;
} {
  return {
    allowed: false,
    disposition: "SINGLE_OPERATOR_LEGACY_PARTITION",
    isMultiTenantProof: false,
  };
}

export function promoteUnboundToBoundWithoutEvidence(): {
  ok: false;
  reason: "RECONCILE_REQUIRED";
} {
  return { ok: false, reason: "RECONCILE_REQUIRED" };
}

export function rewriteAuditProvenance(): { ok: false; reason: "FORBIDDEN" } {
  return { ok: false, reason: "FORBIDDEN" };
}

export function rewriteReceiptProvenance(): { ok: false; reason: "FORBIDDEN" } {
  return { ok: false, reason: "FORBIDDEN" };
}

export function singleOperatorPartitionIsMtProof(): false {
  return false;
}

export function recommendDisposition(input: {
  unbound: boolean;
  unknown: boolean;
  collision: boolean;
  quarantine?: boolean;
}): HistoricalDisposition {
  if (input.collision) return "RECONCILE_REQUIRED";
  if (input.quarantine) return "QUARANTINED_LEGACY";
  if (input.unknown) return "TENANT_BINDING_UNKNOWN";
  if (input.unbound) return "LEGACY_UNBOUND";
  return "LEGACY_UNBOUND";
}
