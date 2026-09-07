/**
 * Control Deck → Analytics Engine sync pipeline.
 * READ-ONLY fetch. No publish/spend. No fixture fallback on live failure.
 */
import { redactSecretsInText } from "@/lib/rick-cyber/redact";
import {
  createBusinessSnapshot,
  ingestMetric,
  listObservations,
} from "@/lib/rick-analytics";
import { resolveAdapter } from "./adapter";
import { appendControlDeckEvent } from "./events";
import { newCdId } from "./ids";
import { mapControlDeckMetricName, toRickEntityId } from "./mapping";
import {
  appendSyncRun,
  getLastSyncedAt,
  getLatestSyncRun,
  loadSyncBounds,
  setLastSyncedAt,
} from "./persistence";
import type {
  ControlDeckAnalyticsAdapter,
  ControlDeckBusiness,
  SyncBounds,
  SyncRunStatus,
} from "./types";
import { DEFAULT_SYNC_BOUNDS } from "./types";

export type SyncOptions = {
  /** Explicit fixture for smoke — NEVER used as live failure fallback */
  forceFixture?: boolean;
  fixtureOpts?: {
    disconnectedPlatforms?: Array<"Etsy" | "TikTok" | "YouTube" | "Facebook" | "KDP">;
    revenue?: number;
    orders?: number;
    correctedOrders?: number;
  };
  adapter?: ControlDeckAnalyticsAdapter;
  bounds?: Partial<SyncBounds>;
  /** Override incremental cursor */
  since?: string | null;
  /** Force full bounded backfill ignoring lastSyncedAt */
  backfillDays?: number;
  skipMinInterval?: boolean;
};

function periodForDays(days: number): { periodStart: string; periodEnd: string } {
  // Day-stable windows so repeated syncs share the same period keys
  const end = new Date();
  end.setUTCHours(23, 59, 59, 999);
  const start = new Date(end.getTime() - days * 86400000);
  start.setUTCHours(0, 0, 0, 0);
  return { periodStart: start.toISOString(), periodEnd: end.toISOString() };
}

async function findPriorBySourceRef(sourceRef: string) {
  const all = await listObservations({});
  return all.find(
    (o) => o.sourceRef === sourceRef && o.status === "ACTIVE" && o.source === "CONTROL_DECK_DATA",
  );
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Bounded Control Deck sync → canonical Analytics ingest.
 */
export async function syncControlDeckAnalytics(
  opts: SyncOptions = {},
): Promise<SyncRunStatus> {
  const bounds: SyncBounds = { ...DEFAULT_SYNC_BOUNDS, ...(await loadSyncBounds()), ...opts.bounds };
  const startedAt = new Date().toISOString();
  const run: SyncRunStatus = {
    id: newCdId("cdsync"),
    startedAt,
    lastAttempt: startedAt,
    recordsReceived: 0,
    recordsIngested: 0,
    recordsRejected: 0,
    recordsDuplicate: 0,
    sourceErrors: [],
    mode: "UNAVAILABLE",
    ok: false,
  };

  // Cadence guard — no runaway polling
  if (!opts.skipMinInterval) {
    const latest = await getLatestSyncRun();
    if (latest?.lastSuccess) {
      const elapsed = Date.now() - new Date(latest.lastSuccess).getTime();
      if (elapsed < bounds.minIntervalMs) {
        run.detail = `SKIPPED_MIN_INTERVAL (${elapsed}ms < ${bounds.minIntervalMs}ms)`;
        run.completedAt = new Date().toISOString();
        run.ok = true;
        run.mode = latest.mode;
        await appendSyncRun(run);
        return run;
      }
    }
  }

  await appendControlDeckEvent({
    type: "CONTROL_DECK_SYNC_STARTED",
    at: startedAt,
    mode: opts.forceFixture ? "FIXTURE" : opts.adapter?.mode ?? "LIVE_OR_UNAVAILABLE",
  });

  const adapter =
    opts.adapter ??
    resolveAdapter({
      forceFixture: opts.forceFixture,
      fixtureOpts: opts.fixtureOpts,
    });
  run.mode = adapter.mode;

  let businesses: ControlDeckBusiness[] = [];
  let retries = 0;
  while (retries <= bounds.maxRetries) {
    try {
      businesses = await adapter.getBusinesses();
      break;
    } catch (e) {
      const msg = redactSecretsInText(e instanceof Error ? e.message : String(e));
      retries += 1;
      if (retries > bounds.maxRetries) {
        run.sourceErrors.push(msg);
        run.detail = "CONTROL_DECK_UNAVAILABLE";
        run.completedAt = new Date().toISOString();
        await appendControlDeckEvent({
          type: "CONTROL_DECK_UNAVAILABLE",
          at: run.completedAt,
          detail: msg.slice(0, 200),
        });
        await appendSyncRun(run);
        return run;
      }
      await sleep(50 * retries);
    }
  }

  businesses = businesses.slice(0, bounds.maxBusinesses);
  const days = Math.min(
    opts.backfillDays ?? bounds.maxDaysBack,
    bounds.maxDaysBack,
  );
  const { periodStart, periodEnd } = periodForDays(days);
  const since =
    opts.since === null
      ? undefined
      : opts.since ?? (await getLastSyncedAt()) ?? undefined;

  let health;
  try {
    health = await adapter.getConnectionHealth();
  } catch (e) {
    health = {
      overall: "UNAVAILABLE" as const,
      platforms: [],
      mode: adapter.mode,
      detail: redactSecretsInText(e instanceof Error ? e.message : String(e)),
    };
  }

  // Disconnected platforms → UNKNOWN placeholders (not zero)
  for (const ph of health.platforms) {
    if (ph.status === "NOT_CONNECTED" || ph.status === "AUTH_REQUIRED") {
      const biz = businesses.find((b) => b.platforms.includes(ph.platform));
      if (!biz) continue;
      const entityId = toRickEntityId(biz.id, biz.rickEntityId);
      const placeholderMetrics =
        ph.platform === "YouTube" || ph.platform === "TikTok"
          ? ["views", "watch_time"]
          : ["gross_revenue", "orders"];
      for (const metricName of placeholderMetrics) {
        const sourceRef = `cd:unknown:${ph.platform}:${metricName}:${periodStart.slice(0, 10)}`;
        const res = await ingestMetric({
          metricName,
          entityType: "BUSINESS",
          entityId,
          unknown: true,
          source: "CONTROL_DECK_DATA",
          sourceRef,
          periodStart,
          periodEnd,
          dimensions: { platform: ph.platform },
          limitations: [
            `Platform ${ph.platform} status=${ph.status}`,
            "UNKNOWN — not confirmed zero",
            `upstream.status=${ph.status}`,
          ],
          idempotencyKey: `cd|unk|${sourceRef}`,
        });
        if (res.ok) {
          if (res.duplicate) run.recordsDuplicate += 1;
          else run.recordsIngested += 1;
        }
      }
    }
  }

  try {
    const metrics = await adapter.getMetrics({
      periodStart,
      periodEnd,
      since,
      limit: bounds.maxRecords,
    });
    run.recordsReceived = metrics.length;

    for (const row of metrics.slice(0, bounds.maxRecords)) {
      const mapped = mapControlDeckMetricName(row.metricName);
      if (!mapped.ok) {
        run.recordsRejected += 1;
        run.sourceErrors.push(mapped.reason);
        continue;
      }

      const biz = businesses.find((b) => b.id === row.businessId);
      const entityId = toRickEntityId(row.businessId, biz?.rickEntityId);

      // Schema validation: null = UNKNOWN; number including 0 = confirmed
      if (row.value !== null && !Number.isFinite(row.value)) {
        run.recordsRejected += 1;
        run.sourceErrors.push(`Invalid value for ${row.sourceRef}`);
        continue;
      }

      const prior = await findPriorBySourceRef(row.sourceRef);
      // Same sourceRef + same value → idempotent skip (stable source IDs)
      if (
        prior &&
        prior.value === row.value &&
        (prior.periodStart ?? "") === (row.periodStart ?? "") &&
        (prior.periodEnd ?? "") === (row.periodEnd ?? "")
      ) {
        run.recordsDuplicate += 1;
        continue;
      }
      const correctsId =
        prior && prior.value !== row.value ? prior.id : undefined;

      const limitations = [
        `Rick source=CONTROL_DECK_DATA`,
        `upstream.source=${row.upstream.source}`,
        row.upstream.platform
          ? `upstream.platform=${row.upstream.platform}`
          : undefined,
        row.upstream.retrievedAt
          ? `upstream.retrievedAt=${row.upstream.retrievedAt}`
          : undefined,
        row.upstream.recordId
          ? `upstream.recordId=${row.upstream.recordId}`
          : undefined,
        `controlDeck.sourceRef=${row.sourceRef}`,
        // Future attribution fields prepared — no claim
        row.contentId ? `contentRef=${row.contentId} (no attribution claimed)` : undefined,
        row.productId ? `productRef=${row.productId}` : undefined,
        row.campaignId ? `campaignRef=${row.campaignId}` : undefined,
      ].filter(Boolean) as string[];

      const res = await ingestMetric({
        metricName: mapped.metricName,
        entityType: "BUSINESS",
        entityId,
        value: row.value,
        unknown: row.value === null,
        source: "CONTROL_DECK_DATA",
        sourceRef: row.sourceRef,
        periodStart: row.periodStart,
        periodEnd: row.periodEnd,
        unit: row.unit,
        quality:
          row.upstream.source === "LIVE_PLATFORM_DATA" ? "VERIFIED" : "REPORTED",
        limitations,
        dimensions: {
          platform: row.platform,
          channel: row.platform,
          product: row.productId,
          campaign: row.campaignId,
          content: row.contentId,
          currency: row.currency,
        },
        correctsId,
        // Include value so corrections (same sourceRef, new value) are not blocked
        idempotencyKey: [
          "CONTROL_DECK_DATA",
          row.sourceRef,
          mapped.metricName,
          entityId,
          row.value === null ? "UNKNOWN" : String(row.value),
        ].join("|"),
      });

      if (!res.ok) {
        run.recordsRejected += 1;
        run.sourceErrors.push(res.error);
        continue;
      }
      if (res.duplicate) run.recordsDuplicate += 1;
      else {
        run.recordsIngested += 1;
        if (res.observation.qualityFlags.includes("SOURCE_CONFLICT")) {
          await appendControlDeckEvent({
            type: "CONTROL_DECK_SOURCE_CONFLICT",
            at: new Date().toISOString(),
            metricKey: mapped.metricName,
            entityId,
          });
        }
      }
    }

    // Snapshots for synced businesses (canonical Analytics — not CD logic)
    for (const biz of businesses) {
      const entityId = toRickEntityId(biz.id, biz.rickEntityId);
      await createBusinessSnapshot({
        entityId,
        periodStart,
        periodEnd,
        attributionAvailable: false,
      }).catch(() => undefined);
    }

    run.ok = true;
    run.lastSuccess = new Date().toISOString();
    run.detail =
      adapter.mode === "FIXTURE"
        ? "FIXTURE sync — LIVE CONTROL DECK DATA NOT VERIFIED"
        : "LIVE sync completed";
    await setLastSyncedAt(run.lastSuccess);
  } catch (e) {
    const msg = redactSecretsInText(e instanceof Error ? e.message : String(e));
    run.sourceErrors.push(msg);
    run.detail = "CONTROL_DECK_UNAVAILABLE";
    run.ok = false;
    await appendControlDeckEvent({
      type: "CONTROL_DECK_UNAVAILABLE",
      at: new Date().toISOString(),
      detail: msg.slice(0, 200),
    });
  }

  run.completedAt = new Date().toISOString();
  await appendSyncRun(run);
  await appendControlDeckEvent({
    type: "CONTROL_DECK_SYNC_COMPLETED",
    at: run.completedAt,
    runId: run.id,
    recordsIngested: run.recordsIngested,
    status: run.ok ? "OK" : "FAIL",
  });
  return run;
}
