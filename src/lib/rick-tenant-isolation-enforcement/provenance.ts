/**
 * Provenance helpers for trusted tenant security contexts.
 */
import { createHash, randomUUID } from "node:crypto";
import type { ContextProvenance, TenancyMode } from "./types";

export function freezeProvenance(p: ContextProvenance): ContextProvenance {
  return Object.freeze({ ...p });
}

export function buildProvenance(input: {
  source: ContextProvenance["source"];
  constructedBy: string;
  boundary: ContextProvenance["boundary"];
  notes?: string;
}): ContextProvenance {
  return freezeProvenance({
    source: input.source,
    constructedBy: input.constructedBy,
    boundary: input.boundary,
    ...(input.notes ? { notes: input.notes } : {}),
  });
}

export function computeContextId(parts: {
  tenancyMode: TenancyMode;
  tenantId: string;
  principalId: string;
  issuedAt: string;
  provenanceSource: string;
  nonce?: string;
}): string {
  const nonce = parts.nonce ?? randomUUID();
  const material = [
    parts.tenancyMode,
    parts.tenantId,
    parts.principalId,
    parts.issuedAt,
    parts.provenanceSource,
    nonce,
  ].join("|");
  const digest = createHash("sha256").update(material).digest("hex").slice(0, 32);
  return `tsc_${digest}`;
}

export function isValidProvenance(p: unknown): p is ContextProvenance {
  if (!p || typeof p !== "object") return false;
  const o = p as Record<string, unknown>;
  const sources = new Set([
    "TRUSTED_INTERNAL_SINGLE_OPERATOR",
    "TRUSTED_INTERNAL_TENANT",
    "TEST_FIXTURE",
  ]);
  const boundaries = new Set(["INTERNAL_TRUSTED", "TEST_ONLY"]);
  return (
    typeof o.source === "string" &&
    sources.has(o.source) &&
    typeof o.constructedBy === "string" &&
    o.constructedBy.trim().length > 0 &&
    typeof o.boundary === "string" &&
    boundaries.has(o.boundary)
  );
}
