/**
 * Income / passive-revenue provider adapter architecture (Stage A stub).
 * No live provider connections. No invented revenue.
 * GOAL / income totals must never mix ESTIMATED into ACTUAL/SETTLED.
 */

/** @typedef {'NOT_CONNECTED' | 'CONNECTED' | 'ERROR' | 'DEMO'} ConnectionStatus */
/** @typedef {'ACTUAL' | 'PENDING' | 'ESTIMATED'} RevenueKind */

/**
 * @typedef {object} IncomeSourceAdapter
 * @property {string} sourceId
 * @property {string} sourceName
 * @property {ConnectionStatus} connectionStatus
 * @property {number | null} actualSettled
 * @property {number | null} pending
 * @property {number | null} estimated
 * @property {number | null} expenses
 * @property {number | null} netProfit
 * @property {string | null} lastSync
 * @property {'OK' | 'STALE' | 'ERROR' | 'NONE'} syncStatus
 * @property {string | null} error
 * @property {boolean} isDemo
 */

/** Known source slots — architecture only until real adapters connect. */
export const INCOME_SOURCE_CATALOG = [
  { sourceId: "youtube_ads", sourceName: "YouTube / Ad revenue" },
  { sourceId: "books_kdp", sourceName: "Books / KDP" },
  { sourceId: "affiliate", sourceName: "Affiliate" },
  { sourceId: "merch_store", sourceName: "Merch / Store" },
  { sourceId: "creator_brand", sourceName: "Creator brand" },
  { sourceId: "websites", sourceName: "Websites" },
  { sourceId: "sponsorships", sourceName: "Sponsorships" },
  { sourceId: "digital_products", sourceName: "Digital products" },
  { sourceId: "manual", sourceName: "Manual / other" },
];

/**
 * @returns {IncomeSourceAdapter[]}
 */
export function listIncomeSources() {
  return INCOME_SOURCE_CATALOG.map((s) => ({
    sourceId: s.sourceId,
    sourceName: s.sourceName,
    connectionStatus: "NOT_CONNECTED",
    actualSettled: null,
    pending: null,
    estimated: null,
    expenses: null,
    netProfit: null,
    lastSync: null,
    syncStatus: "NONE",
    error: null,
    isDemo: false,
  }));
}

/**
 * Aggregate totals — ACTUAL never includes ESTIMATED.
 * @param {IncomeSourceAdapter[]} sources
 */
export function aggregateIncome(sources) {
  const connected = sources.filter((s) => s.connectionStatus === "CONNECTED");
  if (connected.length === 0) {
    return {
      anyConnected: false,
      actualSettled: null,
      pending: null,
      estimated: null,
      expenses: null,
      netProfit: null,
      label: "NOT CONNECTED · NO DATA",
    };
  }
  const sum = (key) =>
    connected.reduce((a, s) => a + (typeof s[key] === "number" ? s[key] : 0), 0);
  return {
    anyConnected: true,
    actualSettled: sum("actualSettled"),
    pending: sum("pending"),
    estimated: sum("estimated"),
    expenses: sum("expenses"),
    netProfit: sum("netProfit"),
    label: "CONNECTED",
  };
}

/** Hard rule for UI + tests */
export const FAKE_FINANCIAL_DATA_USED = false;
export const FINANCIAL_PROVIDER_ARCHITECTURE = "adapter-stub-stage-a";
