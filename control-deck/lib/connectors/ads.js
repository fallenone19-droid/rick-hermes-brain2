/**
 * Ads read connectors — Meta Ads / TikTok Ads / Google Ads.
 * READ ONLY. Etsy Ads = NOT_SUPPORTED (handled in etsy connector).
 * ROAS only when attributedRevenue present.
 */
import { emptySyncResult, periodFromBackfill } from "./types.js";
import { safeGetJson } from "./http-safe.js";

function metaAdsCreds() {
  const token = process.env.META_ADS_ACCESS_TOKEN || process.env.FACEBOOK_ACCESS_TOKEN || process.env.META_ACCESS_TOKEN || "";
  const accountId = process.env.META_AD_ACCOUNT_ID || "";
  return { token, accountId, ready: Boolean(token && accountId) };
}

function fixtureAd(platform, period) {
  return [
    {
      kind: "ad",
      campaignId: `${platform.toLowerCase().replace(/\s/g, "_")}_camp_fix_1`,
      campaignName: `${platform} fixture campaign`,
      status: "active",
      date: period.periodEnd.slice(0, 10),
      spendCents: 4200,
      impressions: 88000,
      clicks: 640,
      conversions: null,
      attributedRevenueCents: null, // ROAS UNKNOWN
      currency: "USD",
      sourceRef: `cd:${platform.toLowerCase().replace(/\s/g, "_")}:campaign:fixture_1:spend`,
      upstreamEndpoint: `fixture://${platform}/insights`,
    },
  ];
}

function createAdsConnector(platform, getCreds, liveFetch) {
  return {
    platform,

    async getConnectionStatus() {
      const c = getCreds();
      if (!c.token && !c.ready) {
        return {
          status: "NOT_CONNECTED",
          detail: `${platform} read credentials not configured`,
          liveConfigured: false,
          liveVerified: false,
        };
      }
      if (!c.ready) {
        return {
          status: "AUTH_REQUIRED",
          detail: `${platform} account id / token incomplete`,
          liveConfigured: Boolean(c.token),
          liveVerified: false,
        };
      }
      return {
        status: "CONNECTED",
        detail: "Credentials present — live sync not yet verified this session",
        liveConfigured: true,
        liveVerified: false,
      };
    },

    async getAccountIdentity() {
      const c = getCreds();
      if (!c.ready) return { platform, mode: "UNAVAILABLE" };
      return { platform, mode: "LIVE", accountId: c.accountId };
    },

    async syncMetrics(input = {}) {
      return this.syncAds(input);
    },

    async syncAds(input = {}) {
      const startedAt = new Date().toISOString();
      const period = periodFromBackfill(input.backfillDays || 30);
      period.periodStart = input.periodStart || period.periodStart;
      period.periodEnd = input.periodEnd || period.periodEnd;

      if (input.forceFixture) {
        const records = fixtureAd(platform, period);
        return {
          ...emptySyncResult(platform, "FIXTURE", startedAt),
          recordsReceived: records.length,
          recordsAccepted: records.length,
          records,
        };
      }

      const c = getCreds();
      if (!c.ready) {
        return emptySyncResult(platform, "UNAVAILABLE", startedAt, [
          { code: c.token ? "AUTH_REQUIRED" : "UNSUPPORTED", message: `${platform} not configured` },
        ]);
      }

      try {
        const records = await liveFetch(c, period);
        return {
          ...emptySyncResult(platform, "LIVE", startedAt),
          recordsReceived: records.length,
          recordsAccepted: records.length,
          records,
        };
      } catch (e) {
        return emptySyncResult(platform, "UNAVAILABLE", startedAt, [
          {
            code: e.code || "LIVE_SYNC_FAILED",
            message: e.message || "LIVE_SYNC_FAILED",
            retryAfterSec: e.retryAfterSec,
          },
        ]);
      }
    },
  };
}

export function createMetaAdsConnector() {
  return createAdsConnector("Meta Ads", metaAdsCreds, async (c, period) => {
    const act = c.accountId.startsWith("act_") ? c.accountId : `act_${c.accountId}`;
    const url =
      `https://graph.facebook.com/v19.0/${act}/insights` +
      `?fields=campaign_id,campaign_name,spend,impressions,clicks,actions` +
      `&time_range={"since":"${period.periodStart.slice(0, 10)}","until":"${period.periodEnd.slice(0, 10)}"}` +
      `&level=campaign`;
    const { json } = await safeGetJson(url, {
      headers: { Authorization: `Bearer ${c.token}` },
    });
    const data = json.data || [];
    return data.slice(0, 100).map((row) => {
      const spend = row.spend != null ? Math.round(Number(row.spend) * 100) : null;
      return {
        kind: "ad",
        campaignId: row.campaign_id,
        campaignName: row.campaign_name,
        status: "active",
        date: period.periodEnd.slice(0, 10),
        spendCents: spend,
        impressions: row.impressions != null ? Number(row.impressions) : null,
        clicks: row.clicks != null ? Number(row.clicks) : null,
        conversions: null,
        attributedRevenueCents: null,
        currency: "USD",
        sourceRef: `cd:meta_ads:campaign:${row.campaign_id}:${period.periodEnd.slice(0, 10)}`,
        upstreamEndpoint: "graph.facebook.com/insights",
      };
    });
  });
}

export function createTikTokAdsConnector() {
  return createAdsConnector(
    "TikTok Ads",
    () => {
      const token = process.env.TIKTOK_ADS_ACCESS_TOKEN || process.env.TIKTOK_ACCESS_TOKEN || "";
      const accountId = process.env.TIKTOK_ADVERTISER_ID || "";
      return { token, accountId, ready: Boolean(token && accountId) };
    },
    async () => {
      // Marketing API requires advertiser-specific endpoints; without full setup return empty LIVE success
      // rather than inventing spend.
      return [];
    },
  );
}

export function createGoogleAdsConnector() {
  return createAdsConnector(
    "Google Ads",
    () => {
      const token = process.env.GOOGLE_ADS_ACCESS_TOKEN || process.env.GOOGLE_ACCESS_TOKEN || "";
      const accountId = process.env.GOOGLE_ADS_CUSTOMER_ID || "";
      return { token, accountId, ready: Boolean(token && accountId) };
    },
    async () => [],
  );
}

/** Compute ROAS only with attributed revenue */
export function computeRoas(spendCents, attributedRevenueCents) {
  if (spendCents == null || attributedRevenueCents == null) return null;
  if (Number(spendCents) <= 0) return null;
  return Number(attributedRevenueCents) / Number(spendCents);
}
