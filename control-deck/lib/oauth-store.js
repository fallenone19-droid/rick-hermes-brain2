/**
 * Server-side OAuth credential store — never expose secrets to UI/API.
 * READ-ONLY platform connect for Stage 2.1.
 */
import { settingGet, settingSet, insertSecurityEvent, insertSystemEvent } from "./db.js";
import { redactSecretsInText, randomSecret, timingSafeEqualStr } from "./security.js";

const SECRET_KEYS = new Set([
  "GOOGLE_CLIENT_SECRET",
  "YOUTUBE_ACCESS_TOKEN",
  "YOUTUBE_REFRESH_TOKEN",
  "FACEBOOK_APP_SECRET",
  "FACEBOOK_ACCESS_TOKEN",
  "META_ACCESS_TOKEN",
  "TIKTOK_CLIENT_SECRET",
  "TIKTOK_ACCESS_TOKEN",
  "TIKTOK_REFRESH_TOKEN",
  "ETSY_CLIENT_SECRET",
  "ETSY_ACCESS_TOKEN",
]);

export function getSecret(name) {
  return (
    settingGet(`oauth_secret_${name}`) ||
    process.env[name] ||
    ""
  );
}

export function getPublicConfig(name) {
  return (
    settingGet(`oauth_public_${name}`) ||
    process.env[name] ||
    ""
  );
}

/** Store secret server-side only. Never return the value. */
export function setSecret(name, value) {
  if (!value) {
    settingSet(`oauth_secret_${name}`, "");
    return;
  }
  settingSet(`oauth_secret_${name}`, String(value));
  insertSystemEvent("OAUTH_SECRET_SET", name);
}

export function setPublicConfig(name, value) {
  settingSet(`oauth_public_${name}`, String(value || ""));
}

export function secretConfigured(name) {
  return Boolean(getSecret(name));
}

export function publicConfigured(name) {
  return Boolean(getPublicConfig(name));
}

/** Safe status for UI — never includes secret values */
export function oauthConfigStatus() {
  return {
    youtube: {
      clientId: publicConfigured("GOOGLE_CLIENT_ID") || publicConfigured("YOUTUBE_CLIENT_ID"),
      clientSecret: secretConfigured("GOOGLE_CLIENT_SECRET"),
      accessToken: secretConfigured("YOUTUBE_ACCESS_TOKEN") || secretConfigured("GOOGLE_ACCESS_TOKEN"),
      refreshToken: secretConfigured("YOUTUBE_REFRESH_TOKEN") || secretConfigured("GOOGLE_REFRESH_TOKEN"),
    },
    meta: {
      appId: publicConfigured("FACEBOOK_APP_ID") || publicConfigured("META_APP_ID"),
      appSecret: secretConfigured("FACEBOOK_APP_SECRET"),
      accessToken: secretConfigured("FACEBOOK_ACCESS_TOKEN") || secretConfigured("META_ACCESS_TOKEN"),
      pageId: publicConfigured("FACEBOOK_PAGE_ID") || publicConfigured("META_PAGE_ID"),
    },
    tiktok: {
      clientKey: publicConfigured("TIKTOK_CLIENT_KEY"),
      clientSecret: secretConfigured("TIKTOK_CLIENT_SECRET"),
      accessToken: secretConfigured("TIKTOK_ACCESS_TOKEN"),
      refreshToken: secretConfigured("TIKTOK_REFRESH_TOKEN"),
    },
    etsy: {
      clientId: publicConfigured("ETSY_CLIENT_ID"),
      clientSecret: secretConfigured("ETSY_CLIENT_SECRET"),
      accessToken: secretConfigured("ETSY_ACCESS_TOKEN"),
      shopId: publicConfigured("ETSY_SHOP_ID"),
    },
  };
}

/** Inject secrets into process.env for connector reads (same process only). */
export function applyOAuthEnvFromStore() {
  const map = [
    ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_ID"],
    ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_ID"],
    ["GOOGLE_CLIENT_SECRET", "GOOGLE_CLIENT_SECRET"],
    ["YOUTUBE_ACCESS_TOKEN", "YOUTUBE_ACCESS_TOKEN"],
    ["YOUTUBE_REFRESH_TOKEN", "YOUTUBE_REFRESH_TOKEN"],
    ["GOOGLE_ACCESS_TOKEN", "GOOGLE_ACCESS_TOKEN"],
    ["GOOGLE_REFRESH_TOKEN", "GOOGLE_REFRESH_TOKEN"],
    ["FACEBOOK_APP_ID", "FACEBOOK_APP_ID"],
    ["META_APP_ID", "META_APP_ID"],
    ["FACEBOOK_APP_SECRET", "FACEBOOK_APP_SECRET"],
    ["FACEBOOK_ACCESS_TOKEN", "FACEBOOK_ACCESS_TOKEN"],
    ["META_ACCESS_TOKEN", "META_ACCESS_TOKEN"],
    ["FACEBOOK_PAGE_ID", "FACEBOOK_PAGE_ID"],
    ["META_PAGE_ID", "META_PAGE_ID"],
    ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_KEY"],
    ["TIKTOK_CLIENT_SECRET", "TIKTOK_CLIENT_SECRET"],
    ["TIKTOK_ACCESS_TOKEN", "TIKTOK_ACCESS_TOKEN"],
    ["TIKTOK_REFRESH_TOKEN", "TIKTOK_REFRESH_TOKEN"],
    ["ETSY_CLIENT_ID", "ETSY_CLIENT_ID"],
    ["ETSY_CLIENT_SECRET", "ETSY_CLIENT_SECRET"],
    ["ETSY_ACCESS_TOKEN", "ETSY_ACCESS_TOKEN"],
    ["ETSY_SHOP_ID", "ETSY_SHOP_ID"],
  ];
  for (const [envName, storeName] of map) {
    const v = SECRET_KEYS.has(storeName) ? getSecret(storeName) : getPublicConfig(storeName) || getSecret(storeName);
    if (v && !process.env[envName]) process.env[envName] = v;
    // Prefer store over empty env
    if (v) process.env[envName] = v;
  }
}

export function newOAuthState() {
  const state = randomSecret(16);
  settingSet("oauth_pending_state", state);
  settingSet("oauth_pending_at", new Date().toISOString());
  return state;
}

export function consumeOAuthState(state) {
  const expect = settingGet("oauth_pending_state");
  settingSet("oauth_pending_state", "");
  if (!expect || !state) {
    insertSecurityEvent("OAUTH_STATE_REJECTED", "missing");
    return false;
  }
  const ok = timingSafeEqualStr(String(state), expect);
  if (!ok) insertSecurityEvent("OAUTH_STATE_REJECTED", "mismatch");
  return ok;
}

export function appBaseUrl() {
  return (
    settingGet("app_base_url") ||
    process.env.APP_BASE_URL ||
    `http://127.0.0.1:${process.env.PORT || 3849}`
  );
}

/** Stage 2.1 acceptance status labels */
export const LIVE_ACCEPTANCE_STATUSES = [
  "NOT_CONFIGURED",
  "AUTH_REQUIRED",
  "LIVE_CONNECTED",
  "LIVE_VERIFIED",
  "BLOCKED",
  "ERROR",
];

/**
 * LIVE_VERIFIED only when full acceptance evidence is recorded
 * (real provider sync + persistence + Rick bridge). Connector-only
 * live sync must stay LIVE_CONNECTED / CONNECTED.
 */
export function platformAcceptanceStatus(platform) {
  if (settingGet(`live_acceptance_verified_${platform}`) === "1") {
    return "LIVE_VERIFIED";
  }
  // Legacy premature flag without Rick proof → treat as connected only
  const cfg = oauthConfigStatus();
  if (platform === "YouTube") {
    if (!cfg.youtube.clientId) return "NOT_CONFIGURED";
    if (!cfg.youtube.accessToken && !cfg.youtube.refreshToken) return "AUTH_REQUIRED";
    return "LIVE_CONNECTED";
  }
  if (platform === "Facebook" || platform === "Meta") {
    if (!cfg.meta.appId && !cfg.meta.accessToken) return "NOT_CONFIGURED";
    if (!cfg.meta.accessToken) return "AUTH_REQUIRED";
    return "LIVE_CONNECTED";
  }
  if (platform === "TikTok") {
    if (!cfg.tiktok.clientKey) return "NOT_CONFIGURED";
    if (!cfg.tiktok.accessToken && !cfg.tiktok.refreshToken) return "AUTH_REQUIRED";
    return "LIVE_CONNECTED";
  }
  if (platform === "Etsy") {
    if (!cfg.etsy.clientId) return "NOT_CONFIGURED";
    if (!cfg.etsy.accessToken || !cfg.etsy.shopId) return "AUTH_REQUIRED";
    return "LIVE_CONNECTED";
  }
  return "NOT_CONFIGURED";
}

export function anyLiveVerified() {
  return (
    settingGet("live_acceptance_verified_YouTube") === "1" ||
    settingGet("live_acceptance_verified_Facebook") === "1" ||
    settingGet("live_acceptance_verified_TikTok") === "1" ||
    settingGet("live_acceptance_verified_Etsy") === "1"
  );
}

/** Mark connector-level live sync success (not full LIVE_VERIFIED). */
export function markLiveConnected(platform, evidence) {
  settingSet(`live_sync_ok_${platform}`, "1");
  settingSet(
    `live_sync_evidence_${platform}`,
    redactSecretsInText(JSON.stringify(evidence || {})).slice(0, 2000),
  );
  // Clear premature acceptance flags until Rick proof completes
  settingSet(`live_acceptance_verified_${platform}`, "0");
  settingSet(`live_verified_${platform}`, "0");
  if (!anyLiveVerified()) settingSet("any_live_platform_verified", "0");
}

export function markLiveVerified(platform, evidence) {
  settingSet(`live_acceptance_verified_${platform}`, "1");
  settingSet(`live_verified_${platform}`, "1");
  settingSet("any_live_platform_verified", "1");
  settingSet(
    `live_evidence_${platform}`,
    redactSecretsInText(JSON.stringify(evidence || {})).slice(0, 2000),
  );
  settingSet(`live_rick_bridge_verified_${platform}`, evidence?.rickBridgeVerified ? "1" : "0");
}

export function clearLiveVerified(platform) {
  settingSet(`live_acceptance_verified_${platform}`, "0");
  settingSet(`live_verified_${platform}`, "0");
  settingSet(`live_rick_bridge_verified_${platform}`, "0");
  if (!anyLiveVerified()) settingSet("any_live_platform_verified", "0");
}

export { SECRET_KEYS };
