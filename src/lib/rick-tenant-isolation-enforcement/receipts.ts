/**
 * C1 denial / allow receipts — no secrets, no customer payloads.
 * Receipts do not grant authority.
 */
import { createHash, randomUUID } from "node:crypto";
import type {
  C1Receipt,
  ContextMismatchCode,
  TrustedTenantSecurityContext,
} from "./types";

const SECRET_PATTERNS = [
  /sk-[a-zA-Z0-9]{10,}/,
  /api[_-]?key/i,
  /password/i,
  /secret/i,
  /bearer\s+[a-z0-9._-]+/i,
];

export function receiptContainsSecrets(receipt: C1Receipt): boolean {
  const blob = JSON.stringify(receipt);
  return SECRET_PATTERNS.some((re) => re.test(blob));
}

export function receiptGrantsAuthority(_receipt: C1Receipt): false {
  return false;
}

function receiptId(seed: string): string {
  return `c1r_${createHash("sha256").update(seed + randomUUID()).digest("hex").slice(0, 24)}`;
}

export function issueAllowReceipt(
  context: TrustedTenantSecurityContext,
): C1Receipt {
  return Object.freeze({
    receiptId: receiptId(context.contextId),
    contextId: context.contextId,
    tenantId: context.tenantId,
    principalId: context.principalId,
    decision: "ALLOW" as const,
    reasonCode: "OK" as const,
    provenance: context.provenance,
    timestamp: new Date().toISOString(),
    ...(context.resourceId ? { resourceId: context.resourceId } : {}),
    authoritySourceId: context.authorityContext.sourceId,
    tenancyMode: context.tenancyMode,
  });
}

export function issueDenialReceipt(input: {
  reasonCode: ContextMismatchCode;
  detail: string;
  contextId?: string;
  tenantId?: string;
  principalId?: string;
  provenance?: TrustedTenantSecurityContext["provenance"];
  resourceId?: string;
  authoritySourceId?: string;
  tenancyMode?: TrustedTenantSecurityContext["tenancyMode"];
}): C1Receipt {
  // Never embed raw secret-looking detail; sanitize
  const safeReason = input.reasonCode;
  let safeDetail = input.detail.slice(0, 200);
  for (const re of SECRET_PATTERNS) {
    safeDetail = safeDetail.replace(re, "[REDACTED]");
  }
  void safeDetail; // detail not stored on receipt to avoid leakage; reasonCode only
  return Object.freeze({
    receiptId: receiptId(input.reasonCode + (input.contextId ?? "")),
    ...(input.contextId ? { contextId: input.contextId } : {}),
    ...(input.tenantId ? { tenantId: input.tenantId } : {}),
    ...(input.principalId ? { principalId: input.principalId } : {}),
    decision: "DENY" as const,
    reasonCode: safeReason,
    ...(input.provenance ? { provenance: input.provenance } : {}),
    timestamp: new Date().toISOString(),
    ...(input.resourceId ? { resourceId: input.resourceId } : {}),
    ...(input.authoritySourceId
      ? { authoritySourceId: input.authoritySourceId }
      : {}),
    ...(input.tenancyMode ? { tenancyMode: input.tenancyMode } : {}),
  });
}

export function issueDenialFromContext(
  context: TrustedTenantSecurityContext | undefined,
  reasonCode: ContextMismatchCode,
  detail: string,
): C1Receipt {
  return issueDenialReceipt({
    reasonCode,
    detail,
    contextId: context?.contextId,
    tenantId: context?.tenantId,
    principalId: context?.principalId,
    provenance: context?.provenance,
    resourceId: context?.resourceId,
    authoritySourceId: context?.authorityContext.sourceId,
    tenancyMode: context?.tenancyMode,
  });
}
