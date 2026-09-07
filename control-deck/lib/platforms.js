/**
 * Platform connection framework — fixture adapters only in Stage 1.
 * No live platform writes. Do not fake unsupported APIs.
 */
import { getDb, settingGet } from "./db.js";

export const PLATFORM_CATALOG = [
  { id: "Etsy", kind: "commerce", oauth: true, stage1: "fixture" },
  { id: "YouTube", kind: "content", oauth: true, stage1: "fixture" },
  { id: "TikTok", kind: "content", oauth: true, stage1: "fixture" },
  { id: "Facebook", kind: "content", oauth: true, stage1: "fixture" },
  { id: "KDP", kind: "publishing", oauth: false, stage1: "import" },
  { id: "Meta Ads", kind: "ads", oauth: true, stage1: "fixture", dbKey: "Other" },
  { id: "TikTok Ads", kind: "ads", oauth: true, stage1: "fixture" },
  { id: "Google Ads", kind: "ads", oauth: true, stage1: "fixture" },
];

const STATUSES = [
  "CONNECTED",
  "NOT_CONNECTED",
  "AUTH_REQUIRED",
  "EXPIRED",
  "RATE_LIMITED",
  "DEGRADED",
  "ERROR",
  "NOT_SUPPORTED",
];

export function listConnections() {
  const rows = getDb().prepare("SELECT * FROM platform_connections").all();
  const byPlatform = new Map(rows.map((r) => [r.platform, r]));

  return PLATFORM_CATALOG.map((p) => {
    const key = p.dbKey || p.id;
    const row = byPlatform.get(key) || byPlatform.get(p.id);
    let status = row?.status || "NOT_CONNECTED";
    if (p.stage1 === "import" && !row) status = "NOT_SUPPORTED";
    if (!STATUSES.includes(status)) status = "NOT_CONNECTED";

    const liveConfigured = Boolean(
      (p.id === "Etsy" && process.env.ETSY_CLIENT_ID) ||
        (p.id === "YouTube" && process.env.GOOGLE_CLIENT_ID) ||
        (p.id === "Facebook" && process.env.FACEBOOK_APP_ID) ||
        (p.id === "TikTok" && process.env.TIKTOK_CLIENT_KEY),
    );

    return {
      id: p.id,
      kind: p.kind,
      status,
      dataMode: row?.data_mode || settingGet("data_mode", "SAMPLE"),
      lastAttempt: row?.last_attempt || null,
      lastSuccess: row?.last_success || null,
      freshness: row?.freshness || null,
      detail: row?.detail || (liveConfigured ? "Credentials present — live OAuth not completed" : "Stage 1 fixture / not connected"),
      liveVerified: false,
      oauthReady: liveConfigured,
      stage1Adapter: p.stage1,
    };
  });
}

export function connectionSummary() {
  const list = listConnections();
  return {
    connected: list.filter((c) => c.status === "CONNECTED").length,
    total: list.length,
    livePlatformDataVerified: false,
    items: list,
  };
}
