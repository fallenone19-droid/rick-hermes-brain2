/**
 * Trend readiness gate + run-to-run comparison.
 */
import type {
  TrendProfile,
  TrendReadiness,
  TrendRunComparison,
  TrendDirection,
} from "./types";
import { countIndependentKeys } from "./independence";

export function assessTrendReadiness(profile: {
  direction: TrendDirection;
  observations: { independenceKey: string; retrievedAt?: string; publishedAt?: string; eventDate?: string }[];
  channels: unknown[];
  conflictingEvidenceIds: string[];
  period: { from: string; to: string };
  warnings: string[];
  stale?: boolean;
}): TrendReadiness {
  if (profile.stale) return "TREND_INSUFFICIENT";
  if (profile.direction === "INSUFFICIENT_EVIDENCE") return "TREND_INSUFFICIENT";
  const indep = countIndependentKeys(
    profile.observations.map((o) => o.independenceKey),
  );
  const dated = profile.observations.filter(
    (o) => o.eventDate || o.publishedAt,
  ).length;
  const windowsOk = dated >= 2;
  const conflicts = profile.conflictingEvidenceIds.length > 0;
  if (indep >= 3 && windowsOk && !conflicts) return "TREND_READY";
  if (indep >= 2 && (windowsOk || profile.channels.length >= 2)) {
    return conflicts || profile.warnings.length
      ? "TREND_READY_WITH_WARNINGS"
      : "TREND_READY_WITH_WARNINGS";
  }
  return "TREND_INSUFFICIENT";
}

export function compareTrendRuns(
  older: TrendProfile,
  newer: TrendProfile,
): TrendRunComparison {
  const oldEv = new Set(older.supportingEvidenceIds);
  const newEv = new Set(newer.supportingEvidenceIds);
  const newEvidenceIds = [...newEv].filter((id) => !oldEv.has(id));
  const removedEvidenceIds = [...oldEv].filter((id) => !newEv.has(id));
  const directionChanged = older.direction !== newer.direction;
  const notes: string[] = [];
  if (directionChanged) {
    notes.push(
      `Direction ${older.direction} → ${newer.direction} — do not assume market change without checking methodology/source mix`,
    );
  }
  if (newEvidenceIds.length) {
    notes.push(`${newEvidenceIds.length} new evidence ids in newer run`);
  }
  if (removedEvidenceIds.length) {
    notes.push(`${removedEvidenceIds.length} evidence ids not repeated`);
  }
  let likelyCause: TrendRunComparison["likelyCause"] = "UNKNOWN";
  if (newEvidenceIds.length && !directionChanged) likelyCause = "NEW_EVIDENCE";
  else if (directionChanged && newEvidenceIds.length >= 2) likelyCause = "MARKET_CHANGE";
  else if (directionChanged && newer.channels.length !== older.channels.length)
    likelyCause = "SOURCE_MIX_CHANGE";
  else if (directionChanged) likelyCause = "UNKNOWN";

  return {
    olderProfileId: older.id,
    newerProfileId: newer.id,
    directionChanged,
    previousDirection: older.direction,
    currentDirection: newer.direction,
    momentumChanged: older.momentum !== newer.momentum,
    confidenceChanged: older.confidence !== newer.confidence,
    newEvidenceIds,
    removedEvidenceIds,
    notes,
    likelyCause,
  };
}

export function isStaleForCurrentTrend(opts: {
  newestObservationIso?: string;
  now?: Date;
  maxAgeDays?: number;
}): boolean {
  if (!opts.newestObservationIso) return true;
  const t = Date.parse(opts.newestObservationIso);
  if (!Number.isFinite(t)) return true;
  const maxAge = (opts.maxAgeDays ?? 45) * 86_400_000;
  return (opts.now ?? new Date()).getTime() - t > maxAge;
}
