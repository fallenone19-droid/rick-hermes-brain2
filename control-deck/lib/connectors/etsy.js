/**
 * Etsy read connector — READ ONLY shop/receipts.
 * Etsy Ads = NOT_SUPPORTED (no public API assumed).
 */
import { emptySyncResult, periodFromBackfill } from "./types.js";
import { safeGetJson } from "./http-safe.js";

function creds() {
  const clientId = process.env.ETSY_CLIENT_ID || "";
  const token = process.env.ETSY_ACCESS_TOKEN || "";
  const shopId = process.env.ETSY_SHOP_ID || "";
  return { clientId, token, shopId, ready: Boolean(clientId && token && shopId) };
}

function fixtureRecords(period) {
  return [
    {
      kind: "sale",
      sourceRecordId: "etsy_rcpt_fixture_1",
      date: period.periodEnd.slice(0, 10),
      orders: 1,
      units: 1,
      revenueCents: 3500,
      feesCents: 420,
      fulfillmentCents: null,
      refundsCents: 0,
      currency: "USD",
      productId: "listing_fixture_1",
      sourceRef: "cd:etsy:receipt:etsy_rcpt_fixture_1",
      upstreamEndpoint: "fixture://etsy/receipts",
    },
  ];
}

export function createEtsyConnector() {
  return {
    platform: "Etsy",

    async getConnectionStatus() {
      const c = creds();
      if (!c.clientId) {
        return {
          status: "NOT_CONNECTED",
          detail: "ETSY_CLIENT_ID not configured",
          liveConfigured: false,
          liveVerified: false,
        };
      }
      if (!c.token || !c.shopId) {
        return {
          status: "AUTH_REQUIRED",
          detail: "Etsy OAuth token / shop id required for read",
          liveConfigured: true,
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
      const c = creds();
      if (!c.ready) return { platform: "Etsy", mode: "UNAVAILABLE" };
      return { platform: "Etsy", mode: "LIVE", accountId: c.shopId };
    },

    async syncMetrics(input = {}) {
      return this.syncSales(input);
    },

    async syncSales(input = {}) {
      const startedAt = new Date().toISOString();
      const period = periodFromBackfill(input.backfillDays || 30);
      period.periodStart = input.periodStart || period.periodStart;
      period.periodEnd = input.periodEnd || period.periodEnd;

      if (input.forceFixture) {
        const records = fixtureRecords(period);
        return {
          ...emptySyncResult("Etsy", "FIXTURE", startedAt),
          recordsReceived: records.length,
          recordsAccepted: records.length,
          records,
        };
      }

      const c = creds();
      if (!c.ready) {
        return emptySyncResult("Etsy", "UNAVAILABLE", startedAt, [
          {
            code: c.clientId ? "AUTH_REQUIRED" : "UNSUPPORTED",
            message: "Etsy read credentials incomplete",
          },
        ]);
      }

      try {
        const url = `https://openapi.etsy.com/v3/application/shops/${encodeURIComponent(c.shopId)}/receipts?limit=25`;
        const { json } = await safeGetJson(url, {
          headers: {
            Authorization: `Bearer ${c.token}`,
            "x-api-key": c.clientId,
          },
        });
        const results = json.results || json.receipts || [];
        const records = results.slice(0, 100).map((r) => {
          const currency = r.grandtotal?.currency_code || r.currency_code || "USD";
          if (currency !== "USD") {
            return {
              kind: "sale",
              sourceRecordId: String(r.receipt_id),
              date: (r.created_timestamp
                ? new Date(r.created_timestamp * 1000)
                : new Date()
              )
                .toISOString()
                .slice(0, 10),
              revenueCents: null,
              currency,
              sourceRef: `cd:etsy:receipt:${r.receipt_id}`,
              rejectReason: "CURRENCY_CONVERSION_REQUIRED",
              upstreamEndpoint: "openapi.etsy.com/receipts",
            };
          }
          const amount =
            r.grandtotal?.amount != null
              ? Number(r.grandtotal.amount)
              : r.total_price != null
                ? Math.round(Number(r.total_price) * 100)
                : null;
          return {
            kind: "sale",
            sourceRecordId: String(r.receipt_id),
            date: (r.created_timestamp
              ? new Date(r.created_timestamp * 1000)
              : new Date()
            )
              .toISOString()
              .slice(0, 10),
            orders: 1,
            units: r.total_quantity ?? null,
            revenueCents: amount,
            feesCents: null,
            fulfillmentCents: null,
            refundsCents: 0,
            currency: "USD",
            sourceRef: `cd:etsy:receipt:${r.receipt_id}`,
            upstreamEndpoint: "openapi.etsy.com/receipts",
          };
        });
        const rejected = records.filter((r) => r.rejectReason).length;
        const ok = records.filter((r) => !r.rejectReason);
        return {
          ...emptySyncResult("Etsy", "LIVE", startedAt),
          recordsReceived: records.length,
          recordsAccepted: ok.length,
          recordsRejected: rejected,
          records: ok,
          errors:
            rejected > 0
              ? [{ code: "CURRENCY_CONVERSION_REQUIRED", message: `${rejected} non-USD receipts skipped` }]
              : [],
        };
      } catch (e) {
        return emptySyncResult("Etsy", "UNAVAILABLE", startedAt, [
          {
            code: e.code || "LIVE_SYNC_FAILED",
            message: e.message || "LIVE_SYNC_FAILED",
            retryAfterSec: e.retryAfterSec,
          },
        ]);
      }
    },

    async syncAds() {
      const startedAt = new Date().toISOString();
      return emptySyncResult("Etsy", "UNAVAILABLE", startedAt, [
        { code: "UNSUPPORTED", message: "ETSY_ADS = NOT_SUPPORTED" },
      ]);
    },
  };
}

export const ETSY_ADS_STATUS = "NOT_SUPPORTED";
