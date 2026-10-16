import type { AbTestAxis } from "./contracts";
import { AB_TEST_AXES } from "./contracts";

export type AbMetricSet = {
  impressions?: number | null;
  clicks?: number | null;
  views?: number | null;
  sales?: number | null;
  ctr?: number | null;
};

export type AbVariant = {
  id: string;
  label: string;
  metrics: AbMetricSet;
};

export type AbComparison = {
  axis: AbTestAxis;
  primaryMetric: keyof AbMetricSet;
  winnerId: string | null;
  reason: string;
};

export function normalizeAbAxis(raw: string): AbTestAxis {
  const a = String(raw || "").trim().toLowerCase();
  if (!(AB_TEST_AXES as readonly string[]).includes(a)) {
    throw new Error(`axis must be one of: ${AB_TEST_AXES.join(", ")}`);
  }
  return a as AbTestAxis;
}

function metricValue(m: AbMetricSet, key: keyof AbMetricSet): number | null {
  const v = m[key];
  if (v === null || v === undefined) return null;
  if (typeof v !== "number" || Number.isNaN(v)) return null;
  return v;
}

/** Pick a winner only when every variant has a real number for the primary metric. */
export function compareAbVariants(
  axis: AbTestAxis,
  variants: AbVariant[],
  primaryMetric: keyof AbMetricSet = "ctr",
): AbComparison {
  if (variants.length < 2) {
    return {
      axis,
      primaryMetric,
      winnerId: null,
      reason: "Need at least two variants with real metrics.",
    };
  }

  const scored: { id: string; value: number }[] = [];
  for (const v of variants) {
    const value = metricValue(v.metrics, primaryMetric);
    if (value === null) {
      return {
        axis,
        primaryMetric,
        winnerId: null,
        reason: `Variant ${v.id} missing numeric ${String(primaryMetric)}.`,
      };
    }
    scored.push({ id: v.id, value });
  }

  scored.sort((a, b) => b.value - a.value);
  const top = scored[0];
  const second = scored[1];
  if (top.value === second.value) {
    return {
      axis,
      primaryMetric,
      winnerId: null,
      reason: "Tie on primary metric — collect more data.",
    };
  }

  return {
    axis,
    primaryMetric,
    winnerId: top.id,
    reason: `${top.id} leads on ${String(primaryMetric)} (${top.value} vs ${second.value}).`,
  };
}
