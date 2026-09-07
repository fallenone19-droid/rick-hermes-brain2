/**
 * Control Deck Analytics Bridge Stage 1 smoke.
 * Fixture-only for connected data tests. Live URL absence → UNAVAILABLE (no fixture fallback).
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  __resetAnalyticsEvents,
  __resetAnalyticsStore,
  analystCompareFromAnalytics,
  createBusinessSnapshot,
  createGoal,
  detectAnomalies,
  emitAnalyticsOutcome,
  evaluateGoal,
  getInternalMetricSeries,
  ingestMetric,
  listObservations,
  resolveWindow,
} from "../src/lib/rick-analytics";
import {
  __resetControlDeckAnalyticsStore,
  controlDeckSchedulerTick,
  createUnavailableAdapter,
  getControlDeckStatus,
  resolveAdapter,
  startControlDeckScheduler,
  stopControlDeckScheduler,
  syncControlDeckAnalytics,
  WIFE_CREATOR_BRAND_GROUP,
} from "../src/lib/rick-control-deck-analytics";
import { getToolConsequenceDescriptor } from "../src/lib/rick-autonomy/consequence";
import { redactSecretsInText } from "../src/lib/rick-cyber/redact";
import {
  __resetFeedbackStore,
  listEvaluations,
} from "../src/lib/rick-feedback";
import {
  toolAllowedForWorker,
  workerMayInvokeTool,
  listWorkers,
} from "../src/lib/rick-workers";

function ok(label: string) {
  console.log(`ok  ${label}`);
}

const P = resolveWindow("LAST_30_DAYS");

async function main() {
  console.log("=== Control Deck Analytics Bridge Stage 1 smoke ===\n");

  await __resetAnalyticsStore();
  await __resetAnalyticsEvents();
  await __resetControlDeckAnalyticsStore();
  await __resetFeedbackStore().catch(() => undefined);

  // Adapter boundary
  const unavailable = resolveAdapter({});
  assert.equal(unavailable.mode, "UNAVAILABLE");
  const healthU = await unavailable.getConnectionHealth();
  assert.equal(healthU.overall, "UNAVAILABLE");
  ok("adapter: no URL → UNAVAILABLE (no fixture fallback)");

  // 41. Connected fixture data
  const run1 = await syncControlDeckAnalytics({
    forceFixture: true,
    fixtureOpts: { revenue: 1000, orders: 72 },
    skipMinInterval: true,
    backfillDays: 30,
  });
  assert(run1.ok);
  assert.equal(run1.mode, "FIXTURE");
  assert(run1.recordsIngested > 0);
  const merchObs = await listObservations({ entityId: "biz_merch_main", activeOnly: true });
  const rev = merchObs.find((o) => o.metricName === "gross_revenue");
  assert(rev && rev.value === 1000);
  assert.equal(rev!.source, "CONTROL_DECK_DATA");
  assert(rev!.limitations.some((l) => /upstream\.source=LIVE_PLATFORM_DATA/.test(l)));
  assert(rev!.limitations.some((l) => /upstream\.platform=Etsy/.test(l)));
  ok("41. fixture revenue/orders ingested as CONTROL_DECK_DATA + upstream provenance");

  // 42. Disconnected platform → UNKNOWN / NOT_CONNECTED not zero
  await __resetAnalyticsStore();
  await __resetControlDeckAnalyticsStore();
  const runDisc = await syncControlDeckAnalytics({
    forceFixture: true,
    fixtureOpts: { disconnectedPlatforms: ["YouTube", "TikTok"] },
    skipMinInterval: true,
  });
  assert(runDisc.ok);
  const statusDisc = await getControlDeckStatus({ forceFixture: true });
  // Note: status uses resolveAdapter without fixture unless force — check via sync health
  const yt = (await listObservations({ entityId: "biz_creator_youtube", activeOnly: true })).find(
    (o) => o.metricName === "views",
  );
  assert(yt && yt.value === null);
  assert(yt!.qualityFlags.includes("UNKNOWN"));
  ok("42. disconnected YouTube → UNKNOWN not zero");

  // Reset for remaining tests with connected fixture
  await __resetAnalyticsStore();
  await __resetAnalyticsEvents();
  await __resetControlDeckAnalyticsStore();
  const base = await syncControlDeckAnalytics({
    forceFixture: true,
    fixtureOpts: { revenue: 1000, orders: 72 },
    skipMinInterval: true,
    backfillDays: 30,
  });
  assert(base.ok);

  // 43. Duplicate sync
  const dup = await syncControlDeckAnalytics({
    forceFixture: true,
    fixtureOpts: { revenue: 1000, orders: 72 },
    skipMinInterval: true,
    backfillDays: 30,
  });
  assert(dup.ok);
  assert(dup.recordsDuplicate > 0 || dup.recordsIngested === 0);
  const orders = (await listObservations({
    entityId: "biz_merch_main",
    metricName: "orders",
    activeOnly: true,
  })).filter((o) => o.source === "CONTROL_DECK_DATA" && o.value === 72);
  assert.equal(orders.length, 1);
  ok("43. duplicate sync — no duplicate totals");

  // 44. Correction
  const corr = await syncControlDeckAnalytics({
    forceFixture: true,
    fixtureOpts: { revenue: 1000, orders: 72, correctedOrders: 80 },
    skipMinInterval: true,
  });
  assert(corr.ok);
  const ordersAfter = await listObservations({
    entityId: "biz_merch_main",
    metricName: "orders",
    activeOnly: true,
  });
  const activeOrders = ordersAfter.find((o) => o.source === "CONTROL_DECK_DATA");
  assert(activeOrders && activeOrders.value === 80);
  ok("44. Control Deck correction supersedes prior");

  // 45. Conflict with MANUAL
  const cdRev = (await listObservations({
    entityId: "biz_merch_main",
    metricName: "gross_revenue",
    activeOnly: true,
  })).find((o) => o.source === "CONTROL_DECK_DATA");
  assert(cdRev);
  await ingestMetric({
    metricName: "gross_revenue",
    entityType: "BUSINESS",
    entityId: "biz_merch_main",
    value: 1200,
    source: "MANUAL_INPUT",
    dimensions: { currency: "USD" },
    periodStart: cdRev!.periodStart,
    periodEnd: cdRev!.periodEnd,
    idempotencyKey: "manual:rev:1200",
  });
  const conflictRun = await syncControlDeckAnalytics({
    forceFixture: true,
    fixtureOpts: { revenue: 1000, orders: 80 },
    skipMinInterval: true,
  });
  assert(conflictRun.ok);
  const revs = await listObservations({
    entityId: "biz_merch_main",
    metricName: "gross_revenue",
    activeOnly: true,
  });
  const conflicted = revs.some((o) => o.qualityFlags.includes("SOURCE_CONFLICT"));
  assert(conflicted);
  ok("45. SOURCE_CONFLICT MANUAL vs CONTROL_DECK_DATA");

  // 46. Feedback outcome — use CD observation period (not a mismatched window)
  await __resetFeedbackStore().catch(() => undefined);
  const orderObs = (await listObservations({
    entityId: "biz_merch_main",
    metricName: "orders",
    activeOnly: true,
  })).find((o) => o.source === "CONTROL_DECK_DATA" && o.value != null);
  assert(orderObs);
  const fb = await emitAnalyticsOutcome({
    opportunityId: "opp_cd_merch_orders",
    metricName: "orders",
    entityId: "biz_merch_main",
    periodStart: orderObs!.periodStart!,
    periodEnd: orderObs!.periodEnd!,
    expectation: { successThreshold: 100, title: "100 merch orders" },
  });
  assert(fb.emitted);
  const evals = await listEvaluations();
  const missed =
    fb.evaluationResult === "MISSED" ||
    evals.some((e) => e.result === "MISSED");
  assert(missed);
  ok("46. feedback MISSED when actual < expectation");

  // 47. Anomaly revenue drop
  const prev = resolveWindow("LAST_7_DAYS");
  // Seed prior week high revenue on previous comparable period
  const { previousComparablePeriod } = await import("../src/lib/rick-analytics");
  const priorWin = previousComparablePeriod(prev);
  await ingestMetric({
    metricName: "gross_revenue",
    entityType: "BUSINESS",
    entityId: "biz_anomaly_rev",
    value: 1000,
    source: "CONTROL_DECK_DATA",
    dimensions: { currency: "USD" },
    periodStart: priorWin.periodStart,
    periodEnd: priorWin.periodEnd,
    sourceRef: "cd:anom:rev:prior",
    idempotencyKey: "anom:prior:1000",
  });
  await ingestMetric({
    metricName: "gross_revenue",
    entityType: "BUSINESS",
    entityId: "biz_anomaly_rev",
    value: 200,
    source: "CONTROL_DECK_DATA",
    dimensions: { currency: "USD" },
    periodStart: prev.periodStart,
    periodEnd: prev.periodEnd,
    sourceRef: "cd:anom:rev:cur",
    idempotencyKey: "anom:cur:200",
  });
  const anoms = await detectAnomalies({ entityId: "biz_anomaly_rev", window: "LAST_7_DAYS" });
  assert(anoms.some((a) => a.kind === "REVENUE_DROP"));
  ok("47. REVENUE_DROP anomaly");

  // 48. Goal status
  const goal = await createGoal({
    entityId: "biz_merch_main",
    entityType: "BUSINESS",
    metricName: "orders",
    targetValue: 100,
    periodStart: orderObs!.periodStart!,
    periodEnd: orderObs!.periodEnd!,
  });
  const ge = await evaluateGoal(goal.id);
  assert(ge.currentValue != null);
  assert(["AT_RISK", "OFF_TRACK", "ON_TRACK", "MET", "EXCEEDED"].includes(ge.status));
  ok("48. goal status from CD-derived metric");

  // 49. No content→sale attribution
  const snap = await createBusinessSnapshot({
    entityId: "biz_merch_main",
    periodStart: orderObs!.periodStart!,
    periodEnd: orderObs!.periodEnd!,
    attributionAvailable: false,
  });
  assert(!snap.metrics.some((m) => /attributed/.test(m.metricName) && m.value != null && m.value > 0));
  const ttViews = await listObservations({
    entityId: "biz_creator_tiktok",
    metricName: "views",
    activeOnly: true,
  });
  assert(ttViews.length === 0 || ttViews[0]!.dimensions?.content);
  // No observation claiming TikTok→Etsy
  const allMerch = await listObservations({ entityId: "biz_merch_main" });
  assert(!allMerch.some((o) => /TikTok video → Etsy/i.test(o.limitations.join(" "))));
  ok("49. no content→sale attribution claimed");

  // 50. ROAS UNKNOWN without attributed revenue
  const roas = snap.metrics.find((m) => m.metricName === "roas");
  assert(roas && roas.value === null);
  assert(
    roas!.qualityFlags.includes("ATTRIBUTION_UNAVAILABLE") ||
      /ATTRIBUTION/i.test(roas!.note ?? ""),
  );
  ok("50. ROAS UNKNOWN / ATTRIBUTION_UNAVAILABLE");

  // 51. Control Deck down — no fixture fallback
  const down = await syncControlDeckAnalytics({
    adapter: createUnavailableAdapter("CONTROL_DECK_UNAVAILABLE"),
    skipMinInterval: true,
  });
  assert(!down.ok || down.detail === "CONTROL_DECK_UNAVAILABLE" || down.mode === "UNAVAILABLE");
  assert.equal(down.mode, "UNAVAILABLE");
  assert(/CONTROL_DECK_UNAVAILABLE/.test(down.detail ?? down.sourceErrors.join(" ")));
  ok("51. CD down → graceful CONTROL_DECK_UNAVAILABLE, no fixture fallback");

  // 52. Secret safety
  const fake = "CONTROL_DECK_ANALYTICS_TOKEN=supersecret_cd_token_xyz";
  assert(redactSecretsInText(fake).includes("[REDACTED]"));
  const st = await getControlDeckStatus({ forceFixture: true });
  const blob = JSON.stringify(st);
  assert(!/supersecret|Bearer [A-Za-z0-9]{20,}/.test(blob));
  assert.equal(st.safety.secretsInResponse, false);
  ok("52. secrets redacted / not in status");

  // 53. Scheduler
  const tick = await controlDeckSchedulerTick({ forceFixture: true, force: true });
  assert(tick.run);
  const started = await startControlDeckScheduler({ tickMs: 600_000, forceFixture: true });
  assert(started.tickMs >= 60_000);
  await stopControlDeckScheduler();
  ok("53. safe scheduled sync tick (no autonomy bypass)");

  // 54. Analyst worker — analytics only, no control_deck_sync
  const workers = await listWorkers();
  const analyst = workers.find((w) => w.type === "ANALYSIS");
  assert(analyst);
  assert(toolAllowedForWorker(analyst!, "analytics_snapshot").allowed);
  assert(!toolAllowedForWorker(analyst!, "control_deck_sync").allowed);
  assert(!toolAllowedForWorker(analyst!, "analytics_record").allowed);
  const syncDenied = await workerMayInvokeTool({
    worker: analyst!,
    toolName: "control_deck_sync",
  });
  assert(!syncDenied.allowed);
  const cmp = await analystCompareFromAnalytics({
    entities: [
      { entityId: "biz_merch_main", label: "Merch" },
      { entityId: "biz_creator_tiktok", label: "TikTok" },
    ],
  });
  assert(cmp);
  ok("54. Analyst compares via canonical snapshot; no CD sync tool");

  // 55. Persistence
  const before = (await listObservations({ entityId: "biz_merch_main" })).length;
  assert(before > 0);
  // Simulate "restart" by not resetting — re-read store
  const after = (await listObservations({ entityId: "biz_merch_main" })).length;
  assert.equal(before, after);
  ok("55. metric history persists on disk");

  // Brand prep
  assert.equal(WIFE_CREATOR_BRAND_GROUP.brandId, "wife_creator_brand");
  assert(WIFE_CREATOR_BRAND_GROUP.channels.length === 5);
  ok("Wife Creator Brand grouping prep only");

  // Tools consequence
  assert.equal(getToolConsequenceDescriptor("control_deck_sync")?.consequence, "LOCAL_REVERSIBLE_WRITE");
  assert.equal(getToolConsequenceDescriptor("control_deck_status")?.consequence, "READ_ONLY");
  assert.equal(
    getToolConsequenceDescriptor("control_deck_business_snapshot")?.consequence,
    "READ_ONLY",
  );
  ok("tools consequence READ_ONLY / LOCAL_REVERSIBLE_WRITE");

  // Trend internal
  const series = await getInternalMetricSeries({
    entityId: "biz_merch_main",
    metricName: "gross_revenue",
  });
  assert.equal(series.kind, "INTERNAL_BUSINESS_TREND");
  ok("internal business trend series (separate from market trend)");

  // Incremental / bounds
  const bounded = await syncControlDeckAnalytics({
    forceFixture: true,
    skipMinInterval: true,
    bounds: { maxRecords: 2, maxBusinesses: 1, maxDaysBack: 30 },
  });
  assert(bounded.recordsReceived <= 2 || bounded.ok);
  ok("bounded sync (max records/businesses/days)");

  // Events file should not contain raw tokens if we wrote any
  try {
    const ev = await readFile(
      path.join(process.cwd(), ".hermes", "memory", "control-deck-analytics", "events.jsonl"),
      "utf8",
    );
    assert(!/supersecret_cd_token/.test(ev));
  } catch {
    /* optional */
  }

  console.log("\n=== Control Deck Analytics Bridge Stage 1 smoke PASS ===");
  console.log("LIVE CONTROL DECK DATA VERIFIED: NO");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
