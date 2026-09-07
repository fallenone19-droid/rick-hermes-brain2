/**
 * Direction, momentum, velocity, confidence — no fake percentages.
 */
import type {
  TrendObservation,
  TrendDirection,
  TrendMomentum,
  TrendDurability,
  TrendConfidenceBand,
  TrendEvidenceBasis,
  TrendChannelSummary,
  TrendVelocity,
  TrendSignalFamily,
} from "./types";
import { dedupeByIndependenceKey, countIndependentKeys } from "./independence";

export function computeVelocity(
  observations: TrendObservation[],
): TrendVelocity[] {
  const numeric = observations.filter(
    (o) =>
      o.metric?.basis !== "QUALITATIVE" &&
      typeof o.metric?.value === "number" &&
      o.metric.unit &&
      o.metric.name,
  );
  const byKey = new Map<string, TrendObservation[]>();
  for (const o of numeric) {
    const key = `${o.metric!.name}|${o.metric!.unit}`;
    const arr = byKey.get(key) ?? [];
    arr.push(o);
    byKey.set(key, arr);
  }
  const out: TrendVelocity[] = [];
  for (const [, group] of byKey) {
    const dated = group
      .map((o) => ({
        o,
        t: Date.parse(o.eventDate ?? o.publishedAt ?? ""),
      }))
      .filter((x) => Number.isFinite(x.t))
      .sort((a, b) => a.t - b.t);
    if (dated.length < 2) continue;
    // Require same metric name+unit already; reject if mixed units slipped
    const unit = dated[0]!.o.metric!.unit!;
    const name = dated[0]!.o.metric!.name!;
    if (dated.some((d) => d.o.metric!.unit !== unit || d.o.metric!.name !== name)) {
      continue; // incomparable — skip
    }
    const first = dated[0]!;
    const last = dated[dated.length - 1]!;
    const fromValue = first.o.metric!.value!;
    const toValue = last.o.metric!.value!;
    const delta = toValue - fromValue;
    const relativeChange =
      fromValue !== 0 ? delta / fromValue : undefined;
    out.push({
      metricName: name,
      unit,
      fromValue,
      toValue,
      fromAt: first.o.eventDate ?? first.o.publishedAt!,
      toAt: last.o.eventDate ?? last.o.publishedAt!,
      delta,
      relativeChange,
      basis: "COMPARABLE_NUMERIC",
      warnings:
        relativeChange == null
          ? ["Relative change undefined when baseline is 0"]
          : [],
    });
  }
  return out;
}

/** Refuse velocity between different metric names/units. */
export function areMetricsComparable(
  a: { name: string; unit?: string },
  b: { name: string; unit?: string },
): boolean {
  return a.name === b.name && (a.unit ?? "") === (b.unit ?? "");
}

function channelDirection(
  obs: TrendObservation[],
): TrendDirection {
  if (!obs.length) return "INSUFFICIENT_EVIDENCE";
  const pos = obs.filter((o) => o.signal === "POSITIVE").length;
  const neg = obs.filter((o) => o.signal === "NEGATIVE").length;
  const dated = obs.filter((o) => o.eventDate || o.publishedAt || o.timeBucket);
  if (dated.length < 2 && pos + neg < 2) return "INSUFFICIENT_EVIDENCE";

  // Seasonality: same quarter spike across ≥2 years
  const quarters = obs
    .map((o) => o.timeBucket)
    .filter((b): b is string => Boolean(b && /-Q\d$/.test(b)));
  const qCount = new Map<string, number>();
  for (const q of quarters) {
    const season = q.slice(-2);
    qCount.set(season, (qCount.get(season) ?? 0) + 1);
  }
  const seasonalHit = [...qCount.values()].some((n) => n >= 2) && quarters.length >= 3;
  if (seasonalHit && Math.abs(pos - neg) <= 1) return "SEASONAL";

  if (pos >= 2 && neg === 0 && dated.length >= 2) return "RISING";
  if (neg >= 2 && pos === 0 && dated.length >= 2) return "FALLING";
  if (pos >= 2 && neg >= 2) return "VOLATILE";
  if (pos > neg && dated.length >= 1) return "EMERGING";
  if (pos === 0 && neg === 0 && obs.length >= 2) return "STABLE";
  if (Math.abs(pos - neg) <= 1 && obs.length >= 3) return "STABLE";
  return "INSUFFICIENT_EVIDENCE";
}

export function summarizeChannels(
  observations: TrendObservation[],
): TrendChannelSummary[] {
  const byFamily = new Map<TrendSignalFamily, TrendObservation[]>();
  for (const o of dedupeByIndependenceKey(observations)) {
    const arr = byFamily.get(o.signalFamily) ?? [];
    arr.push(o);
    byFamily.set(o.signalFamily, arr);
  }
  const out: TrendChannelSummary[] = [];
  for (const [family, obs] of byFamily) {
    const hasNumeric = obs.some((o) => typeof o.metric?.value === "number");
    const hasQual = obs.some((o) => o.metric?.basis === "QUALITATIVE" || !o.metric);
    const basis: TrendEvidenceBasis =
      hasNumeric && hasQual ? "MIXED" : hasNumeric ? "QUANTITATIVE" : "QUALITATIVE";
    out.push({
      family,
      direction: channelDirection(obs),
      basis,
      observationIds: obs.map((o) => o.id),
      note: `${obs.length} independent-ish observations for ${family}`,
    });
  }
  return out;
}

export function synthesizeDirection(
  channels: TrendChannelSummary[],
  observations: TrendObservation[],
): TrendDirection {
  if (!channels.length) return "INSUFFICIENT_EVIDENCE";
  const dirs = channels.map((c) => c.direction);
  const risingDirs = dirs.filter((d) => d === "RISING");
  const emergingDirs = dirs.filter((d) => d === "EMERGING");
  const rising = risingDirs.length + emergingDirs.length;
  const falling = dirs.filter((d) => d === "FALLING").length;
  const seasonal = dirs.filter((d) => d === "SEASONAL").length;
  const volatile = dirs.filter((d) => d === "VOLATILE").length;
  const independent = countIndependentKeys(
    observations.map((o) => o.independenceKey),
  );
  // Need either multiple independent sources or clear multi-channel movement
  if (independent < 2 && rising + falling === 0) return "INSUFFICIENT_EVIDENCE";
  if (seasonal && rising + falling === 0) return "SEASONAL";
  if (volatile && rising && falling) return "VOLATILE";
  if (rising && falling) return "VOLATILE";
  if (rising > falling) {
    // Prefer RISING when any channel already has RISING; else EMERGING
    if (risingDirs.length >= 1) return "RISING";
    return "EMERGING";
  }
  if (falling > rising) return "FALLING";
  if (dirs.includes("STABLE")) return "STABLE";
  if (dirs.includes("MATURE")) return "MATURE";
  if (dirs.includes("SEASONAL")) return "SEASONAL";
  return "INSUFFICIENT_EVIDENCE";
}

export function synthesizeMomentum(
  direction: TrendDirection,
  velocities: TrendVelocity[],
  channels: TrendChannelSummary[],
): TrendMomentum {
  if (direction === "INSUFFICIENT_EVIDENCE") return "UNKNOWN";
  if (velocities.length >= 2) {
    const rel = velocities
      .map((v) => v.relativeChange)
      .filter((x): x is number => typeof x === "number");
    if (rel.length >= 2) {
      const early = rel[0]!;
      const late = rel[rel.length - 1]!;
      if (late > early && late > 0) return "ACCELERATING";
      if (late < early && direction === "RISING") return "DECELERATING";
      if (early > 0 && late < 0) return "REVERSING";
      return "STEADY";
    }
  }
  const rising = channels.filter((c) => c.direction === "RISING" || c.direction === "EMERGING").length;
  const falling = channels.filter((c) => c.direction === "FALLING").length;
  if (rising >= 2 && falling === 0) return "STEADY";
  if (falling >= 2 && rising === 0) return "STEADY";
  if (rising && falling) return "REVERSING";
  return "UNKNOWN";
}

export function synthesizeDurability(
  direction: TrendDirection,
  observations: TrendObservation[],
): TrendDurability {
  if (direction === "INSUFFICIENT_EVIDENCE") return "UNKNOWN";
  const buckets = new Set(
    observations.map((o) => o.timeBucket).filter(Boolean),
  );
  if (buckets.size <= 1 && observations.length >= 3) return "TRANSIENT";
  if (direction === "EMERGING") return "EARLY";
  if (direction === "RISING" && buckets.size >= 3) return "SUSTAINED";
  if (direction === "FALLING") return "DECLINING";
  if (direction === "MATURE" || direction === "STABLE") return "MATURE";
  if (direction === "SEASONAL") return "SUSTAINED";
  return "UNKNOWN";
}

export function assessCompetitionDensity(
  observations: TrendObservation[],
): "LOW" | "MODERATE" | "HIGH" | "UNKNOWN" {
  const comp = observations.filter(
    (o) =>
      o.signalFamily === "COMPETITOR_ACTIVITY" ||
      o.signalFamily === "PRODUCT_LAUNCH_ACTIVITY",
  );
  const indep = countIndependentKeys(comp.map((o) => o.independenceKey));
  if (!comp.length) return "UNKNOWN";
  if (indep >= 5) return "HIGH";
  if (indep >= 2) return "MODERATE";
  return "LOW";
}

export function assessConfidence(opts: {
  observations: TrendObservation[];
  channels: TrendChannelSummary[];
  direction: TrendDirection;
  hasConflict: boolean;
  freshCount: number;
  windowCount: number;
}): TrendConfidenceBand {
  if (opts.direction === "INSUFFICIENT_EVIDENCE") return "UNKNOWN";
  const indep = countIndependentKeys(
    opts.observations.map((o) => o.independenceKey),
  );
  let score = 0;
  if (indep >= 3) score += 2;
  else if (indep >= 2) score += 1;
  if (opts.windowCount >= 2) score += 2;
  else if (opts.windowCount >= 1) score += 1;
  if (opts.freshCount >= 2) score += 1;
  if (opts.channels.length >= 2) score += 1;
  if (opts.observations.some((o) => o.metric?.basis === "REPORTED")) score += 1;
  if (opts.hasConflict) score -= 2;
  if (score >= 6) return "HIGH";
  if (score >= 3) return "MEDIUM";
  if (score >= 1) return "LOW";
  return "UNKNOWN";
}

export function detectEventSpike(observations: TrendObservation[]): boolean {
  const buckets = new Map<string, number>();
  for (const o of observations) {
    if (!o.timeBucket) continue;
    buckets.set(o.timeBucket, (buckets.get(o.timeBucket) ?? 0) + 1);
  }
  if (buckets.size < 2) return observations.length >= 4;
  const counts = [...buckets.values()].sort((a, b) => b - a);
  const top = counts[0] ?? 0;
  const restAvg =
    counts.slice(1).reduce((a, b) => a + b, 0) / Math.max(1, counts.length - 1);
  return top >= 3 && top >= restAvg * 3;
}
