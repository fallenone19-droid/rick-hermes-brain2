/**
 * Read Michael's own shop receipts during Sync Now.
 * Requires ETSY_CLIENT_ID, ETSY_ACCESS_TOKEN, and ETSY_SHOP_ID.
 * Missing or failed reads stay NOT_AVAILABLE.
 */
export async function readEtsyShopReceipts() {
  const observedAt = new Date().toISOString();
  const source = "openapi.etsy.com/v3/shops/receipts";
  const { createEtsyConnector } = await import("../../control-deck/lib/connectors/etsy.js");
  const synced = await createEtsyConnector().syncSales({});
  if (synced.mode !== "LIVE") {
    return {
      ok: false,
      recordsReceived: 0,
      note: `NO DATA (${source} @ ${observedAt})`,
      metrics: {
        views: { value: null, availability: "NOT_AVAILABLE" },
        orders: { value: null, availability: "NOT_AVAILABLE" },
        settledRevenue: { value: null, availability: "NOT_AVAILABLE" },
        pendingRevenue: { value: null, availability: "NOT_AVAILABLE" },
        estimatedRevenue: { value: null, availability: "NOT_AVAILABLE" },
      },
    };
  }
  const records = synced.records || [];
  const amounts = records
    .map((row) => row.revenueCents)
    .filter((value) => typeof value === "number" && Number.isFinite(value));
  const settled = amounts.length ? amounts.reduce((sum, value) => sum + value, 0) / 100 : null;
  return {
    ok: true,
    recordsReceived: synced.recordsReceived || records.length,
    note: `LIVE ${source} @ ${observedAt}`,
    actualSettled: settled,
    metrics: {
      views: { value: null, availability: "NOT_AVAILABLE" },
      orders: {
        value: records.length,
        availability: "AVAILABLE",
        source,
        observedAt,
      },
      settledRevenue: {
        value: settled,
        availability: settled == null ? "NOT_AVAILABLE" : "AVAILABLE",
        source,
        observedAt,
      },
      pendingRevenue: { value: null, availability: "NOT_AVAILABLE" },
      estimatedRevenue: { value: null, availability: "NOT_AVAILABLE" },
    },
  };
}
