/**
 * TikTok read connector — READ ONLY (Desktop Login Kit OAuth).
 * Live path: open.tiktokapis.com/v2/user/info/ with user.info.basic + user.info.stats.
 * Never substitutes FIXTURE on live failure.
 */
import { emptySyncResult, periodFromBackfill } from "./types.js";
import { safeGetJson } from "./http-safe.js";
import { tiktokRefreshAccessToken } from "../oauth-tiktok.js";
import { applyOAuthEnvFromStore, getSecret } from "../oauth-store.js";

function creds() {
  const key = process.env.TIKTOK_CLIENT_KEY || "";
  const secret = process.env.TIKTOK_CLIENT_SECRET || "";
  const token = process.env.TIKTOK_ACCESS_TOKEN || "";
  const refresh = process.env.TIKTOK_REFRESH_TOKEN || "";
  return { key, secret, token, refresh, ready: Boolean(key && token) };
}

function fixtureRecords(period) {
  return [
    {
      kind: "content",
      contentId: "tt_vid_fixture_2",
      title: "Fixture TikTok clip",
      publishedAt: period.periodStart,
      date: period.periodEnd.slice(0, 10),
      views: 15200,
      watchTime: null,
      engagement: 1100,
      followersGained: 67,
      creatorRevenueCents: null,
      sourceRef: "cd:tiktok:video:tt_vid_fixture_2:views",
      sourceRecordId: "tt_vid_fixture_2",
      upstreamEndpoint: "fixture://tiktok/videos",
    },
  ];
}

export function createTikTokConnector() {
  return {
    platform: "TikTok",

    async getConnectionStatus() {
      const c = creds();
      if (!c.key) {
        return {
          status: "NOT_CONNECTED",
          detail: "TIKTOK_CLIENT_KEY not configured",
          liveConfigured: false,
          liveVerified: false,
        };
      }
      if (!c.token && !c.refresh) {
        return {
          status: "AUTH_REQUIRED",
          detail: "OAuth tokens missing — Connect TikTok (Desktop Login Kit + PKCE)",
          liveConfigured: true,
          liveVerified: false,
        };
      }
      return {
        status: "CONNECTED",
        detail: "LIVE_CONNECTED — credentials present; awaiting verified live sync + Rick proof",
        liveConfigured: true,
        liveVerified: false,
      };
    },

    async getAccountIdentity() {
      const c = creds();
      if (!c.ready) return { platform: "TikTok", mode: "UNAVAILABLE" };
      return { platform: "TikTok", mode: "LIVE", accountId: undefined };
    },

    async syncMetrics(input = {}) {
      const startedAt = new Date().toISOString();
      const period = periodFromBackfill(input.backfillDays || 30);
      period.periodStart = input.periodStart || period.periodStart;
      period.periodEnd = input.periodEnd || period.periodEnd;

      if (input.forceFixture) {
        const records = fixtureRecords(period);
        return {
          ...emptySyncResult("TikTok", "FIXTURE", startedAt),
          recordsReceived: records.length,
          recordsAccepted: records.length,
          records,
        };
      }

      applyOAuthEnvFromStore();
      let c = creds();
      if (!c.token && c.refresh) {
        const refreshed = await tiktokRefreshAccessToken();
        if (refreshed.ok) {
          applyOAuthEnvFromStore();
          c = creds();
        }
      }
      if (!c.ready) {
        return emptySyncResult("TikTok", "UNAVAILABLE", startedAt, [
          {
            code: c.key ? "AUTH_REQUIRED" : "UNSUPPORTED",
            message: c.key
              ? "AUTH_REQUIRED — TikTok OAuth token missing"
              : "NOT_CONNECTED",
          },
        ]);
      }

      try {
        // Current official v2 user-info — NOT legacy open-api.tiktok.com
        const fields = ["open_id", "display_name", "follower_count"].join(",");
        const url = `https://open.tiktokapis.com/v2/user/info/?fields=${encodeURIComponent(fields)}`;
        const { json } = await safeGetJson(url, {
          headers: { Authorization: `Bearer ${c.token}` },
        });
        const errCode = json?.error?.code;
        if (errCode && errCode !== "ok") {
          if (errCode === "access_token_invalid" || String(errCode).includes("token")) {
            // one refresh attempt
            const refreshed = await tiktokRefreshAccessToken();
            if (refreshed.ok) {
              applyOAuthEnvFromStore();
              const token = getSecret("TIKTOK_ACCESS_TOKEN") || process.env.TIKTOK_ACCESS_TOKEN;
              const retry = await safeGetJson(url, {
                headers: { Authorization: `Bearer ${token}` },
              });
              return mapUserInfoToResult(retry.json, period, startedAt);
            }
            return emptySyncResult("TikTok", "UNAVAILABLE", startedAt, [
              { code: "TOKEN_EXPIRED", message: "TikTok access token invalid" },
            ]);
          }
          return emptySyncResult("TikTok", "UNAVAILABLE", startedAt, [
            { code: "PROVIDER_ERROR", message: String(json.error?.message || errCode) },
          ]);
        }
        return mapUserInfoToResult(json, period, startedAt);
      } catch (e) {
        // Strict: never fixture-fallback on live failure
        return emptySyncResult("TikTok", "UNAVAILABLE", startedAt, [
          {
            code: e.code || "LIVE_SYNC_FAILED",
            message: e.message || "LIVE_SYNC_FAILED",
            retryAfterSec: e.retryAfterSec,
          },
        ]);
      }
    },

    async syncContent(input) {
      return this.syncMetrics(input);
    },
  };
}

function mapUserInfoToResult(json, period, startedAt) {
  const data = json?.data?.user || json?.data || {};
  if (!data.open_id && !data.display_name && data.follower_count == null) {
    return emptySyncResult("TikTok", "LIVE", startedAt, [
      { code: "INVALID_RESPONSE", message: "Empty TikTok user payload" },
    ]);
  }
  const followers =
    data.follower_count != null && data.follower_count !== ""
      ? Number(data.follower_count)
      : null; // UNKNOWN when omitted — never invent 0
  const records = [
    {
      kind: "content",
      contentId: data.open_id || "tiktok_user",
      title: data.display_name || "TikTok creator",
      date: period.periodEnd.slice(0, 10),
      views: null, // UNKNOWN — not in approved scopes/fields
      watchTime: null,
      engagement: null,
      followersGained: Number.isFinite(followers) ? followers : null,
      creatorRevenueCents: null,
      sourceRef: `cd:tiktok:user:${data.open_id || "unknown"}:followers:${period.periodEnd.slice(0, 10)}`,
      sourceRecordId: data.open_id || undefined,
      upstreamEndpoint: "open.tiktokapis.com/v2/user/info",
    },
  ];
  return {
    ...emptySyncResult("TikTok", "LIVE", startedAt),
    recordsReceived: records.length,
    recordsAccepted: records.length,
    records,
  };
}
