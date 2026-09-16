/**
 * Domain helpers + BUSINESS_OPERATIONS_GATE applicability.
 * Canonical closed state from rick-business-operations-gate.
 */
import {
  BUSINESS_OPERATIONS_GATE_STATE,
  isBusinessOperationsGateClosed as bogCanonicalClosed,
} from "@/lib/rick-business-operations-gate/gate-state";
import type { ActionDomain } from "./types";

/** Real gate: CLOSED means business ops blocked. Never flipped by this module. */
export function isBusinessOperationsGateClosed(): boolean {
  return bogCanonicalClosed(BUSINESS_OPERATIONS_GATE_STATE);
}

export function isBusinessOperationalDomain(domain: ActionDomain): boolean {
  return (
    domain === "BUSINESS_OPERATIONS" ||
    domain === "SPEND" ||
    domain === "PUBLISH" ||
    domain === "DEPLOY" ||
    domain === "CUSTOMER_DATA"
  );
}

/**
 * Whether BOG CLOSED should block this request.
 * Ordinary internal development is NOT blocked solely by CLOSED.
 */
export function bogClosedBlocksDomain(domain: ActionDomain): boolean {
  return isBusinessOperationalDomain(domain);
}

export function hashScope(files: string[], targets: string[]): string {
  const payload = JSON.stringify({
    files: [...files].map((f) => f.replace(/\\/g, "/")).sort(),
    targets: [...targets].sort(),
  });
  let h = 0;
  for (let i = 0; i < payload.length; i++) {
    h = (h * 31 + payload.charCodeAt(i)) >>> 0;
  }
  return `scope_${h.toString(16)}`;
}
