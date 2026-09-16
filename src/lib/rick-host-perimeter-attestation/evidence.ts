/**
 * Evidence provenance + scope-local precedence.
 * Precedence NEVER substitutes across different scopes or hostIds.
 */
import { createHash } from "node:crypto";
import type {
  EvidenceItem,
  EvidenceScope,
  EvidenceSourceKind,
  Freshness,
  HostKind,
  PerimeterStatus,
} from "./types";
import { SCOPE_TTL_MS } from "./types";

const SOURCE_RANK: Record<EvidenceSourceKind, number> = {
  DIRECT_OBSERVATION: 5,
  OS_PROVIDER_ATTESTATION: 4,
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
  scope: EvidenceScope,
  nowMs = Date.now(),
): Freshness {
  const t = Date.parse(observedAt);
  if (!Number.isFinite(t)) return "UNKNOWN";
  const ttl = SCOPE_TTL_MS[scope];
  return nowMs - t <= ttl ? "FRESH" : "STALE";
}

export function sameEvidenceLane(a: EvidenceItem, b: EvidenceItem): boolean {
  return (
    a.hostId === b.hostId &&
    a.hostKind === b.hostKind &&
    a.scope === b.scope
  );
}

/**
 * Select winning evidence within ONE hostId + scope only.
 * Fixtures never win for live certification (caller must block ENFORCED_VERIFIED).
 */
export function selectWinningEvidence(
  items: EvidenceItem[],
  hostId: string,
  scope: EvidenceScope,
  nowMs = Date.now(),
): EvidenceItem | null {
  const lane = items
    .filter((e) => e.hostId === hostId && e.scope === scope)
    .map((e) => ({
      ...e,
      freshness: computeFreshness(e.observedAt, e.scope, nowMs),
    }));
  if (!lane.length) return null;

  lane.sort((a, b) => {
    // Fresh before stale
    const af = a.freshness === "FRESH" ? 1 : 0;
    const bf = b.freshness === "FRESH" ? 1 : 0;
    if (bf !== af) return bf - af;
    // Higher source rank
    if (SOURCE_RANK[b.source] !== SOURCE_RANK[a.source]) {
      return SOURCE_RANK[b.source] - SOURCE_RANK[a.source];
    }
    // Newer observedAt
    return Date.parse(b.observedAt) - Date.parse(a.observedAt);
  });
  return lane[0]!;
}

/** Cross-scope substitution is forbidden. */
export function mayOverrideWith(
  challenger: EvidenceItem,
  incumbent: EvidenceItem,
): boolean {
  if (!sameEvidenceLane(challenger, incumbent)) return false;
  const cRank = SOURCE_RANK[challenger.source];
  const iRank = SOURCE_RANK[incumbent.source];
  const cFresh = computeFreshness(challenger.observedAt, challenger.scope);
  const iFresh = computeFreshness(incumbent.observedAt, incumbent.scope);
  if (cFresh === "FRESH" && iFresh === "STALE") return true;
  if (cFresh === "STALE" && iFresh === "FRESH") return false;
  if (cRank !== iRank) return cRank > iRank;
  return Date.parse(challenger.observedAt) >= Date.parse(incumbent.observedAt);
}

export function fixtureCannotCertifyLive(
  source: EvidenceSourceKind,
  desired: PerimeterStatus,
): boolean {
  return source === "FIXTURE" && desired === "ENFORCED_VERIFIED";
}

export function buildEvidence(opts: {
  hostId: string;
  hostKind: HostKind;
  scope: EvidenceScope;
  source: EvidenceSourceKind;
  summary: string;
  observedAt?: string;
  details?: Record<string, unknown>;
}): EvidenceItem {
  const observedAt = opts.observedAt ?? new Date().toISOString();
  return {
    evidenceId: makeEvidenceId([
      opts.hostId,
      opts.scope,
      opts.source,
      observedAt,
      opts.summary,
    ]),
    hostId: opts.hostId,
    hostKind: opts.hostKind,
    scope: opts.scope,
    source: opts.source,
    observedAt,
    freshness: computeFreshness(observedAt, opts.scope),
    summary: opts.summary,
    details: opts.details,
  };
}
