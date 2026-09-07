/**
 * Analytics Engine Stage 1 — snapshots, goals, anomalies, integrations.
 */
import {
  captureExpectationFromValidation,
  ingestOutcome,
  processFeedback,
} from "@/lib/rick-feedback";
import { KPI_BUNDLES } from "./catalog";
import {
  aggregateMetric,
  comparePeriods,
  deriveMetrics,
} from "./derive";
import { emitAnalyticsEvent } from "./events";
import { newAnalyticsId } from "./ids";
import { ingestMetric, type IngestInput } from "./ingest";
import {
  getGoal,
  listAnomalies,
  listGoals,
  listObservations,
  listSnapshots,
  markOutcomeEmitted,
  saveAnomaly,
  saveGoal,
  saveSnapshot,
  wasOutcomeEmitted,
} from "./persistence";
import { previousComparablePeriod, resolveWindow } from "./windows";
import type {
  AnalyticsAnomaly,
  AnalyticsGoal,
  AnalyticsSnapshot,
  GoalEvaluation,
  MetricEntityType,
  MetricValue,
  PortfolioRow,
  QualityFlag,
  TimeWindow,
} from "./types";

export async function recordMetric(input: IngestInput) {
  return ingestMetric(input);
}

export async function createBusinessSnapshot(opts: {
  entityId: string;
  entityType?: MetricEntityType;
  window?: TimeWindow;
  periodStart?: string;
  periodEnd?: string;
  kpiBundle?: keyof typeof KPI_BUNDLES | string;
  attributionAvailable?: boolean;
}): Promise<AnalyticsSnapshot> {
  const entityType = opts.entityType ?? "BUSINESS";
  const { periodStart, periodEnd } =
    opts.periodStart && opts.periodEnd
      ? { periodStart: opts.periodStart, periodEnd: opts.periodEnd }
      : resolveWindow(opts.window ?? "LAST_30_DAYS");

  const derived = await deriveMetrics({
    entityId: opts.entityId,
    entityType,
    periodStart,
    periodEnd,
    attributionAvailable: opts.attributionAvailable,
  });

  const bundleName = opts.kpiBundle ?? "FINANCIAL_KPIS";
  const names = KPI_BUNDLES[bundleName] ?? KPI_BUNDLES.FINANCIAL_KPIS!;
  const metrics: MetricValue[] = [];
  const byName = new Map(derived.map((m) => [m.metricName, m]));

  for (const name of names) {
    if (byName.has(name)) metrics.push(byName.get(name)!);
    else {
      metrics.push(
        await aggregateMetric({
          metricName: name,
          entityId: opts.entityId,
          periodStart,
          periodEnd,
        }),
      );
    }
  }

  // Always include derived honesty metrics
  for (const extra of [
    "profit",
    "contribution_profit",
    "roas",
    "conversion_rate",
    "average_order_value",
  ]) {
    if (!metrics.some((m) => m.metricName === extra) && byName.has(extra)) {
      metrics.push(byName.get(extra)!);
    }
  }

  const qualityFlags: QualityFlag[] = [
    ...new Set(metrics.flatMap((m) => m.qualityFlags)),
  ];
  if (metrics.every((m) => m.value == null)) qualityFlags.push("UNKNOWN");

  const snap: AnalyticsSnapshot = {
    id: newAnalyticsId("asnap"),
    entityType,
    entityId: opts.entityId,
    periodStart,
    periodEnd,
    metrics,
    qualityFlags,
    generatedAt: new Date().toISOString(),
    kpiBundle: bundleName,
  };
  await saveSnapshot(snap);
  await emitAnalyticsEvent({
    kind: "ANALYTICS_SNAPSHOT_CREATED",
    message: `Snapshot ${snap.id} for ${opts.entityId}`,
    entityId: opts.entityId,
    significance: "notable",
  });
  return snap;
}

export async function getPortfolioSnapshot(opts: {
  entities: Array<{ entityId: string; label: string; entityType?: MetricEntityType }>;
  window?: TimeWindow;
}): Promise<PortfolioRow[]> {
  const rows: PortfolioRow[] = [];
  for (const e of opts.entities) {
    const snap = await createBusinessSnapshot({
      entityId: e.entityId,
      entityType: e.entityType ?? "BUSINESS",
      window: opts.window ?? "LAST_30_DAYS",
    });
    const get = (n: string) =>
      snap.metrics.find((m) => m.metricName === n)?.value ?? null;
    const costsParts = ["fees", "product_cost", "fulfillment_cost", "ad_spend", "other_cost"];
    const costVals = costsParts.map((n) => get(n));
    const costs = costVals.every((v) => v != null)
      ? costVals.reduce((a, v) => a! + v!, 0)
      : null;
    rows.push({
      entityId: e.entityId,
      entityType: e.entityType ?? "BUSINESS",
      label: e.label,
      revenue: get("gross_revenue"),
      costs,
      contributionProfit: get("contribution_profit"),
      profit: get("profit"),
      status:
        get("profit") != null
          ? "PROFIT_KNOWN"
          : get("contribution_profit") != null
            ? "CONTRIBUTION_ONLY"
            : "INCOMPLETE",
      qualityFlags: snap.qualityFlags,
    });
  }
  return rows;
}

export async function createGoal(input: {
  entityId: string;
  entityType?: MetricEntityType;
  metricName: string;
  targetValue: number;
  periodStart: string;
  periodEnd: string;
}): Promise<AnalyticsGoal> {
  const goal: AnalyticsGoal = {
    id: newAnalyticsId("agoal"),
    entityId: input.entityId,
    entityType: input.entityType ?? "BUSINESS",
    metricName: input.metricName,
    targetValue: input.targetValue,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    createdAt: new Date().toISOString(),
  };
  await saveGoal(goal);
  return goal;
}

export async function evaluateGoal(goalId: string): Promise<GoalEvaluation> {
  const goal = await getGoal(goalId);
  if (!goal) {
    return {
      goalId,
      status: "INSUFFICIENT_DATA",
      currentValue: null,
      targetValue: 0,
      progressRatio: null,
      note: "Goal not found",
    };
  }
  const current = await aggregateMetric({
    metricName: goal.metricName,
    entityId: goal.entityId,
    periodStart: goal.periodStart,
    periodEnd: goal.periodEnd,
  });
  if (current.value == null) {
    return {
      goalId: goal.id,
      status: "INSUFFICIENT_DATA",
      currentValue: null,
      targetValue: goal.targetValue,
      progressRatio: null,
      note: "INSUFFICIENT_DATA — metric UNKNOWN",
    };
  }
  const ratio = current.value / goal.targetValue;
  let status: GoalEvaluation["status"];
  if (current.value >= goal.targetValue * 1.05) status = "EXCEEDED";
  else if (current.value >= goal.targetValue) status = "MET";
  else if (ratio >= 0.75) status = "ON_TRACK";
  else if (ratio >= 0.4) status = "AT_RISK";
  else status = "OFF_TRACK";

  if (status === "AT_RISK" || status === "OFF_TRACK") {
    await emitAnalyticsEvent({
      kind: "GOAL_AT_RISK",
      message: `Goal ${goal.metricName} ${status} (${current.value}/${goal.targetValue})`,
      entityId: goal.entityId,
      significance: "important",
    });
  }
  if (status === "MET" || status === "EXCEEDED") {
    await emitAnalyticsEvent({
      kind: "GOAL_MET",
      message: `Goal ${goal.metricName} ${status}`,
      entityId: goal.entityId,
      significance: "notable",
    });
  }

  return {
    goalId: goal.id,
    status,
    currentValue: current.value,
    targetValue: goal.targetValue,
    progressRatio: Math.round(ratio * 1000) / 1000,
    note: "No aggressive extrapolation from tiny samples",
  };
}

export async function detectAnomalies(opts: {
  entityId: string;
  window?: TimeWindow;
  /** relative drop/spike threshold, default 0.4 (40%) */
  threshold?: number;
}): Promise<AnalyticsAnomaly[]> {
  const threshold = opts.threshold ?? 0.4;
  const currentWin = resolveWindow(opts.window ?? "LAST_7_DAYS");
  const prev = previousComparablePeriod(currentWin);
  const found: AnalyticsAnomaly[] = [];

  const checks: Array<{ metric: string; kind: AnalyticsAnomaly["kind"]; drop: boolean }> = [
    { metric: "gross_revenue", kind: "REVENUE_DROP", drop: true },
    { metric: "gross_revenue", kind: "REVENUE_SPIKE", drop: false },
    { metric: "conversion_rate", kind: "CONVERSION_DROP", drop: true },
    { metric: "ad_spend", kind: "AD_SPEND_SPIKE", drop: false },
    { metric: "refunds", kind: "REFUND_SPIKE", drop: false },
    { metric: "visits", kind: "TRAFFIC_COLLAPSE", drop: true },
    { metric: "views", kind: "VIEW_SPIKE", drop: false },
    { metric: "watch_time", kind: "WATCH_TIME_DROP", drop: true },
  ];

  // Ensure derived conversion available
  await deriveMetrics({
    entityId: opts.entityId,
    entityType: "BUSINESS",
    periodStart: currentWin.periodStart,
    periodEnd: currentWin.periodEnd,
  });

  for (const c of checks) {
    const cur = await aggregateMetric({
      metricName: c.metric,
      entityId: opts.entityId,
      ...currentWin,
    });
    const prevV = await aggregateMetric({
      metricName: c.metric,
      entityId: opts.entityId,
      periodStart: prev.periodStart,
      periodEnd: prev.periodEnd,
    });
    if (cur.value == null || prevV.value == null || prevV.value === 0) continue;
    const change = (cur.value - prevV.value) / Math.abs(prevV.value);
    const triggered = c.drop ? change <= -threshold : change >= threshold;
    // Avoid double-firing revenue spike+drop
    if (c.metric === "gross_revenue" && c.kind === "REVENUE_SPIKE" && change < threshold)
      continue;
    if (c.metric === "gross_revenue" && c.kind === "REVENUE_DROP" && change > -threshold)
      continue;
    if (!triggered) continue;

    const a: AnalyticsAnomaly = {
      id: newAnalyticsId("anom"),
      kind: c.kind,
      entityId: opts.entityId,
      metricName: c.metric,
      message: `${c.kind}: ${c.metric} ${prevV.value} → ${cur.value} (${Math.round(change * 100)}%)`,
      detectedAt: new Date().toISOString(),
      magnitude: change,
    };
    await saveAnomaly(a);
    await emitAnalyticsEvent({
      kind: "ANOMALY_DETECTED",
      message: a.message,
      entityId: opts.entityId,
      significance: "important",
    });
    found.push(a);
  }
  return found;
}

export async function compareMetricPeriods(opts: {
  entityId: string;
  metricName: string;
  window?: TimeWindow;
}) {
  const currentWin = resolveWindow(opts.window ?? "LAST_7_DAYS");
  const prev = previousComparablePeriod(currentWin);
  if (opts.metricName === "conversion_rate") {
    await deriveMetrics({
      entityId: opts.entityId,
      entityType: "BUSINESS",
      ...currentWin,
    });
    await deriveMetrics({
      entityId: opts.entityId,
      entityType: "BUSINESS",
      ...prev,
    });
  }
  const cur = await aggregateMetric({
    metricName: opts.metricName,
    entityId: opts.entityId,
    ...currentWin,
  });
  const previous = await aggregateMetric({
    metricName: opts.metricName,
    entityId: opts.entityId,
    ...prev,
  });
  return comparePeriods(cur.value, previous.value, opts.metricName);
}

/** Emit Feedback outcome from analytics metric — no duplicate outcome logic. */
export async function emitAnalyticsOutcome(opts: {
  opportunityId: string;
  metricName: string;
  entityId: string;
  periodStart: string;
  periodEnd: string;
  expectation?: {
    successThreshold: number;
    title?: string;
  };
}): Promise<{ emitted: boolean; text: string; evaluationResult?: string }> {
  const key = `outcome:${opts.opportunityId}:${opts.metricName}:${opts.periodStart}:${opts.periodEnd}`;
  if (await wasOutcomeEmitted(key)) {
    return { emitted: false, text: "Idempotent — outcome already emitted" };
  }

  const mv = await aggregateMetric({
    metricName: opts.metricName,
    entityId: opts.entityId,
    periodStart: opts.periodStart,
    periodEnd: opts.periodEnd,
  });

  let expectationId: string | undefined;
  if (opts.expectation) {
    const exp = await captureExpectationFromValidation({
      opportunityId: opts.opportunityId,
      opportunityTitle: opts.expectation.title ?? `Analytics: ${opts.metricName}`,
      metricName: opts.metricName,
      successThreshold: opts.expectation.successThreshold,
      rationale: "Analytics Engine Stage 1 outcome adapter",
      confidence: "MEDIUM",
    });
    expectationId = exp.id;
    await new Promise((r) => setTimeout(r, 5));
  }

  if (mv.value == null) {
    return { emitted: false, text: "Cannot emit outcome — metric UNKNOWN" };
  }

  const { outcome } = await ingestOutcome({
    expectationId,
    opportunityId: opts.opportunityId,
    metricName: opts.metricName,
    actualValue: mv.value,
    qualitativeResult: `analytics ${mv.source} quality=${mv.quality}`,
    source: "MANUAL_INPUT",
    limitations: [
      `analytics.source=${mv.source}`,
      `analytics.quality=${mv.quality}`,
    ],
  });

  let evaluationResult: string | undefined;
  if (expectationId) {
    try {
      const pf = await processFeedback({
        expectationId,
        outcomeId: outcome.id,
        opportunityTitle: opts.expectation?.title,
      });
      evaluationResult = pf.evaluation.result;
    } catch {
      evaluationResult = undefined;
    }
  }

  await markOutcomeEmitted(key);
  await emitAnalyticsEvent({
    kind: "ANALYTICS_OUTCOME_EMITTED",
    message: `Outcome ${opts.metricName}=${mv.value} → Feedback for ${opts.opportunityId}${
      evaluationResult ? ` result=${evaluationResult}` : ""
    }`,
    entityId: opts.entityId,
    significance: "notable",
  });
  return {
    emitted: true,
    text: `ANALYTICS_OUTCOME_EMITTED ${opts.metricName}=${mv.value}${
      evaluationResult ? ` ${evaluationResult}` : ""
    }`,
    evaluationResult,
  };
}

/** Internal business time series for Trend Intelligence consumption. */
export async function getInternalMetricSeries(opts: {
  entityId: string;
  metricName: string;
}): Promise<{
  kind: "INTERNAL_BUSINESS_TREND";
  points: Array<{ at: string; value: number | null; source: string }>;
  note: string;
}> {
  const obs = await listObservations({
    entityId: opts.entityId,
    metricName: opts.metricName,
    activeOnly: true,
  });
  const points = obs
    .slice()
    .sort((a, b) => a.observedAt.localeCompare(b.observedAt))
    .map((o) => ({
      at: o.observedAt,
      value: o.value,
      source: o.source,
    }));
  return {
    kind: "INTERNAL_BUSINESS_TREND",
    points,
    note: "Separate from external market Trend Intelligence signals",
  };
}

/** Analyst Worker helper — structured comparison from snapshots. */
export async function analystCompareFromAnalytics(opts: {
  entities: Array<{ entityId: string; label: string }>;
}): Promise<{
  summary: string;
  best?: string;
  concern?: string;
  rows: PortfolioRow[];
  evidenceClass: "heuristic" | "observed_outcome";
}> {
  const rows = await getPortfolioSnapshot({ entities: opts.entities });
  const withRevenue = rows.filter((r) => r.revenue != null);
  const best = withRevenue.sort((a, b) => (b.revenue ?? 0) - (a.revenue ?? 0))[0];
  const concern = rows.find(
    (r) =>
      r.qualityFlags.includes("SOURCE_CONFLICT") ||
      r.profit === null ||
      r.status === "INCOMPLETE",
  );
  return {
    summary: [
      `Compared ${rows.length} businesses.`,
      best
        ? `Highest observed revenue: ${best.label} (${best.revenue}).`
        : "No revenue data.",
      concern
        ? `Main concern: ${concern.label} (${concern.status}; flags=${concern.qualityFlags.join(",")}).`
        : "No major data concerns flagged.",
      "Correlation ≠ causation. UNKNOWN kept visible.",
    ].join(" "),
    best: best?.label,
    concern: concern?.label,
    rows,
    evidenceClass: "observed_outcome",
  };
}

export async function getMetricHistory(opts: {
  entityId: string;
  metricName: string;
}) {
  return listObservations({
    entityId: opts.entityId,
    metricName: opts.metricName,
    activeOnly: false,
  });
}

export function formatSnapshotReport(snap: AnalyticsSnapshot): string {
  return [
    `## Analytics Snapshot — ${snap.entityId}`,
    `period=${snap.periodStart.slice(0, 10)} → ${snap.periodEnd.slice(0, 10)}`,
    `bundle=${snap.kpiBundle}`,
    `flags=${snap.qualityFlags.join(",") || "none"}`,
    "",
    ...snap.metrics.map(
      (m) =>
        `- ${m.metricName}: ${m.value === null ? "UNKNOWN" : m.value} (${m.source}/${m.quality})`,
    ),
    "",
    "NATIVE MARKETPLACE APIs: NOT ADDED",
    "REAL MONEY ACTIONS: DISABLED",
    "AUTONOMOUS PUBLISHING: DISABLED",
    "PRODUCTION DEPLOYMENT: DISABLED",
  ].join("\n");
}

export { listGoals, listAnomalies, listSnapshots };
