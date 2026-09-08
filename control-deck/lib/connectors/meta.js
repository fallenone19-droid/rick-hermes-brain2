/**
 * Facebook / Meta Page read connector — READ ONLY.
 */
import { emptySyncResult, periodFromBackfill } from "./types.js";
import { safeGetJson } from "./http-safe.js";

function creds() {
  const appId = process.env.FACEBOOK_APP_ID || process.env.META_APP_ID || "";
  const token = process.env.FACEBOOK_ACCESS_TOKEN || process.env.META_ACCESS_TOKEN || "";
  const pageId = process.env.FACEBOOK_PAGE_ID || process.env.META_PAGE_ID || "";
  return { appId, token, pageId, ready: Boolean(token && (pageId || appId)) };
}

function fixtureRecords(period) {
  return [
    {
      kind: "content",
      contentId: "fb_post_fixture_1",
      title: "Fixture Facebook post",
      publishedAt: period.periodStart,
      date: period.periodEnd.slice(0, 10),
      views: 3200,
      watchTime: null,
      engagement: 180,
      followersGained: 12,
      creatorRevenueCents: null,
      sourceRef: "cd:facebook:post:fb_post_fixture_1:reach",
      sourceRecordId: "fb_post_fixture_1",
      upstreamEndpoint: "fixture://facebook/posts",
    },
  ];
}

export function createMetaConnector() {
  return {
    platform: "Facebook",

    async getConnectionStatus() {
      const c = creds();
      if (!c.appId && !c.token) {
        return {
          status: "NOT_CONNECTED",
          detail: "FACEBOOK_APP_ID / META token not configured",
          liveConfigured: false,
          liveVerified: false,
        };
      }
      if (!c.token) {
        return {
          status: "AUTH_REQUIRED",
          detail: "Page access token required for read",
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
      if (!c.ready) return { platform: "Facebook", mode: "UNAVAILABLE" };
      return { platform: "Facebook", mode: "LIVE", accountId: c.pageId || undefined };
    },

    async syncMetrics(input = {}) {
      const startedAt = new Date().toISOString();
      const period = periodFromBackfill(input.backfillDays || 30);
      period.periodStart = input.periodStart || period.periodStart;
      period.periodEnd = input.periodEnd || period.periodEnd;

      if (input.forceFixture) {
        const records = fixtureRecords(period);
        return {
          ...emptySyncResult("Facebook", "FIXTURE", startedAt),
          recordsReceived: records.length,
          recordsAccepted: records.length,
          records,
        };
      }

      const c = creds();
      if (!c.token) {
        return emptySyncResult("Facebook", "UNAVAILABLE", startedAt, [
          { code: c.appId ? "AUTH_REQUIRED" : "UNSUPPORTED", message: "Missing Meta read token" },
        ]);
      }

      try {
        const page = c.pageId || "me";
        const url = `https://graph.facebook.com/v19.0/${encodeURIComponent(page)}?fields=id,name,fan_count`;
        const { json } = await safeGetJson(url, {
          headers: { Authorization: `Bearer ${c.token}` },
        });
        const records = [
          {
            kind: "content",
            contentId: json.id,
            title: json.name || "Facebook Page",
            date: period.periodEnd.slice(0, 10),
            views: null,
            watchTime: null,
            engagement: null,
            followersGained: json.fan_count != null ? Number(json.fan_count) : null,
            creatorRevenueCents: null,
            sourceRef: `cd:facebook:page:${json.id}:fans:${period.periodEnd.slice(0, 10)}`,
            sourceRecordId: json.id,
            upstreamEndpoint: "graph.facebook.com/page",
          },
        ];
        return {
          ...emptySyncResult("Facebook", "LIVE", startedAt),
          recordsReceived: records.length,
          recordsAccepted: records.length,
          records,
        };
      } catch (e) {
        return emptySyncResult("Facebook", "UNAVAILABLE", startedAt, [
          { code: e.code || "LIVE_SYNC_FAILED", message: e.message || "LIVE_SYNC_FAILED", retryAfterSec: e.retryAfterSec },
        ]);
      }
    },

    async syncContent(input) {
      return this.syncMetrics(input);
    },
  };
}
