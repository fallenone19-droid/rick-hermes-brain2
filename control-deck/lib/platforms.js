/**
 * Platform connection center — Stage 2 live-read aware.
 */
import { getDb, settingGet } from "./db.js";
import { getAllConnectionHealth, ETSY_ADS_STATUS, liveVerifiedFlags } from "./connectors/index.js";
import { platformAcceptanceStatus, anyLiveVerified } from "./oauth-store.js";

export const PLATFORM_CATALOG = [
  { id: "Etsy", kind: "commerce", oauth: true },
  { id: "YouTube", kind: "content", oauth: true },
  { id: "TikTok", kind: "content", oauth: true },
  { id: "Facebook", kind: "content", oauth: true },
  { id: "KDP", kind: "publishing", oauth: false, importBased: true },
  { id: "Meta Ads", kind: "ads", oauth: true },
  { id: "TikTok Ads", kind: "ads", oauth: true },
  { id: "Google Ads", kind: "ads", oauth: true },
];

export async function listConnections() {
  const health = await getAllConnectionHealth();
  const byPlatform = new Map(health.platforms.map((p) => [p.platform, p]));
  const flags = liveVerifiedFlags();

  return PLATFORM_CATALOG.map((p) => {
    const h = byPlatform.get(p.id) || {};
    const acceptance =
      p.id === "YouTube" || p.id === "Facebook" || p.id === "TikTok" || p.id === "Etsy"
        ? platformAcceptanceStatus(p.id)
        : h.liveVerified || flags[p.id]
          ? "LIVE_VERIFIED"
          : h.liveConfigured
            ? "AUTH_REQUIRED"
            : "NOT_CONFIGURED";
    const liveVerified = acceptance === "LIVE_VERIFIED" || Boolean(h.liveVerified || flags[p.id]);
    return {
      id: p.id,
      kind: p.kind,
      status: h.status || "NOT_CONNECTED",
      dataMode: h.dataMode || "UNAVAILABLE",
      lastAttempt: h.lastAttempt || null,
      lastSuccess: h.lastSuccess || null,
      freshness: h.freshness || null,
      recordsReceived: h.recordsReceived || 0,
      recordsAccepted: h.recordsAccepted || 0,
      detail: h.detail || "",
      lastError: h.lastError || null,
      liveVerified,
      acceptanceStatus: acceptance,
      liveConfigured: Boolean(h.liveConfigured),
      oauthReady: Boolean(h.liveConfigured),
      importBased: Boolean(p.importBased),
      etsyAds:
        p.id === "Etsy" ? ETSY_ADS_STATUS : p.kind === "ads" && p.id.startsWith("Etsy") ? ETSY_ADS_STATUS : null,
    };
  });
}

export async function connectionSummary() {
  const list = await listConnections();
  return {
    connected: list.filter((c) => c.status === "CONNECTED").length,
    total: list.length,
    livePlatformDataVerified: anyLiveVerified() || list.some((c) => c.liveVerified),
    items: list,
    etsyAds: ETSY_ADS_STATUS,
  };
}

/** Sync compatibility for older callers */
export function listConnectionsSync() {
  const rows = getDb().prepare("SELECT * FROM platform_connections").all();
  const byPlatform = new Map(rows.map((r) => [r.platform, r]));
  return PLATFORM_CATALOG.map((p) => {
    const row = byPlatform.get(p.id);
    return {
      id: p.id,
      status: row?.status || "NOT_CONNECTED",
      dataMode: row?.data_mode || settingGet("data_mode", "SAMPLE"),
      liveVerified: Boolean(row?.live_verified),
      lastAttempt: row?.last_attempt || null,
      lastSuccess: row?.last_success || null,
      freshness: row?.freshness || null,
      detail: row?.detail || "",
      recordsReceived: row?.records_received || 0,
    };
  });
}
