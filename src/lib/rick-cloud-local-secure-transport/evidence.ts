/**
 * Evidence provenance + dimension-local precedence.
 * Fixture evidence never certifies live SECURE_TRANSPORT_VERIFIED.
 */
import { createHash } from "node:crypto";
import type {
  EndpointKind,
  EvidenceItem,
  EvidenceSourceKind,
  FixtureLabel,
  Freshness,
  TransportDimension,
  TransportStatus,
} from "./types";
import { DIMENSION_TTL_MS } from "./types";

const SOURCE_RANK: Record<EvidenceSourceKind, number> = {
  DIRECT: 5,
  POLICY: 4,
  DURABLE: 3,
  AUDIT_HELPER: 3,
  OLDER_MEMORY: 2,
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
  dimension: TransportDimension,
  nowMs = Date.now(),
): Freshness {
  const t = Date.parse(observedAt);
  if (!Number.isFinite(t)) return "UNKNOWN";
  return nowMs - t <= DIMENSION_TTL_MS[dimension] ? "FRESH" : "STALE";
}

export function sameEvidenceLane(a: EvidenceItem, b: EvidenceItem): boolean {
  return (
    a.endpointId === b.endpointId &&
    a.endpointKind === b.endpointKind &&
    a.dimension === b.dimension
  );
}

export function selectWinningEvidence(
  items: EvidenceItem[],
  endpointId: string,
  dimension: TransportDimension,
  nowMs = Date.now(),
): EvidenceItem | null {
  const lane = items
    .filter((e) => e.endpointId === endpointId && e.dimension === dimension)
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

/** Hard wall: fixture source cannot produce live SECURE_TRANSPORT_VERIFIED. */
export function fixtureCannotCertifyLiveSecure(
  source: EvidenceSourceKind,
  desired: TransportStatus,
): boolean {
  return source === "FIXTURE" && desired === "SECURE_TRANSPORT_VERIFIED";
}

export function buildEvidence(opts: {
  endpointId: string;
  endpointKind: EndpointKind;
  dimension: TransportDimension;
  source: EvidenceSourceKind;
  summary: string;
  observerEndpoint: EndpointKind;
  observedAt?: string;
  details?: Record<string, unknown>;
  fixtureLabels?: FixtureLabel[];
}): EvidenceItem {
  const observedAt = opts.observedAt ?? new Date().toISOString();
  const fixtureLabels =
    opts.fixtureLabels ??
    (opts.source === "FIXTURE"
      ? (["FIXTURE", "FIXTURE_ONLY", "NOT_LIVE"] as FixtureLabel[])
      : undefined);
  return {
    evidenceId: makeEvidenceId([
      opts.endpointId,
      opts.dimension,
      opts.source,
      observedAt,
      opts.summary,
    ]),
    endpointId: opts.endpointId,
    endpointKind: opts.endpointKind,
    dimension: opts.dimension,
    source: opts.source,
    observedAt,
    freshness: computeFreshness(observedAt, opts.dimension),
    summary: opts.summary,
    details: opts.details,
    observerEndpoint: opts.observerEndpoint,
    fixtureLabels,
  };
}

export function scrubSecrets(text: string): string {
  return text
    .replace(/(api[_-]?key|secret|password|token)\s*[:=]\s*\S+/gi, "$1=[REDACTED]")
    .replace(/sk-[a-zA-Z0-9]{10,}/g, "sk-[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]");
}
