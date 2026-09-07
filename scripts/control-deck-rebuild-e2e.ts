/**
 * Live E2E: Control Deck (running) → Rick analytics bridge → ingest.
 * Usage: CONTROL_DECK_ANALYTICS_URL=... CONTROL_DECK_ANALYTICS_TOKEN=... npx tsx scripts/control-deck-rebuild-e2e.ts
 */
import {
  __resetAnalyticsEvents,
  __resetAnalyticsStore,
  listObservations,
  listSnapshots,
} from "../src/lib/rick-analytics";
import {
  __resetControlDeckAnalyticsStore,
  resolveAdapter,
  syncControlDeckAnalytics,
} from "../src/lib/rick-control-deck-analytics";

async function main() {
  const url = process.env.CONTROL_DECK_ANALYTICS_URL;
  const token = process.env.CONTROL_DECK_ANALYTICS_TOKEN;
  if (!url || !token) {
    console.error("Need CONTROL_DECK_ANALYTICS_URL and CONTROL_DECK_ANALYTICS_TOKEN");
    process.exit(1);
  }

  await __resetAnalyticsStore();
  await __resetAnalyticsEvents();
  await __resetControlDeckAnalyticsStore();

  const adapter = resolveAdapter({});
  console.log("adapter.mode", adapter.mode);
  if (adapter.mode !== "LIVE") {
    console.error("Expected LIVE adapter when URL set");
    process.exit(1);
  }

  const businesses = await adapter.getBusinesses();
  console.log(
    "businesses",
    businesses.length,
    businesses.map((b) => b.id),
  );
  const health = await adapter.getConnectionHealth();
  console.log("health", health.overall, health.mode, health.detail);

  const run = await syncControlDeckAnalytics({
    skipMinInterval: true,
    backfillDays: 30,
  });
  console.log(
    JSON.stringify(
      {
        ok: run.ok,
        mode: run.mode,
        received: run.recordsReceived,
        ingested: run.recordsIngested,
        rejected: run.recordsRejected,
        duplicate: run.recordsDuplicate,
        detail: run.detail,
        errors: (run.sourceErrors || []).slice(0, 10),
      },
      null,
      2,
    ),
  );

  const obs = (await listObservations({ activeOnly: true })).filter(
    (o) => o.source === "CONTROL_DECK_DATA",
  );
  console.log("cd_observations", obs.length);
  console.log(
    "sample",
    obs.slice(0, 5).map((o) => ({
      m: o.metricName,
      v: o.value,
      ref: o.sourceRef,
    })),
  );
  const snaps = await listSnapshots();
  console.log("snapshots", snaps.length);

  // Honesty: no LIVE_PLATFORM_DATA upstream from SAMPLE/FIXTURE CD
  const liveClaim = obs.filter((o) =>
    (o.limitations || []).some((l) => /upstream\.source=LIVE_PLATFORM_DATA/.test(l)),
  );
  console.log("upstream_live_claims", liveClaim.length);

  if (!run.ok || run.recordsIngested < 1) {
    console.error("RICK_BRIDGE_E2E: FAIL");
    process.exit(1);
  }
  console.log("RICK_BRIDGE_E2E: PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
