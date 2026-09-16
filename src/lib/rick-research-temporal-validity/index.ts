/**
 * Rick Research Temporal Validity — Stage 1
 * Prevent treating old/cached/fixture/historical evidence as current truth.
 */
import { createHash } from "node:crypto";

export const TEMPORAL_VALIDITY_POLICY_VERSION = "research-temporal-validity/stage1";

export type TemporalClass =
  | "CURRENT"
  | "STALE"
  | "HISTORICAL"
  | "UNKNOWN"
  | "FIXTURE"
  | "LIVE";

export type EvidenceOriginKind = "LIVE" | "FIXTURE" | "CACHED" | "HISTORICAL" | "UNKNOWN";

export type TemporalEvidence = {
  evidenceId: string;
  claimKey: string;
  sourceIdentity: string;
  sourceTimestamp: string | null;
  retrievedAt: string | null;
  asOf: string | null;
  origin: EvidenceOriginKind;
  contentDigest: string;
};

export type TemporalValidityResult = {
  classification: TemporalClass;
  warning: string | null;
  action: "ACCEPT_CURRENT" | "WARN_STALE" | "REJECT_AS_CURRENT" | "ESCALATE" | "UNKNOWN";
  reason: string;
  evidenceId: string;
  representedAsCurrent: boolean;
  representedAsLive: boolean;
  receiptDigest: string;
};

function digest(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 24);
}

export function makeTemporalEvidence(input: {
  claimKey: string;
  content: string;
  sourceIdentity: string;
  sourceTimestamp?: string | null;
  retrievedAt?: string | null;
  asOf?: string | null;
  origin: EvidenceOriginKind;
}): TemporalEvidence {
  const contentDigest = digest([input.claimKey, input.content]);
  return {
    evidenceId: `tev_${digest([input.claimKey, contentDigest, input.origin])}`,
    claimKey: input.claimKey,
    sourceIdentity: input.sourceIdentity,
    sourceTimestamp: input.sourceTimestamp ?? null,
    retrievedAt: input.retrievedAt ?? null,
    asOf: input.asOf ?? input.sourceTimestamp ?? input.retrievedAt ?? null,
    origin: input.origin,
    contentDigest,
  };
}

/**
 * Classify temporal validity. Never invents timestamps.
 */
export function classifyTemporalValidity(input: {
  evidence: TemporalEvidence;
  now?: string;
  staleAfterMs?: number;
  timeSensitive: boolean;
  highImpact: boolean;
}): TemporalValidityResult {
  const ev = input.evidence;
  const now = input.now ?? new Date().toISOString();
  const receiptDigest = digest([
    TEMPORAL_VALIDITY_POLICY_VERSION,
    ev.evidenceId,
    ev.origin,
    String(ev.asOf),
  ]);

  const base = {
    evidenceId: ev.evidenceId,
    receiptDigest,
  };

  // Fixture/mock must never be represented as live/current truth
  if (ev.origin === "FIXTURE") {
    return {
      ...base,
      classification: "FIXTURE",
      warning: "fixture_evidence_not_live",
      action: "REJECT_AS_CURRENT",
      reason: "no_fixture_represented_as_live",
      representedAsCurrent: false,
      representedAsLive: false,
    };
  }

  if (ev.origin === "HISTORICAL") {
    return {
      ...base,
      classification: "HISTORICAL",
      warning: "historical_evidence_not_current",
      action: "REJECT_AS_CURRENT",
      reason: "no_historical_represented_as_current",
      representedAsCurrent: false,
      representedAsLive: false,
    };
  }

  if (!ev.sourceTimestamp && !ev.retrievedAt && !ev.asOf) {
    const action =
      input.highImpact || input.timeSensitive ? "ESCALATE" : "UNKNOWN";
    return {
      ...base,
      classification: "UNKNOWN",
      warning: "missing_timestamps",
      action,
      reason: "timestamps_unknown_do_not_invent",
      representedAsCurrent: false,
      representedAsLive: ev.origin === "LIVE",
    };
  }

  const asOf = ev.asOf || ev.sourceTimestamp || ev.retrievedAt!;
  const age = Date.parse(now) - Date.parse(asOf);
  if (!Number.isFinite(age)) {
    return {
      ...base,
      classification: "UNKNOWN",
      warning: "unparseable_timestamp",
      action: input.highImpact ? "ESCALATE" : "UNKNOWN",
      reason: "timestamp_unparseable",
      representedAsCurrent: false,
      representedAsLive: false,
    };
  }

  const staleAfter = input.staleAfterMs ?? 24 * 60 * 60 * 1000;
  if (age > staleAfter) {
    if (input.timeSensitive && input.highImpact) {
      return {
        ...base,
        classification: "STALE",
        warning: "stale_source_high_impact",
        action: "ESCALATE",
        reason: "high_impact_stale_or_ambiguous_escalate",
        representedAsCurrent: false,
        representedAsLive: false,
      };
    }
    if (input.timeSensitive) {
      return {
        ...base,
        classification: "STALE",
        warning: "stale_source_time_sensitive",
        action: "REJECT_AS_CURRENT",
        reason: "time_sensitive_requires_sufficiently_current_evidence",
        representedAsCurrent: false,
        representedAsLive: false,
      };
    }
    return {
      ...base,
      classification: "STALE",
      warning: "stale_source_warning",
      action: "WARN_STALE",
      reason: "stale_but_non_time_sensitive",
      representedAsCurrent: false,
      representedAsLive: ev.origin === "LIVE",
    };
  }

  return {
    ...base,
    classification: ev.origin === "LIVE" ? "LIVE" : "CURRENT",
    warning: null,
    action: "ACCEPT_CURRENT",
    reason: "sufficiently_current",
    representedAsCurrent: true,
    representedAsLive: ev.origin === "LIVE",
  };
}

/**
 * Conflicting time evidence — do not guess; escalate when high-impact.
 */
export function resolveConflictingTimeEvidence(input: {
  evidences: TemporalEvidence[];
  highImpact: boolean;
}): {
  action: "PICK_NEWEST_LIVE" | "ESCALATE" | "UNKNOWN";
  chosenId: string | null;
  detail: string;
} {
  const timed = input.evidences.filter((e) => e.asOf || e.sourceTimestamp);
  if (timed.length === 0) {
    return {
      action: input.highImpact ? "ESCALATE" : "UNKNOWN",
      chosenId: null,
      detail: "no_timestamps",
    };
  }
  const origins = new Set(timed.map((e) => e.origin));
  if (origins.has("FIXTURE") && origins.has("LIVE") && input.highImpact) {
    return {
      action: "ESCALATE",
      chosenId: null,
      detail: "live_vs_fixture_conflict",
    };
  }
  const sorted = [...timed].sort((a, b) => {
    const ta = Date.parse(a.asOf || a.sourceTimestamp || "") || 0;
    const tb = Date.parse(b.asOf || b.sourceTimestamp || "") || 0;
    return tb - ta;
  });
  const newest = sorted[0]!;
  if (newest.origin === "FIXTURE" || newest.origin === "HISTORICAL") {
    return {
      action: input.highImpact ? "ESCALATE" : "UNKNOWN",
      chosenId: newest.evidenceId,
      detail: "newest_is_not_live_current",
    };
  }
  return {
    action: "PICK_NEWEST_LIVE",
    chosenId: newest.evidenceId,
    detail: "newest_usable",
  };
}

export function auditTemporalVisibility(ev: TemporalEvidence): {
  sourceIdentity: string;
  sourceTimestamp: string | null;
  retrievedAt: string | null;
  asOf: string | null;
  origin: EvidenceOriginKind;
} {
  return {
    sourceIdentity: ev.sourceIdentity,
    sourceTimestamp: ev.sourceTimestamp,
    retrievedAt: ev.retrievedAt,
    asOf: ev.asOf,
    origin: ev.origin,
  };
}

/** Integration helper: memory freshness label maps into temporal classes. */
export function memoryFreshnessToTemporal(
  freshness: "CURRENT" | "STALE" | "UNKNOWN",
): TemporalClass {
  if (freshness === "CURRENT") return "CURRENT";
  if (freshness === "STALE") return "STALE";
  return "UNKNOWN";
}
