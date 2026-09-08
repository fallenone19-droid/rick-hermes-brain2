/**
 * Stage 2.1 live acceptance runner — proves LIVE_VERIFIED or returns BLOCKED.
 * Never substitutes fixtures. Never logs secrets.
 */
import { applyOAuthEnvFromStore, platformAcceptanceStatus, markLiveVerified, anyLiveVerified, oauthConfigStatus } from "./oauth-store.js";
import { youtubeRefreshAccessToken } from "./oauth-youtube.js";
import { syncPlatform } from "./connectors/index.js";
import { listMetrics, healthPayload } from "./analytics-api.js";
import { getDb, settingGet, settingSet } from "./db.js";
import { redactSecretsInText } from "./security.js";

/**
 * Attempt live acceptance for one platform.
 * @returns {Promise<object>}
 */
export async function attemptLiveAcceptance(platform) {
  applyOAuthEnvFromStore();
  const pre = platformAcceptanceStatus(platform);
  if (pre === "NOT_CONFIGURED") {
    return {
      platform,
      status: "NOT_CONFIGURED",
      blocker: "MISSING_SECURE_CONFIGURATION",
      liveVerified: false,
    };
  }

  if (platform === "YouTube" && pre === "AUTH_REQUIRED") {
    // Try refresh if refresh token exists
    const refreshed = await youtubeRefreshAccessToken();
    if (!refreshed.ok) {
      return {
        platform,
        status: "AUTH_REQUIRED",
        blocker: refreshed.code || "AUTH_REQUIRED",
        liveVerified: false,
      };
    }
    applyOAuthEnvFromStore();
  }

  // Live sync — NEVER forceFixture
  const result = await syncPlatform(platform, {
    forceFixture: false,
    backfillDays: 7,
  });

  if (result.mode !== "LIVE") {
    return {
      platform,
      status: result.errors?.[0]?.code === "AUTH_REQUIRED" ? "AUTH_REQUIRED" : "ERROR",
      blocker: result.errors?.[0]?.code || "LIVE_SYNC_FAILED",
      message: redactSecretsInText(result.errors?.[0]?.message || ""),
      liveVerified: false,
      sync: summarizeSync(result),
    };
  }

  if ((result.recordsAccepted || 0) < 1 && (result.records || []).length < 1) {
    return {
      platform,
      status: "ERROR",
      blocker: "INVALID_RESPONSE",
      message: "LIVE mode but no records accepted",
      liveVerified: false,
      sync: summarizeSync(result),
    };
  }

  // Prove metrics API surfaces LIVE upstream
  const metrics = listMetrics({});
  const liveMetrics = metrics.filter(
    (m) =>
      m.upstream?.source === "LIVE_PLATFORM_DATA" &&
      (m.platform === platform ||
        (platform === "Facebook" && m.platform === "Facebook") ||
        String(m.sourceRef || "").toLowerCase().includes(platform.toLowerCase())),
  );

  // Contamination check in DB for this platform's latest source mode
  const contamination = getDb()
    .prepare(
      `SELECT COUNT(*) AS n FROM content_metrics WHERE platform = ? AND source IN ('FIXTURE','SAMPLE')
       AND retrieved_at > datetime('now', '-1 hour')`,
    )
    .get(platform)?.n;
  // Live rows must exist
  const liveRows = getDb()
    .prepare(
      `SELECT COUNT(*) AS n FROM content_metrics WHERE platform = ? AND source = 'LIVE'
       UNION ALL
       SELECT COUNT(*) FROM sales WHERE platform = ? AND source = 'LIVE'`,
    )
    .all(platform, platform);
  // simpler counts
  const liveContent = getDb()
    .prepare(`SELECT COUNT(*) AS n FROM content_metrics WHERE platform = ? AND source = 'LIVE'`)
    .get(platform).n;
  const liveSales = getDb()
    .prepare(`SELECT COUNT(*) AS n FROM sales WHERE platform = ? AND source = 'LIVE'`)
    .get(platform).n;

  if (liveContent + liveSales < 1) {
    return {
      platform,
      status: "ERROR",
      blocker: "LIVE_SYNC_FAILED",
      message: "No LIVE-labeled source rows persisted",
      liveVerified: false,
      sync: summarizeSync(result),
    };
  }

  const evidence = {
    platform,
    providerResponseVerified: true,
    recordsReceived: result.recordsReceived,
    recordsAccepted: result.recordsAccepted,
    recordsDuplicate: result.recordsDuplicate,
    liveContentRows: liveContent,
    liveSalesRows: liveSales,
    liveMetricsInApi: liveMetrics.length,
    fixtureContaminationRecent: contamination || 0,
    retrievedAt: result.completedAt,
    periodHint: "7d",
  };

  markLiveVerified(platform, evidence);
  return {
    platform,
    status: "LIVE_VERIFIED",
    liveVerified: true,
    evidence,
    sync: summarizeSync(result),
    sampleMetric: liveMetrics[0]
      ? {
          metricName: liveMetrics[0].metricName,
          platform: liveMetrics[0].platform,
          upstream: liveMetrics[0].upstream?.source,
          periodStart: liveMetrics[0].periodStart,
          periodEnd: liveMetrics[0].periodEnd,
          valueIsNull: liveMetrics[0].value == null,
        }
      : null,
  };
}

function summarizeSync(result) {
  return {
    mode: result.mode,
    recordsReceived: result.recordsReceived,
    recordsAccepted: result.recordsAccepted,
    recordsRejected: result.recordsRejected,
    recordsDuplicate: result.recordsDuplicate,
    errorCodes: (result.errors || []).map((e) => e.code),
  };
}

export async function runLiveAcceptanceSweep() {
  applyOAuthEnvFromStore();
  const platforms = ["YouTube", "Facebook", "TikTok", "Etsy"];
  const results = {};
  for (const p of platforms) {
    results[p] = await attemptLiveAcceptance(p);
  }
  const any = Object.values(results).some((r) => r.liveVerified);
  const health = healthPayload();
  return {
    overall: any ? "PASS" : "BLOCKED",
    blocker: any ? null : "LIVE CREDENTIALS / OAUTH SETUP REQUIRED",
    results,
    configPresence: oauthConfigStatus(),
    healthLiveFlag: /live_platform_data_verified=YES/.test(health.detail || ""),
    anyLiveVerified: anyLiveVerified(),
  };
}
