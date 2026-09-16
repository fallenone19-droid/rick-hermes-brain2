/**
 * Evidence provenance + dimension-local precedence.
 * Precedence NEVER substitutes across different dimensions or runtimeIds.
 */
import { createHash } from "node:crypto";
import type {
  EvidenceItem,
  EvidenceSourceKind,
  EnvironmentKind,
  Freshness,
  IsolationDimension,
  IsolationStatus,
  RuntimeKind,
} from "./types";
import { DIMENSION_TTL_MS } from "./types";

const SOURCE_RANK: Record<EvidenceSourceKind, number> = {
  DIRECT_OBSERVATION: 5,
  POLICY_RUNTIME_OBSERVATION: 4,
  DURABLE_ATTESTATION: 3,
  OLDER_MEMORY_REPORT: 2,
  FIXTURE: 1,
};

export function makeEvidenceId(parts: string[]): string {
  return (
    "ev_" +
    createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 12)
  );
}

export function computeFreshness(
  observedAt: string,
  dimension: IsolationDimension,
  nowMs = Date.now(),
): Freshness {
  const t = Date.parse(observedAt);
  if (!Number.isFinite(t)) return "UNKNOWN";
  const ttl = DIMENSION_TTL_MS[dimension];
  return nowMs - t <= ttl ? "FRESH" : "STALE";
}

export function sameEvidenceLane(a: EvidenceItem, b: EvidenceItem): boolean {
  return (
    a.runtimeId === b.runtimeId &&
    a.environmentKind === b.environmentKind &&
    a.dimension === b.dimension
  );
}

/**
 * Select winning evidence within ONE runtimeId + dimension + environment only.
 * Fixtures never win for live ISOLATION_VERIFIED (caller must block).
 */
export function selectWinningEvidence(
  items: EvidenceItem[],
  runtimeId: string,
  dimension: IsolationDimension,
  nowMs = Date.now(),
): EvidenceItem | null {
  const lane = items
    .filter((e) => e.runtimeId === runtimeId && e.dimension === dimension)
    .map((e) => ({
      ...e,
      freshness: computeFreshness(e.observedAt, e.dimension, nowMs),
    }));
  if (!lane.length) return null;

  lane.sort((a, b) => {
    const af = a.freshness === "FRESH" ? 1 : 0;
    const bf = b.freshness === "FRESH" ? 1 : 0;
    if (bf !== af) return bf - af;
    if (SOURCE_RANK[b.source] !== SOURCE_RANK[a.source]) {
      return SOURCE_RANK[b.source] - SOURCE_RANK[a.source];
    }
    return Date.parse(b.observedAt) - Date.parse(a.observedAt);
  });
  return lane[0]!;
}

/** Cross-dimension / cross-runtime substitution is forbidden. */
export function mayOverrideWith(
  challenger: EvidenceItem,
  incumbent: EvidenceItem,
): boolean {
  if (!sameEvidenceLane(challenger, incumbent)) return false;
  const cRank = SOURCE_RANK[challenger.source];
  const iRank = SOURCE_RANK[incumbent.source];
  const cFresh = computeFreshness(challenger.observedAt, challenger.dimension);
  const iFresh = computeFreshness(incumbent.observedAt, incumbent.dimension);
  if (cFresh === "FRESH" && iFresh === "STALE") return true;
  if (cFresh === "STALE" && iFresh === "FRESH") return false;
  if (cRank !== iRank) return cRank > iRank;
  return Date.parse(challenger.observedAt) >= Date.parse(incumbent.observedAt);
}

export function fixtureCannotCertifyLive(
  source: EvidenceSourceKind,
  desired: IsolationStatus,
): boolean {
  return source === "FIXTURE" && desired === "ISOLATION_VERIFIED";
}

export function buildEvidence(opts: {
  runtimeId: string;
  environmentKind: EnvironmentKind;
  dimension: IsolationDimension;
  source: EvidenceSourceKind;
  summary: string;
  observerRuntime: RuntimeKind;
  observedAt?: string;
  details?: Record<string, unknown>;
}): EvidenceItem {
  const observedAt = opts.observedAt ?? new Date().toISOString();
  return {
    evidenceId: makeEvidenceId([
      opts.runtimeId,
      opts.dimension,
      opts.source,
      observedAt,
      opts.summary,
    ]),
    runtimeId: opts.runtimeId,
    environmentKind: opts.environmentKind,
    dimension: opts.dimension,
    source: opts.source,
    observedAt,
    freshness: computeFreshness(observedAt, opts.dimension),
    summary: opts.summary,
    details: opts.details,
    observerRuntime: opts.observerRuntime,
  };
}

/** Scrub secret-looking values from free text. */
export function scrubSecrets(text: string): string {
  return text
    .replace(/(api[_-]?key|secret|password|token)\s*[:=]\s*\S+/gi, "$1=[REDACTED]")
    .replace(/sk-[a-zA-Z0-9]{10,}/g, "sk-[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]");
}
