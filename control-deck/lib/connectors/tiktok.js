/**
 * TikTok read connector — READ ONLY.
 * App approval pending → AUTH_REQUIRED, never LIVE.
 */
import { emptySyncResult, periodFromBackfill } from "./types.js";
import { safeGetJson } from "./http-safe.js";

function creds() {
  const key = process.env.TIKTOK_CLIENT_KEY || "";
  const secret = process.env.TIKTOK_CLIENT_SECRET || "";
  const token = process.env.TIKTOK_ACCESS_TOKEN || "";
  return { key, secret, token, ready: Boolean(key && token) };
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
      if (!c.token) {
        return {
          status: "AUTH_REQUIRED",
          detail: "App approval / OAuth token pending — not LIVE",
          liveConfigured: true,
          liveVerified: false,
        };
      }
      return {
        status: "CONNECTED",
        detail: "Token present — live sync not yet verified this session",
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

      const c = creds();
      if (!c.ready) {
        return emptySyncResult("TikTok", "UNAVAILABLE", startedAt, [
          {
            code: c.key ? "AUTH_REQUIRED" : "UNSUPPORTED",
            message: c.key
              ? "AUTH_REQUIRED — TikTok app approval / token pending"
              : "NOT_CONNECTED",
          },
        ]);
      }

      try {
        const url =
          "https://open-api.tiktok.com/user/info/?fields=open_id,display_name,follower_count";
        const { json } = await safeGetJson(url, {
          headers: { Authorization: `Bearer ${c.token}` },
        });
        const data = json.data?.user || json.data || json;
        const records = [
          {
            kind: "content",
            contentId: data.open_id || "tiktok_user",
            title: data.display_name || "TikTok creator",
            date: period.periodEnd.slice(0, 10),
            views: null,
            watchTime: null,
            engagement: null,
            followersGained:
              data.follower_count != null ? Number(data.follower_count) : null,
            creatorRevenueCents: null,
            sourceRef: `cd:tiktok:user:${data.open_id || "unknown"}:followers:${period.periodEnd.slice(0, 10)}`,
            sourceRecordId: data.open_id,
            upstreamEndpoint: "open-api.tiktok.com/user/info",
          },
        ];
        return {
          ...emptySyncResult("TikTok", "LIVE", startedAt),
          recordsReceived: records.length,
          recordsAccepted: records.length,
          records,
        };
      } catch (e) {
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
