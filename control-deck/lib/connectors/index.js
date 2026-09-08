/**
 * Connector registry + orchestrated READ-ONLY sync.
 * No fixture fallback on live failure.
 */
import { createYouTubeConnector } from "./youtube.js";
import { createMetaConnector } from "./meta.js";
import { createTikTokConnector } from "./tiktok.js";
import { createEtsyConnector, ETSY_ADS_STATUS } from "./etsy.js";
import { createKdpConnector } from "./kdp.js";
import {
  createMetaAdsConnector,
  createTikTokAdsConnector,
  createGoogleAdsConnector,
} from "./ads.js";
import { persistSyncResult, updateConnectionRow } from "./persist.js";
import { clampBackfillDays } from "./types.js";
import { getDb, insertSystemEvent, settingSet, settingGet } from "../db.js";
import { redactSecretsInText, randomSecret } from "../security.js";

function recordConnectorSyncRun(kind, result) {
  const id = `sync_${Date.now().toString(36)}_${randomSecret(4)}`;
  getDb()
    .prepare(
      `INSERT INTO sync_runs
        (id, kind, started_at, finished_at, ok, records_received, records_written, records_rejected, errors, duration_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      kind,
      result.startedAt,
      result.finishedAt,
      result.ok ? 1 : 0,
      result.recordsReceived || 0,
      result.recordsWritten || 0,
      result.recordsRejected || 0,
      JSON.stringify(result.errors || []),
      result.durationMs || 0,
    );
  return id;
}
const connectors = {
  YouTube: createYouTubeConnector,
  Facebook: createMetaConnector,
  TikTok: createTikTokConnector,
  Etsy: createEtsyConnector,
  KDP: createKdpConnector,
  "Meta Ads": createMetaAdsConnector,
  "TikTok Ads": createTikTokAdsConnector,
  "Google Ads": createGoogleAdsConnector,
};

export function listConnectorPlatforms() {
  return Object.keys(connectors);
}

export function getConnector(platform) {
  const factory = connectors[platform];
  if (!factory) return null;
  return factory();
}

export async function getAllConnectionHealth() {
  const out = [];
  for (const platform of listConnectorPlatforms()) {
    const c = getConnector(platform);
    const status = await c.getConnectionStatus();
    const row = getDb()
      .prepare("SELECT * FROM platform_connections WHERE platform = ?")
      .get(platform);
    const acceptanceVerified = settingGet(`live_acceptance_verified_${platform}`) === "1";
    const liveSyncOk =
      row?.data_mode === "LIVE" && Number(row?.records_accepted || 0) > 0;
    const detail = acceptanceVerified
      ? "LIVE VERIFIED (provider + Rick)"
      : liveSyncOk
        ? row?.detail || "LIVE sync ok — pending Rick verification"
        : status.detail;
    out.push({
      platform,
      status: liveSyncOk || acceptanceVerified ? "CONNECTED" : status.status,
      detail,
      liveConfigured: status.liveConfigured,
      liveVerified: acceptanceVerified,
      dataMode: row?.data_mode || (status.liveConfigured ? "UNAVAILABLE" : "UNAVAILABLE"),
      lastAttempt: row?.last_attempt || null,
      lastSuccess: row?.last_success || null,
      freshness: row?.freshness || null,
      recordsReceived: row?.records_received || 0,
      recordsAccepted: row?.records_accepted || 0,
      lastError: row?.last_error || null,
      lastErrorCode: row?.last_error_code || null,
    });
  }
  return {
    platforms: out,
    etsyAds: ETSY_ADS_STATUS,
    anyLiveVerified: out.some((p) => p.liveVerified),
    globalLivePlatformDataVerified: out.some((p) => p.liveVerified),
  };
}

/**
 * Sync one platform. forceFixture for tests only.
 * Live failure → LIVE_SYNC_FAILED / UNAVAILABLE — never substitutes fixture.
 */
export async function syncPlatform(platform, input = {}) {
  const c = getConnector(platform);
  if (!c) {
    return {
      platform,
      mode: "UNAVAILABLE",
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      recordsReceived: 0,
      recordsAccepted: 0,
      recordsRejected: 0,
      recordsDuplicate: 0,
      errors: [{ code: "UNSUPPORTED", message: `Unknown platform ${platform}` }],
    };
  }

  const startedAt = new Date().toISOString();
  updateConnectionRow(platform, {
    last_attempt: startedAt,
    status: "CONNECTED",
  });

  let result;
  try {
    const req = {
      ...input,
      backfillDays: clampBackfillDays(input.backfillDays || 30),
    };
    if (c.syncSales && (platform === "Etsy" || platform === "KDP")) {
      result = await c.syncSales(req);
    } else if (c.syncAds && String(platform).includes("Ads")) {
      result = await c.syncAds(req);
    } else if (c.syncContent) {
      result = await c.syncContent(req);
    } else {
      result = await c.syncMetrics(req);
    }
  } catch (e) {
    result = {
      platform,
      mode: "UNAVAILABLE",
      startedAt,
      completedAt: new Date().toISOString(),
      recordsReceived: 0,
      recordsAccepted: 0,
      recordsRejected: 0,
      recordsDuplicate: 0,
      errors: [
        {
          code: "LIVE_SYNC_FAILED",
          message: redactSecretsInText(e.message || "LIVE_SYNC_FAILED"),
        },
      ],
      records: [],
    };
  }

  // Persist only when we have records; never invent fixture on live fail
  let persisted = result;
  if ((result.records || []).length) {
    persisted = persistSyncResult(result, { businessId: input.businessId });
  }

  const err0 = (persisted.errors || [])[0];
  const liveOk = persisted.mode === "LIVE" && (persisted.errors || []).length === 0;
  const status =
    err0?.code === "RATE_LIMITED"
      ? "RATE_LIMITED"
      : err0?.code === "TOKEN_EXPIRED"
        ? "TOKEN_EXPIRED"
        : err0?.code === "AUTH_REQUIRED"
          ? "AUTH_REQUIRED"
          : err0?.code === "UNSUPPORTED" && platform === "KDP"
            ? "NOT_SUPPORTED"
            : liveOk || persisted.mode === "FIXTURE" || persisted.mode === "IMPORT"
              ? "CONNECTED"
              : err0
                ? "ERROR"
                : "NOT_CONNECTED";

  updateConnectionRow(platform, {
    status,
    data_mode: persisted.mode,
    last_attempt: startedAt,
    last_success: liveOk || persisted.mode === "FIXTURE" || persisted.mode === "IMPORT"
      ? persisted.completedAt
      : null,
    freshness: liveOk || persisted.mode === "FIXTURE" || persisted.mode === "IMPORT" ? "fresh" : null,
    last_error: err0 ? redactSecretsInText(err0.message).slice(0, 300) : null,
    last_error_code: err0?.code || null,
    records_received: persisted.recordsReceived || 0,
    records_accepted: persisted.recordsAccepted || 0,
    records_rejected: persisted.recordsRejected || 0,
    records_duplicate: persisted.recordsDuplicate || 0,
    // Connector live_ok ≠ Stage 2.1 LIVE_VERIFIED (requires Rick bridge proof)
    live_verified: 0,
    cursor: persisted.cursor || null,
    detail: liveOk
      ? "LIVE sync ok — pending Rick verification"
      : persisted.mode === "FIXTURE"
        ? "FIXTURE sync"
        : persisted.mode === "IMPORT"
          ? "IMPORT sync"
          : err0?.message || status,
  });

  recordConnectorSyncRun(`connector:${platform}`, {
    startedAt,
    finishedAt: persisted.completedAt,
    ok: !err0 || persisted.mode === "FIXTURE" || persisted.mode === "IMPORT",
    recordsReceived: persisted.recordsReceived || 0,
    recordsWritten: persisted.recordsAccepted || 0,
    recordsRejected: persisted.recordsRejected || 0,
    errors: (persisted.errors || []).map((e) => redactSecretsInText(e.message)),
    durationMs: Date.parse(persisted.completedAt) - Date.parse(startedAt) || 0,
  });

  insertSystemEvent(
    "CONNECTOR_SYNC",
    redactSecretsInText(
      `${platform} mode=${persisted.mode} recv=${persisted.recordsReceived} acc=${persisted.recordsAccepted}`,
    ),
  );

  if (liveOk) {
    settingSet(`live_sync_ok_${platform}`, "1");
    // Never promote to LIVE_VERIFIED here — acceptance runner + Rick proof only
    settingSet(`live_acceptance_verified_${platform}`, "0");
    settingSet(`live_verified_${platform}`, "0");
  }

  return persisted;
}

export async function syncAllConnectors(input = {}) {
  const results = [];
  for (const platform of listConnectorPlatforms()) {
    // Skip ads sub-platforms when forceFixture bulk unless asked
    results.push(await syncPlatform(platform, input));
  }
  settingSet("connectors_last_sync_at", new Date().toISOString());
  return results;
}

export function liveVerifiedFlags() {
  // Full LIVE_VERIFIED only after acceptance + Rick bridge (live_acceptance_verified_*)
  const yt = settingGet("live_acceptance_verified_YouTube") === "1";
  const fb = settingGet("live_acceptance_verified_Facebook") === "1";
  const tt = settingGet("live_acceptance_verified_TikTok") === "1";
  const etsy = settingGet("live_acceptance_verified_Etsy") === "1";
  return {
    YouTube: yt,
    Facebook: fb,
    Meta: fb,
    TikTok: tt,
    Etsy: etsy,
    KDP: false, // import never LIVE
    global: yt || fb || tt || etsy || settingGet("any_live_platform_verified") === "1",
  };
}

export { ETSY_ADS_STATUS };
