/**
 * YouTube read connector — READ ONLY.
 * Live path requires GOOGLE_CLIENT_ID + refresh/access token.
 * Never invents creator revenue.
 */
import { emptySyncResult, periodFromBackfill } from "./types.js";
import { safeGetJson } from "./http-safe.js";

function creds() {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.YOUTUBE_CLIENT_ID || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || "";
  const refresh = process.env.YOUTUBE_REFRESH_TOKEN || process.env.GOOGLE_REFRESH_TOKEN || "";
  const access = process.env.YOUTUBE_ACCESS_TOKEN || process.env.GOOGLE_ACCESS_TOKEN || "";
  return { clientId, clientSecret, refresh, access, ready: Boolean(clientId && (access || (refresh && clientSecret))) };
}

function fixtureRecords(period) {
  return [
    {
      kind: "content",
      contentId: "yt_vid_fixture_1",
      title: "Fixture YouTube video",
      publishedAt: period.periodStart,
      date: period.periodEnd.slice(0, 10),
      views: 8400,
      watchTime: 126000,
      engagement: 410,
      followersGained: 22,
      creatorRevenueCents: null, // UNKNOWN — not invented
      sourceRef: "cd:youtube:video:yt_vid_fixture_1:views",
      sourceRecordId: "yt_vid_fixture_1",
      upstreamEndpoint: "fixture://youtube/videos",
    },
  ];
}

export function createYouTubeConnector() {
  return {
    platform: "YouTube",

    async getConnectionStatus() {
      const c = creds();
      if (!c.clientId) {
        return {
          status: "NOT_CONNECTED",
          detail: "GOOGLE_CLIENT_ID / YOUTUBE credentials not configured",
          liveConfigured: false,
          liveVerified: false,
        };
      }
      if (!c.access && !c.refresh) {
        return {
          status: "AUTH_REQUIRED",
          detail: "OAuth tokens missing — read-only connect required",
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
      if (!c.ready) {
        return { platform: "YouTube", mode: "UNAVAILABLE", accountId: undefined, displayName: undefined };
      }
      return { platform: "YouTube", mode: "LIVE", accountId: "pending_live_fetch", displayName: undefined };
    },

    async syncMetrics(input = {}) {
      const startedAt = new Date().toISOString();
      const period = periodFromBackfill(input.backfillDays || 30);
      period.periodStart = input.periodStart || period.periodStart;
      period.periodEnd = input.periodEnd || period.periodEnd;

      if (input.forceFixture) {
        const records = fixtureRecords(period);
        return {
          ...emptySyncResult("YouTube", "FIXTURE", startedAt),
          recordsReceived: records.length,
          recordsAccepted: records.length,
          records,
          cursor: input.updatedSince || period.periodEnd,
          nextSyncHint: "fixture",
        };
      }

      const c = creds();
      if (!c.ready) {
        const status = !c.clientId ? "NOT_CONNECTED" : "AUTH_REQUIRED";
        return emptySyncResult("YouTube", "UNAVAILABLE", startedAt, [
          { code: status === "AUTH_REQUIRED" ? "AUTH_REQUIRED" : "UNSUPPORTED", message: status },
        ]);
      }

      // Live attempt — YouTube Data API channels.list (read)
      try {
        const token = c.access;
        if (!token) {
          return emptySyncResult("YouTube", "UNAVAILABLE", startedAt, [
            { code: "AUTH_REQUIRED", message: "Access token required; refresh not automated without client secret flow" },
          ]);
        }
        const url =
          "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true";
        const { json } = await safeGetJson(url, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const ch = json.items?.[0];
        if (!ch) {
          return emptySyncResult("YouTube", "LIVE", startedAt, [
            { code: "INVALID_RESPONSE", message: "No channel returned" },
          ]);
        }
        const views = ch.statistics?.viewCount != null ? Number(ch.statistics.viewCount) : null;
        const subs = ch.statistics?.subscriberCount != null ? Number(ch.statistics.subscriberCount) : null;
        const records = [
          {
            kind: "content",
            contentId: ch.id,
            title: ch.snippet?.title || "YouTube channel",
            publishedAt: ch.snippet?.publishedAt,
            date: period.periodEnd.slice(0, 10),
            views,
            watchTime: null, // Analytics API separate — UNKNOWN if not fetched
            engagement: null,
            followersGained: null,
            subscriberCount: subs,
            creatorRevenueCents: null,
            sourceRef: `cd:youtube:channel:${ch.id}:stats:${period.periodEnd.slice(0, 10)}`,
            sourceRecordId: ch.id,
            upstreamEndpoint: "youtube/v3/channels",
          },
        ];
        return {
          ...emptySyncResult("YouTube", "LIVE", startedAt),
          recordsReceived: records.length,
          recordsAccepted: records.length,
          records,
          cursor: period.periodEnd,
        };
      } catch (e) {
        return emptySyncResult("YouTube", "UNAVAILABLE", startedAt, [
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
