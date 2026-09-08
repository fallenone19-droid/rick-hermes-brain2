/**
 * Stage 2.1 live acceptance runner — proves LIVE_VERIFIED or returns BLOCKED.
 * LIVE_VERIFIED requires real provider sync + persistence + Rick bridge proof.
 * Never substitutes fixtures. Never logs secrets.
 */
import {
  applyOAuthEnvFromStore,
  platformAcceptanceStatus,
  markLiveVerified,
  markLiveConnected,
  clearLiveVerified,
  anyLiveVerified,
  oauthConfigStatus,
} from "./oauth-store.js";
import { youtubeRefreshAccessToken } from "./oauth-youtube.js";
import { syncPlatform } from "./connectors/index.js";
import { listMetrics, healthPayload } from "./analytics-api.js";
import { getDb, settingGet, settingSet } from "./db.js";
import { redactSecretsInText } from "./security.js";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CD_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const RICK_ROOT = path.resolve(CD_ROOT, "..");

/**
 * Attempt live acceptance for one platform.
 * @returns {Promise<object>}
 */
export async function attemptLiveAcceptance(platform) {
  applyOAuthEnvFromStore();
  clearLiveVerified(platform);

  const pre = platformAcceptanceStatus(platform);
  if (pre === "NOT_CONFIGURED") {
    return {
      platform,
      status: "NOT_CONFIGURED",
      blocker: "MISSING_SECURE_CONFIGURATION",
      liveVerified: false,
    };
  }

  if (platform === "YouTube" && (pre === "AUTH_REQUIRED" || pre === "LIVE_CONNECTED")) {
    // Refresh if needed before live call
    if (!process.env.YOUTUBE_ACCESS_TOKEN && !process.env.GOOGLE_ACCESS_TOKEN) {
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
  }

  if (platform === "TikTok" && (pre === "AUTH_REQUIRED" || pre === "LIVE_CONNECTED")) {
    if (!process.env.TIKTOK_ACCESS_TOKEN) {
      const { tiktokRefreshAccessToken } = await import("./oauth-tiktok.js");
      const refreshed = await tiktokRefreshAccessToken();
      if (!refreshed.ok && pre === "AUTH_REQUIRED") {
        return {
          platform,
          status: "AUTH_REQUIRED",
          blocker: refreshed.code || "AUTH_REQUIRED",
          liveVerified: false,
        };
      }
      applyOAuthEnvFromStore();
    }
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

  // Keep period window current so analytics API includes today's LIVE rows
  settingSet("period_end_default", new Date().toISOString().slice(0, 10));

  const metrics = listMetrics({});
  const liveMetrics = metrics.filter(
    (m) =>
      m.upstream?.source === "LIVE_PLATFORM_DATA" &&
      (m.platform === platform ||
        (platform === "Facebook" && m.platform === "Facebook") ||
        String(m.sourceRef || "").toLowerCase().includes(platform.toLowerCase())),
  );

  if (liveMetrics.length < 1) {
    markLiveConnected(platform, {
      providerResponseVerified: true,
      recordsAccepted: result.recordsAccepted,
      blocker: "ANALYTICS_API_LIVE_EMPTY",
    });
    return {
      platform,
      status: "LIVE_CONNECTED",
      blocker: "ANALYTICS_API_LIVE_EMPTY",
      message: "LIVE rows persisted but analytics API exposed no LIVE_PLATFORM_DATA metrics",
      liveVerified: false,
      sync: summarizeSync(result),
    };
  }

  const contamination = getDb()
    .prepare(
      `SELECT COUNT(*) AS n FROM content_metrics WHERE platform = ? AND source IN ('FIXTURE','SAMPLE')
       AND retrieved_at > datetime('now', '-1 hour')`,
    )
    .get(platform)?.n;

  markLiveConnected(platform, {
    providerResponseVerified: true,
    recordsReceived: result.recordsReceived,
    recordsAccepted: result.recordsAccepted,
    liveMetricsInApi: liveMetrics.length,
  });

  // Rick bridge proof (required for LIVE_VERIFIED)
  const rick = proveRickBridge(platform, liveMetrics);
  if (!rick.ok) {
    return {
      platform,
      status: "LIVE_CONNECTED",
      blocker: rick.blocker || "RICK_BRIDGE_INCOMPLETE",
      message: rick.message || "Rick bridge / analytics proof incomplete",
      liveVerified: false,
      sync: summarizeSync(result),
      rick,
      sampleMetric: summarizeMetric(liveMetrics[0]),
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
    providerEndpointClass: platform === "TikTok" ? "open.tiktokapis.com/v2/user/info" : platform === "YouTube" ? "youtube/v3/channels" : "provider",
    rickBridgeVerified: true,
    rickObservations: rick.observations,
    rickSnapshots: rick.snapshots,
    analystReadOk: rick.analystOk,
    sampleMetric: summarizeMetric(liveMetrics[0]),
  };

  markLiveVerified(platform, evidence);
  getDb()
    .prepare(
      `UPDATE platform_connections SET live_verified = 1, detail = ? WHERE platform = ?`,
    )
    .run("LIVE VERIFIED (provider + Rick)", platform);

  return {
    platform,
    status: "LIVE_VERIFIED",
    liveVerified: true,
    evidence,
    sync: summarizeSync(result),
    rick,
    sampleMetric: summarizeMetric(liveMetrics[0]),
  };
}

function summarizeMetric(m) {
  if (!m) return null;
  return {
    metricName: m.metricName,
    platform: m.platform,
    upstream: m.upstream?.source,
    periodStart: m.periodStart,
    periodEnd: m.periodEnd,
    valueIsNull: m.value == null,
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

/**
 * Invoke Rick Control Deck analytics sync + analyst snapshot read.
 * Secrets passed via env to child only; never printed.
 */
function proveRickBridge(platform, liveMetrics) {
  const token = settingGet("analytics_bearer_token") || process.env.CONTROL_DECK_ANALYTICS_TOKEN || "";
  if (!token) {
    return { ok: false, blocker: "MISSING_ANALYTICS_TOKEN", message: "Control Deck analytics token missing" };
  }
  const baseUrl = process.env.CONTROL_DECK_ANALYTICS_URL || `http://127.0.0.1:${process.env.PORT || 3849}`;
  const mappedEntity =
    liveMetrics[0]?.businessId === "biz_wife_creator"
      ? "cd_biz_wife_creator"
      : liveMetrics[0]?.businessId
        ? `cd_biz_${liveMetrics[0].businessId}`
        : "cd_biz_wife_creator";
  const scriptPath = path.join(RICK_ROOT, "scripts", "control-deck-live-rick-bridge-proof.ts");
  const res = spawnSync("npx", ["tsx", scriptPath], {
    cwd: RICK_ROOT,
    encoding: "utf8",
    env: {
      ...process.env,
      CONTROL_DECK_ANALYTICS_URL: baseUrl,
      CONTROL_DECK_ANALYTICS_TOKEN: token,
      LIVE_PROOF_PLATFORM: platform,
      LIVE_PROOF_ENTITY_ID: mappedEntity,
    },
    maxBuffer: 10 * 1024 * 1024,
  });
  const stdout = res.stdout || "";
  const line = stdout.trim().split("\n").filter(Boolean).pop();
  if (res.status !== 0 || !line) {
    return {
      ok: false,
      blocker: "RICK_BRIDGE_INVOKE_FAILED",
      message: redactSecretsInText((res.stderr || stdout || "invoke failed").slice(0, 300)),
    };
  }
  try {
    const parsed = JSON.parse(line);
    return {
      ok: Boolean(parsed.ok),
      blocker: parsed.blocker || null,
      message: parsed.blocker || null,
      observations: parsed.observations || 0,
      snapshots: parsed.snapshots || 0,
      analystOk: Boolean(parsed.analystOk),
      observationSample: parsed.observationSample,
      snapshotSample: parsed.snapshotSample,
      recordsIngested: parsed.recordsIngested,
      mode: parsed.mode,
    };
  } catch {
    return { ok: false, blocker: "RICK_BRIDGE_PARSE_FAILED", message: "Invalid Rick bridge output" };
  }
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
