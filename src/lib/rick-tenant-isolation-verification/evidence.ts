/**
 * Evidence / provenance / freshness model.
 */
import { createHash, randomBytes } from "node:crypto";
import type {
  EvidenceItem,
  EvidenceSourceKind,
  Freshness,
  TenantIsolationDimension,
} from "./types";

export function makeEvidenceId(prefix = "tev"): string {
  return `${prefix}_${randomBytes(8).toString("hex")}`;
}

export function computeFreshness(
  observedAt: string,
  nowMs = Date.now(),
  maxAgeMs = 24 * 60 * 60 * 1000,
): Freshness {
  const t = Date.parse(observedAt);
  if (!Number.isFinite(t)) return "UNKNOWN";
  if (nowMs - t > maxAgeMs) return "STALE";
  return "FRESH";
}

export function buildEvidence(input: {
  dimension: TenantIsolationDimension;
  source: EvidenceSourceKind;
  summary: string;
  details?: Record<string, unknown>;
  observedAt?: string;
  humanAcceptanceId?: string;
  maxAgeMs?: number;
}): EvidenceItem {
  const observedAt = input.observedAt ?? new Date().toISOString();
  return {
    evidenceId: makeEvidenceId(),
    dimension: input.dimension,
    source: input.source,
    observedAt,
    freshness: computeFreshness(observedAt, Date.now(), input.maxAgeMs),
    summary: input.summary,
    details: input.details,
    humanAcceptanceId: input.humanAcceptanceId,
  };
}

export function evidenceFingerprint(item: EvidenceItem): string {
  return createHash("sha256")
    .update(
      [
        item.evidenceId,
        item.dimension,
        item.source,
        item.observedAt,
        item.summary,
      ].join("|"),
    )
    .digest("hex")
    .slice(0, 16);
}

/** Strip any accidental secret-like keys from details before report emit. */
export function sanitizeEvidenceDetails(
  details: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!details) return undefined;
  const blocked = /secret|token|password|api[_-]?key|authorization|bearer|credential/i;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(details)) {
    if (blocked.test(k)) {
      out[k] = "[REDACTED_METADATA_ONLY]";
      continue;
    }
    if (typeof v === "string" && /^(sk-|ghp_|xox[baprs]-|Bearer\s)/i.test(v)) {
      out[k] = "[REDACTED_METADATA_ONLY]";
      continue;
    }
    out[k] = v;
  }
  return out;
}
