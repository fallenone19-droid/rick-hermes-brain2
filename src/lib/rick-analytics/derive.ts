/**
 * Aggregation + derived metrics — honesty first.
 */
import { getMetricDefinition } from "./catalog";
import { newAnalyticsId } from "./ids";
import { listObservations, saveObservation } from "./persistence";
import { inPeriod } from "./windows";
import type {
  MetricObservation,
  MetricValue,
  PeriodComparison,
  QualityFlag,
} from "./types";

function activeInPeriod(
  obs: MetricObservation[],
  metricName: string,
  entityId: string,
  periodStart: string,
  periodEnd: string,
): MetricObservation[] {
  return obs.filter(
    (o) =>
      o.status === "ACTIVE" &&
      o.metricName === metricName &&
      o.entityId === entityId &&
      inPeriod(o, periodStart, periodEnd),
  );
}

/** Prefer strongest non-conflict source; if conflict remains, mark SOURCE_CONFLICT */
export function pickActiveValue(
  rows: MetricObservation[],
): { value: number | null; obs?: MetricObservation; flags: QualityFlag[] } {
  if (!rows.length) return { value: null, flags: ["UNKNOWN"] };
  const withConflict = rows.some((r) => r.qualityFlags.includes("SOURCE_CONFLICT"));
  // Prefer LIVE over MANUAL when no unresolved equal conflict pick
  const sorted = [...rows].sort((a, b) => {
    const order: Record<string, number> = {
      LIVE_PLATFORM_DATA: 5,
      CONTROL_DECK_DATA: 4,
      SYSTEM_RESULT: 3,
      CSV_IMPORT: 2,
      MANUAL_INPUT: 1,
      DERIVED: 0,
      ESTIMATE: -1,
      RESEARCH_EVIDENCE: 1,
      UNKNOWN: -2,
    };
    return (order[b.source] ?? 0) - (order[a.source] ?? 0);
  });
  const top = sorted[0]!;
  const flags: QualityFlag[] = [...top.qualityFlags];
  if (withConflict) flags.push("SOURCE_CONFLICT");
  if (top.value === null) flags.push("UNKNOWN");
  return { value: top.value, obs: top, flags: [...new Set(flags)] };
}

export async function aggregateMetric(opts: {
  metricName: string;
  entityId: string;
  periodStart: string;
  periodEnd: string;
}): Promise<MetricValue> {
  const def = getMetricDefinition(opts.metricName);
  const all = await listObservations({
    entityId: opts.entityId,
    metricName: opts.metricName,
    activeOnly: true,
  });
  const rows = activeInPeriod(
    all,
    opts.metricName,
    opts.entityId,
    opts.periodStart,
    opts.periodEnd,
  );

  if (!rows.length) {
    return {
      metricName: opts.metricName,
      value: null,
      unit: def?.unit,
      quality: "UNKNOWN",
      source: "UNKNOWN",
      qualityFlags: ["UNKNOWN"],
      note: "No observations",
    };
  }

  // Currency guard for SUM
  if (def?.unit === "currency" && def.aggregationMethod === "SUM") {
    const currencies = [
      ...new Set(rows.map((r) => r.dimensions?.currency).filter(Boolean)),
    ] as string[];
    if (currencies.length > 1) {
      return {
        metricName: opts.metricName,
        value: null,
        unit: def.unit,
        quality: "UNKNOWN",
        source: "UNKNOWN",
        qualityFlags: ["CURRENCY_CONVERSION_REQUIRED"],
        note: `CURRENCY_CONVERSION_REQUIRED: ${currencies.join(",")}`,
      };
    }
  }

  if (!def || def.aggregationMethod === "SUM") {
    // If any UNKNOWN-only and no numeric — UNKNOWN
    const nums = rows.filter((r) => r.value != null);
    if (!nums.length) {
      return {
        metricName: opts.metricName,
        value: null,
        quality: "UNKNOWN",
        source: rows[0]!.source,
        qualityFlags: ["UNKNOWN"],
      };
    }
    // Don't sum conflicting sources of different provenance blindly — pick strongest period series
    // For SUM of same source: sum; for mixed: prefer same source as strongest
    const bySource = new Map<string, MetricObservation[]>();
    for (const r of nums) {
      const list = bySource.get(r.source) ?? [];
      list.push(r);
      bySource.set(r.source, list);
    }
    const preferred = pickActiveValue(nums);
    const srcRows = bySource.get(preferred.obs!.source) ?? nums;
    const sum = srcRows.reduce((a, r) => a + (r.value ?? 0), 0);
    return {
      metricName: opts.metricName,
      value: sum,
      unit: def?.unit,
      quality: preferred.obs!.quality,
      source: preferred.obs!.source,
      qualityFlags: preferred.flags,
      observationId: preferred.obs!.id,
    };
  }

  if (def.aggregationMethod === "LAST_VALUE") {
    const sorted = [...rows].sort((a, b) =>
      b.observedAt.localeCompare(a.observedAt),
    );
    const last = sorted[0]!;
    return {
      metricName: opts.metricName,
      value: last.value,
      unit: def.unit,
      quality: last.quality,
      source: last.source,
      qualityFlags: last.qualityFlags,
      observationId: last.id,
    };
  }

  if (def.aggregationMethod === "AVG") {
    const nums = rows.filter((r) => r.value != null);
    if (!nums.length) {
      return {
        metricName: opts.metricName,
        value: null,
        quality: "UNKNOWN",
        source: "UNKNOWN",
        qualityFlags: ["UNKNOWN"],
      };
    }
    const avg = nums.reduce((a, r) => a + r.value!, 0) / nums.length;
    return {
      metricName: opts.metricName,
      value: avg,
      unit: def.unit,
      quality: "REPORTED",
      source: nums[0]!.source,
      qualityFlags: nums.length < 3 ? ["LOW_SAMPLE"] : [],
    };
  }

  // DERIVED handled elsewhere
  const picked = pickActiveValue(rows);
  return {
    metricName: opts.metricName,
    value: picked.value,
    unit: def.unit,
    quality: picked.obs?.quality ?? "UNKNOWN",
    source: picked.obs?.source ?? "UNKNOWN",
    qualityFlags: picked.flags,
    observationId: picked.obs?.id,
  };
}

function roundHonest(
  value: number,
  quality: MetricValue["quality"],
): number {
  if (quality === "ESTIMATED" || quality === "UNKNOWN") {
    return Math.round(value * 100) / 100;
  }
  if (quality === "DERIVED") return Math.round(value * 10000) / 10000;
  return Math.round(value * 100) / 100;
}

export async function deriveMetrics(opts: {
  entityId: string;
  entityType: MetricObservation["entityType"];
  periodStart: string;
  periodEnd: string;
  /** when true, attributed_revenue is considered available for ROAS */
  attributionAvailable?: boolean;
}): Promise<MetricValue[]> {
  const base = async (name: string) =>
    aggregateMetric({
      metricName: name,
      entityId: opts.entityId,
      periodStart: opts.periodStart,
      periodEnd: opts.periodEnd,
    });

  const out: MetricValue[] = [];
  const revenue = await base("gross_revenue");
  const fees = await base("fees");
  const product = await base("product_cost");
  const fulfill = await base("fulfillment_cost");
  const ads = await base("ad_spend");
  const other = await base("other_cost");
  const refunds = await base("refunds");
  const orders = await base("orders");
  const visits = await base("visits");
  const attributed = await base("attributed_revenue");
  const impressions = await base("impressions");
  const clicks = await base("clicks");
  const conversions = await base("conversions");
  const watch = await base("watch_time");
  const views = await base("views");
  const creatorRev = await base("creator_revenue");
  const paid = await base("paid_subscriptions");

  out.push(revenue, fees, product, fulfill, ads, other, refunds, orders, visits);

  // Contribution profit — only from known direct costs present (null cost = not included, but revenue required)
  if (revenue.value != null) {
    const directKnown = [fees, product, fulfill, ads].filter((m) => m.value != null);
    const directSum = directKnown.reduce((a, m) => a + (m.value ?? 0), 0);
    const contrib = revenue.value - directSum - (refunds.value ?? 0);
    const flags: QualityFlag[] = ["PARTIAL"];
    if (directKnown.some((m) => m.qualityFlags.includes("ESTIMATED_INPUT"))) {
      flags.push("ESTIMATED_INPUT");
    }
    const mv: MetricValue = {
      metricName: "contribution_profit",
      value: roundHonest(contrib, "DERIVED"),
      unit: "currency",
      quality: "DERIVED",
      source: "DERIVED",
      qualityFlags: flags,
      note: `Includes: revenue${refunds.value != null ? ", refunds" : ""}${directKnown.map((d) => ", " + d.metricName).join("")}. NOT net profit.`,
    };
    out.push(mv);
    await persistDerived(opts, mv, directKnown.map((d) => d.observationId!).filter(Boolean));
  } else {
    out.push({
      metricName: "contribution_profit",
      value: null,
      quality: "UNKNOWN",
      source: "DERIVED",
      qualityFlags: ["UNKNOWN"],
      note: "Revenue UNKNOWN",
    });
  }

  // Full profit — all cost buckets must be known (not just some)
  const costInputs = [fees, product, fulfill, ads, other, refunds];
  if (revenue.value != null && costInputs.every((c) => c.value != null)) {
    const profit =
      revenue.value -
      costInputs.reduce((a, c) => a + (c.value ?? 0), 0);
    const mv: MetricValue = {
      metricName: "profit",
      value: roundHonest(profit, "DERIVED"),
      unit: "currency",
      quality: "DERIVED",
      source: "DERIVED",
      qualityFlags: [],
      note: "All required cost inputs present",
    };
    out.push(mv);
    await persistDerived(opts, mv, []);
  } else {
    out.push({
      metricName: "profit",
      value: null,
      quality: "UNKNOWN",
      source: "DERIVED",
      qualityFlags: ["UNKNOWN", "PARTIAL"],
      note: "profit = UNKNOWN — incomplete costs (do not fabricate)",
    });
  }

  // Conversion rate
  if (visits.value == null || orders.value == null) {
    out.push({
      metricName: "conversion_rate",
      value: null,
      quality: "UNKNOWN",
      source: "DERIVED",
      qualityFlags: ["UNKNOWN"],
    });
  } else if (visits.value === 0) {
    out.push({
      metricName: "conversion_rate",
      value: null,
      quality: "UNKNOWN",
      source: "DERIVED",
      qualityFlags: ["PERCENT_CHANGE_UNDEFINED"],
      note: "PERCENT_CHANGE_UNDEFINED / zero denominator — not a fake rate",
    });
  } else {
    const rate = orders.value / visits.value;
    out.push({
      metricName: "conversion_rate",
      value: roundHonest(rate, "DERIVED"),
      unit: "ratio",
      quality: "DERIVED",
      source: "DERIVED",
      qualityFlags: visits.value < 20 ? ["LOW_SAMPLE"] : [],
    });
  }

  // AOV
  if (revenue.value != null && orders.value != null && orders.value > 0) {
    out.push({
      metricName: "average_order_value",
      value: roundHonest(revenue.value / orders.value, "DERIVED"),
      unit: "currency",
      quality: "DERIVED",
      source: "DERIVED",
      qualityFlags: [],
    });
  } else {
    out.push({
      metricName: "average_order_value",
      value: null,
      quality: "UNKNOWN",
      source: "DERIVED",
      qualityFlags: ["UNKNOWN"],
    });
  }

  // ROAS — attribution mandatory
  const attributionOk =
    opts.attributionAvailable === true || attributed.value != null;
  if (!attributionOk || ads.value == null || attributed.value == null) {
    out.push({
      metricName: "roas",
      value: null,
      quality: "UNKNOWN",
      source: "DERIVED",
      qualityFlags: ["ATTRIBUTION_UNAVAILABLE", "UNKNOWN"],
      note: "ROAS = UNKNOWN — ATTRIBUTION_UNAVAILABLE (store revenue ≠ attributed)",
    });
  } else if (ads.value === 0) {
    out.push({
      metricName: "roas",
      value: null,
      quality: "UNKNOWN",
      source: "DERIVED",
      qualityFlags: ["PERCENT_CHANGE_UNDEFINED"],
      note: "Zero ad spend — ROAS undefined",
    });
  } else {
    out.push({
      metricName: "roas",
      value: roundHonest(attributed.value / ads.value, "DERIVED"),
      unit: "ratio",
      quality: "DERIVED",
      source: "DERIVED",
      qualityFlags: [],
    });
  }

  // CTR / CPC / CPA
  if (impressions.value != null && impressions.value > 0 && clicks.value != null) {
    out.push({
      metricName: "ctr",
      value: roundHonest(clicks.value / impressions.value, "DERIVED"),
      unit: "ratio",
      quality: "DERIVED",
      source: "DERIVED",
      qualityFlags: [],
    });
  }
  if (ads.value != null && clicks.value != null && clicks.value > 0) {
    out.push({
      metricName: "cpc",
      value: roundHonest(ads.value / clicks.value, "DERIVED"),
      unit: "currency",
      quality: "DERIVED",
      source: "DERIVED",
      qualityFlags: [],
    });
  }
  if (ads.value != null && conversions.value != null && conversions.value > 0) {
    out.push({
      metricName: "cpa",
      value: roundHonest(ads.value / conversions.value, "DERIVED"),
      unit: "currency",
      quality: "DERIVED",
      source: "DERIVED",
      qualityFlags: [],
    });
  }

  // Creator derived
  if (watch.value != null && views.value != null && views.value > 0) {
    out.push({
      metricName: "average_watch_time",
      value: roundHonest(watch.value / views.value, "DERIVED"),
      unit: "seconds",
      quality: "DERIVED",
      source: "DERIVED",
      qualityFlags: [],
    });
  }
  if (creatorRev.value != null && views.value != null && views.value > 0) {
    out.push({
      metricName: "rpm",
      value: roundHonest((creatorRev.value / views.value) * 1000, "DERIVED"),
      unit: "currency",
      quality: "DERIVED",
      source: "DERIVED",
      qualityFlags: [],
    });
  }

  // CAC
  if (ads.value != null && paid.value != null && paid.value > 0 && opts.attributionAvailable) {
    out.push({
      metricName: "customer_acquisition_cost",
      value: roundHonest(ads.value / paid.value, "DERIVED"),
      unit: "currency",
      quality: "DERIVED",
      source: "DERIVED",
      qualityFlags: [],
    });
  } else {
    out.push({
      metricName: "customer_acquisition_cost",
      value: null,
      quality: "UNKNOWN",
      source: "DERIVED",
      qualityFlags: ["ATTRIBUTION_MISSING", "UNKNOWN"],
      note: "CAC requires valid acquisition attribution",
    });
  }

  return out;
}

async function persistDerived(
  opts: {
    entityId: string;
    entityType: MetricObservation["entityType"];
    periodStart: string;
    periodEnd: string;
  },
  mv: MetricValue,
  inputIds: string[],
): Promise<void> {
  const obs: MetricObservation = {
    id: newAnalyticsId("mobs"),
    metricName: mv.metricName,
    entityType: opts.entityType,
    entityId: opts.entityId,
    value: mv.value,
    unit: mv.unit,
    periodStart: opts.periodStart,
    periodEnd: opts.periodEnd,
    observedAt: new Date().toISOString(),
    source: "DERIVED",
    quality: "DERIVED",
    limitations: [mv.note ?? "derived"],
    status: "ACTIVE",
    inputMetricIds: inputIds,
    formulaVersion: "v1",
    calculatedAt: new Date().toISOString(),
    qualityFlags: mv.qualityFlags,
    idempotencyKey: `derived:${opts.entityId}:${mv.metricName}:${opts.periodStart}:${opts.periodEnd}:${mv.value}`,
  };
  // Avoid flooding — only save if not duplicate key pattern roughly
  await saveObservation(obs).catch(() => undefined);
}

export function comparePeriods(
  current: number | null,
  previous: number | null,
  metricName: string,
): PeriodComparison {
  if (current == null || previous == null) {
    return {
      metricName,
      current,
      previous,
      difference: null,
      percentChange: null,
      percentChangeState: "PERCENT_CHANGE_UNDEFINED",
      note: "Insufficient data for comparison",
    };
  }
  const difference = current - previous;
  if (previous === 0) {
    return {
      metricName,
      current,
      previous,
      difference,
      percentChange: null,
      percentChangeState: current === 0 ? "PERCENT_CHANGE_UNDEFINED" : "NEW_ACTIVITY",
      note: current === 0 ? "PERCENT_CHANGE_UNDEFINED" : "NEW_ACTIVITY",
    };
  }
  return {
    metricName,
    current,
    previous,
    difference,
    percentChange: Math.round((difference / previous) * 10000) / 100,
    percentChangeState: "OK",
    note: "ok",
  };
}
