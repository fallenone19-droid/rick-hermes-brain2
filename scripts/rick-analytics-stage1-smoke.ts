/**
 * Analytics Engine Stage 1 smoke.
 */
import assert from "node:assert/strict";
import {
  __resetAnalyticsEvents,
  __resetAnalyticsStore,
  analystCompareFromAnalytics,
  compareMetricPeriods,
  createBusinessSnapshot,
  createGoal,
  detectAnomalies,
  emitAnalyticsOutcome,
  evaluateGoal,
  getAnalyticsDashboard,
  getInternalMetricSeries,
  getMetricHistory,
  getPortfolioSnapshot,
  ingestMetric,
  listAnalyticsEvents,
  listMetricCatalog,
  PLATFORM_METRIC_PREP,
  previousComparablePeriod,
  recordMetric,
  resolveWindow,
} from "../src/lib/rick-analytics";
import { workerMayInvokeTool, listWorkers } from "../src/lib/rick-workers";
import { getToolConsequenceDescriptor } from "../src/lib/rick-autonomy/consequence";

function ok(label: string) {
  console.log(`ok  ${label}`);
}

const E = "biz_smoke_analytics";
const P = resolveWindow("LAST_30_DAYS");

async function main() {
  console.log("=== Analytics Engine Stage 1 smoke ===\n");
  await __resetAnalyticsStore();
  await __resetAnalyticsEvents();

  assert(listMetricCatalog().length >= 30);
  assert(PLATFORM_METRIC_PREP.etsy.length > 0);
  ok("catalog + platform prep stubs (no APIs)");

  // 79. Manual metric
  const m1 = await ingestMetric({
    metricName: "orders",
    entityType: "BUSINESS",
    entityId: E,
    value: 12,
    source: "MANUAL_INPUT",
    ...P,
    idempotencyKey: "smoke:orders:12",
  });
  assert(m1.ok && m1.observation.source === "MANUAL_INPUT");
  assert(m1.observation.limitations.some((l) => /MANUAL_INPUT/.test(l)));
  ok("79. MANUAL_INPUT provenance preserved");

  // 80. Zero vs UNKNOWN
  const zero = await ingestMetric({
    metricName: "orders",
    entityType: "BUSINESS",
    entityId: "biz_zero",
    value: 0,
    source: "MANUAL_INPUT",
    ...P,
    idempotencyKey: "smoke:orders:zero",
  });
  assert(zero.ok && zero.observation.value === 0);
  const unk = await ingestMetric({
    metricName: "orders",
    entityType: "BUSINESS",
    entityId: "biz_unk",
    unknown: true,
    source: "MANUAL_INPUT",
    ...P,
    idempotencyKey: "smoke:orders:unk",
  });
  assert(unk.ok && unk.observation.value === null);
  ok("80. zero ≠ UNKNOWN");

  // 81–82. Profit UNKNOWN / contribution
  await ingestMetric({
    metricName: "gross_revenue",
    entityType: "BUSINESS",
    entityId: E,
    value: 1000,
    source: "MANUAL_INPUT",
    dimensions: { currency: "USD" },
    ...P,
    idempotencyKey: "smoke:rev:1000",
  });
  await ingestMetric({
    metricName: "fees",
    entityType: "BUSINESS",
    entityId: E,
    value: 50,
    source: "MANUAL_INPUT",
    dimensions: { currency: "USD" },
    ...P,
    idempotencyKey: "smoke:fees:50",
  });
  await ingestMetric({
    metricName: "product_cost",
    entityType: "BUSINESS",
    entityId: E,
    value: 200,
    source: "MANUAL_INPUT",
    dimensions: { currency: "USD" },
    ...P,
    idempotencyKey: "smoke:cogs:200",
  });
  const snap = await createBusinessSnapshot({
    entityId: E,
    periodStart: P.periodStart,
    periodEnd: P.periodEnd,
  });
  const profit = snap.metrics.find((m) => m.metricName === "profit");
  const contrib = snap.metrics.find((m) => m.metricName === "contribution_profit");
  assert.equal(profit?.value, null);
  assert(contrib?.value != null);
  assert(/NOT net profit/i.test(contrib!.note ?? ""));
  ok("81/82. profit UNKNOWN; contribution profit computed");

  // 83–85. Conversion + zero denom + AOV
  await ingestMetric({
    metricName: "visits",
    entityType: "BUSINESS",
    entityId: E,
    value: 100,
    source: "MANUAL_INPUT",
    ...P,
    idempotencyKey: "smoke:visits:100",
  });
  // orders already 12
  const snap2 = await createBusinessSnapshot({
    entityId: E,
    periodStart: P.periodStart,
    periodEnd: P.periodEnd,
  });
  const conv = snap2.metrics.find((m) => m.metricName === "conversion_rate");
  assert.equal(conv?.value, 0.12);
  const aov = snap2.metrics.find((m) => m.metricName === "average_order_value");
  assert(aov?.value != null && Math.abs(aov.value - 1000 / 12) < 0.01);

  await ingestMetric({
    metricName: "visits",
    entityType: "BUSINESS",
    entityId: "biz_zerovisits",
    value: 0,
    source: "MANUAL_INPUT",
    ...P,
    idempotencyKey: "smoke:visits:0",
  });
  await ingestMetric({
    metricName: "orders",
    entityType: "BUSINESS",
    entityId: "biz_zerovisits",
    value: 0,
    source: "MANUAL_INPUT",
    ...P,
    idempotencyKey: "smoke:orders:0b",
  });
  const zsnap = await createBusinessSnapshot({
    entityId: "biz_zerovisits",
    periodStart: P.periodStart,
    periodEnd: P.periodEnd,
  });
  const zc = zsnap.metrics.find((m) => m.metricName === "conversion_rate");
  assert.equal(zc?.value, null);
  assert(zc?.qualityFlags.includes("PERCENT_CHANGE_UNDEFINED"));
  ok("83/84/85. conversion, zero-denom, AOV");

  // 86–87. ROAS
  await ingestMetric({
    metricName: "ad_spend",
    entityType: "BUSINESS",
    entityId: E,
    value: 100,
    source: "MANUAL_INPUT",
    dimensions: { currency: "USD" },
    ...P,
    idempotencyKey: "smoke:ads:100",
  });
  const snapRoas = await createBusinessSnapshot({
    entityId: E,
    periodStart: P.periodStart,
    periodEnd: P.periodEnd,
    attributionAvailable: false,
  });
  const roasBad = snapRoas.metrics.find((m) => m.metricName === "roas");
  assert.equal(roasBad?.value, null);
  assert(roasBad?.qualityFlags.includes("ATTRIBUTION_UNAVAILABLE"));

  await ingestMetric({
    metricName: "attributed_revenue",
    entityType: "BUSINESS",
    entityId: E,
    value: 400,
    source: "MANUAL_INPUT",
    dimensions: { currency: "USD" },
    ...P,
    idempotencyKey: "smoke:attr:400",
  });
  const snapRoas2 = await createBusinessSnapshot({
    entityId: E,
    periodStart: P.periodStart,
    periodEnd: P.periodEnd,
    attributionAvailable: true,
  });
  const roasOk = snapRoas2.metrics.find((m) => m.metricName === "roas");
  assert.equal(roasOk?.value, 4);
  ok("86/87. ROAS blocked without attribution; valid with attribution");

  // 88. Duplicate
  const dup = await ingestMetric({
    metricName: "orders",
    entityType: "BUSINESS",
    entityId: E,
    value: 12,
    source: "MANUAL_INPUT",
    ...P,
    idempotencyKey: "smoke:orders:12",
  });
  assert(dup.ok && dup.duplicate === true);
  ok("88. duplicate ingest idempotent");

  // 89. Correction
  const corr = await ingestMetric({
    metricName: "orders",
    entityType: "BUSINESS",
    entityId: E,
    value: 15,
    source: "MANUAL_INPUT",
    ...P,
    correctsId: m1.ok ? m1.observation.id : undefined,
    idempotencyKey: "smoke:orders:15-corr",
  });
  assert(corr.ok);
  const hist = await getMetricHistory({ entityId: E, metricName: "orders" });
  assert(hist.some((h) => h.status === "SUPERSEDED"));
  assert(hist.some((h) => h.value === 15 && h.status === "ACTIVE"));
  ok("89. correction preserves history");

  // 90. Source conflict
  await ingestMetric({
    metricName: "gross_revenue",
    entityType: "BUSINESS",
    entityId: "biz_conflict",
    value: 100,
    source: "MANUAL_INPUT",
    dimensions: { currency: "USD" },
    ...P,
    idempotencyKey: "smoke:conf:manual",
  });
  await ingestMetric({
    metricName: "gross_revenue",
    entityType: "BUSINESS",
    entityId: "biz_conflict",
    value: 500,
    source: "CONTROL_DECK_DATA",
    dimensions: { currency: "USD" },
    ...P,
    idempotencyKey: "smoke:conf:deck",
  });
  const ev = await listAnalyticsEvents(50);
  assert(ev.some((e) => e.kind === "SOURCE_CONFLICT"));
  ok("90. SOURCE_CONFLICT");

  // 91. Period comparison
  const week = resolveWindow("LAST_7_DAYS");
  const prevWeek = previousComparablePeriod(week);
  await ingestMetric({
    metricName: "gross_revenue",
    entityType: "BUSINESS",
    entityId: "biz_cmp",
    value: 200,
    source: "MANUAL_INPUT",
    dimensions: { currency: "USD" },
    ...week,
    idempotencyKey: "smoke:cmp:cur",
  });
  await ingestMetric({
    metricName: "gross_revenue",
    entityType: "BUSINESS",
    entityId: "biz_cmp",
    value: 100,
    source: "MANUAL_INPUT",
    dimensions: { currency: "USD" },
    ...prevWeek,
    idempotencyKey: "smoke:cmp:prev",
  });
  const cmp = await compareMetricPeriods({
    entityId: "biz_cmp",
    metricName: "gross_revenue",
    window: "LAST_7_DAYS",
  });
  assert.equal(cmp.percentChangeState, "OK");
  assert(cmp.difference === 100);
  ok("91. period comparison");

  // 92. Currency mismatch
  await ingestMetric({
    metricName: "gross_revenue",
    entityType: "BUSINESS",
    entityId: "biz_fx",
    value: 100,
    source: "MANUAL_INPUT",
    dimensions: { currency: "USD" },
    ...P,
    idempotencyKey: "smoke:fx:usd",
  });
  await ingestMetric({
    metricName: "gross_revenue",
    entityType: "BUSINESS",
    entityId: "biz_fx",
    value: 80,
    source: "MANUAL_INPUT",
    dimensions: { currency: "EUR" },
    ...P,
    idempotencyKey: "smoke:fx:eur",
  });
  const fxSnap = await createBusinessSnapshot({
    entityId: "biz_fx",
    periodStart: P.periodStart,
    periodEnd: P.periodEnd,
  });
  const fxRev = fxSnap.metrics.find((m) => m.metricName === "gross_revenue");
  assert.equal(fxRev?.value, null);
  assert(fxRev?.qualityFlags.includes("CURRENCY_CONVERSION_REQUIRED"));
  ok("92. currency mismatch blocked");

  // 93–94. Snapshot + portfolio
  assert(snap2.metrics.length >= 5);
  const portfolio = await getPortfolioSnapshot({
    entities: [
      { entityId: E, label: "Main" },
      { entityId: "biz_unk", label: "UnknownOrders" },
    ],
  });
  assert(portfolio.length === 2);
  assert(portfolio.some((r) => r.profit === null));
  ok("93/94. business + portfolio snapshots");

  // 95–96. Goals
  const goal = await createGoal({
    entityId: E,
    metricName: "gross_revenue",
    targetValue: 500,
    periodStart: P.periodStart,
    periodEnd: P.periodEnd,
  });
  const ge = await evaluateGoal(goal.id);
  assert(ge.status === "EXCEEDED" || ge.status === "MET");
  const goal2 = await createGoal({
    entityId: "biz_nodata",
    metricName: "gross_revenue",
    targetValue: 100,
    periodStart: P.periodStart,
    periodEnd: P.periodEnd,
  });
  const ge2 = await evaluateGoal(goal2.id);
  assert.equal(ge2.status, "INSUFFICIENT_DATA");
  ok("95/96. goals MET + INSUFFICIENT_DATA");

  // 97. Anomaly
  await ingestMetric({
    metricName: "visits",
    entityType: "BUSINESS",
    entityId: "biz_anom",
    value: 1000,
    source: "MANUAL_INPUT",
    ...prevWeek,
    idempotencyKey: "smoke:anom:prev",
  });
  await ingestMetric({
    metricName: "visits",
    entityType: "BUSINESS",
    entityId: "biz_anom",
    value: 100,
    source: "MANUAL_INPUT",
    ...week,
    idempotencyKey: "smoke:anom:cur",
  });
  const anoms = await detectAnomalies({
    entityId: "biz_anom",
    window: "LAST_7_DAYS",
    threshold: 0.3,
  });
  assert(anoms.some((a) => a.kind === "TRAFFIC_COLLAPSE"));
  ok("97. anomaly detection");

  // 98–99. Outcome + feedback
  const out = await emitAnalyticsOutcome({
    opportunityId: "opp_analytics_smoke",
    metricName: "orders",
    entityId: E,
    periodStart: P.periodStart,
    periodEnd: P.periodEnd,
    expectation: { successThreshold: 100, title: "100 sales this month" },
  });
  assert.equal(out.emitted, true);
  const out2 = await emitAnalyticsOutcome({
    opportunityId: "opp_analytics_smoke",
    metricName: "orders",
    entityId: E,
    periodStart: P.periodStart,
    periodEnd: P.periodEnd,
  });
  assert.equal(out2.emitted, false);
  ok("98/99. analytics → feedback outcome (idempotent)");

  // 100. Internal trend series
  const series = await getInternalMetricSeries({
    entityId: E,
    metricName: "gross_revenue",
  });
  assert.equal(series.kind, "INTERNAL_BUSINESS_TREND");
  assert(series.points.length >= 1);
  ok("100. internal business time series");

  // 101. Control deck
  const dash = await getAnalyticsDashboard();
  assert.equal(dash.NATIVE_MARKETPLACE_APIS, "NOT_ADDED");
  ok("101. Control Deck dashboard");

  // 102. Analyst worker reads analytics
  const { __resetWorkersStore, toolAllowedForWorker } = await import(
    "../src/lib/rick-workers"
  );
  await __resetWorkersStore();
  const analysis = await analystCompareFromAnalytics({
    entities: [
      { entityId: E, label: "Main" },
      { entityId: "biz_conflict", label: "ConflictBiz" },
    ],
  });
  assert(analysis.summary.length > 20);
  assert(analysis.evidenceClass === "observed_outcome");
  const workers = await listWorkers();
  const analyst = workers.find((w) => w.type === "ANALYSIS")!;
  assert(analyst.allowedTools.includes("analytics_status"));
  assert(toolAllowedForWorker(analyst, "analytics_status").allowed);
  assert.equal(toolAllowedForWorker(analyst, "analytics_record").allowed, false);
  const mayRead = await workerMayInvokeTool({
    worker: analyst,
    toolName: "analytics_status",
    args: {},
  });
  assert.equal(mayRead.allowed, true);
  ok("102. Analyst reads snapshot; cannot mutate analytics_record");

  // 103. Secret safety
  const events = await listAnalyticsEvents(100);
  assert(!events.some((e) => /sk-|api[_-]?key|password/i.test(e.message)));
  ok("103. no secrets in events");

  // 104. Invalid negative views
  const bad = await recordMetric({
    metricName: "views",
    entityType: "CONTENT",
    entityId: "c1",
    value: -5,
    source: "MANUAL_INPUT",
  });
  assert.equal(bad.ok, false);
  ok("104. negative views rejected");

  // 105–106. Idempotency + persistence already covered; reload store
  const { listObservations } = await import("../src/lib/rick-analytics");
  const again = await listObservations({ entityId: E });
  assert(again.length >= 1);
  ok("105/106. persistence + idempotency");

  assert.equal(
    getToolConsequenceDescriptor("analytics_record").consequence,
    "LOCAL_REVERSIBLE_WRITE",
  );
  ok("tools registered");

  console.log("\n=== Analytics Engine Stage 1 smoke: PASS ===\n");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
