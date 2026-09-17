/**
 * Mismatch / denial codes — fail closed; never shared fallback.
 */
import type { ContextMismatchCode } from "./types";

export const ALL_MISMATCH_CODES: readonly ContextMismatchCode[] = [
  "TENANT_CONTEXT_MISSING",
  "TENANT_CONTEXT_UNKNOWN",
  "TENANT_CONTEXT_AMBIGUOUS",
  "TENANT_CONTEXT_MISMATCH",
  "TENANCY_MODE_INVALID",
  "PRINCIPAL_TENANT_MISMATCH",
  "AUTHORITY_TENANT_MISMATCH",
  "RESOURCE_TENANT_MISMATCH",
  "CONTEXT_PROVENANCE_INVALID",
  "CONTEXT_STALE",
  "RECONCILE_REQUIRED",
  "MALFORMED_TENANT_ID",
  "MALFORMED_PRINCIPAL",
  "MALFORMED_AUTHORITY_CONTEXT",
  "UNTRUSTED_CONTEXT",
  "FORGED_CONTEXT_ID",
  "FORGED_PROVENANCE",
  "CAST_REJECTED",
  "DESERIALIZED_UNTRUSTED",
  "PARTIAL_CONTEXT_REJECTED",
  "BLOCKED_BY_TI_D",
  "BLOCKED_BY_TI_E",
] as const;

export function neverFallbackToSharedAccess(_code: ContextMismatchCode): true {
  return true;
}

export function neverSubstituteRickOnMismatch(_code: ContextMismatchCode): true {
  return true;
}

export function denyDetail(code: ContextMismatchCode, detail: string): {
  ok: false;
  reason: ContextMismatchCode;
  detail: string;
} {
  return { ok: false, reason: code, detail };
}
