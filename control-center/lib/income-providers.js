/**
 * Income / passive-revenue provider adapter architecture (Stage B).
 * Manual entries are durable; external providers remain NOT_CONNECTED until configured.
 * ACTUAL never includes PENDING or ESTIMATED.
 */
import { getDbInternal, getSchemaVersion } from "./db.js";
import { newId } from "./security.js";
import { recordActivity } from "./activity.js";

/** @typedef {'NOT_CONNECTED' | 'CONNECTED' | 'ERROR' | 'SYNCING' | 'DEMO'} ConnectionStatus */

export const INCOME_SOURCE_CATALOG = [
  { sourceId: "youtube_ads", sourceName: "YouTube / Ad revenue", sourceType: "ads" },
  { sourceId: "books_kdp", sourceName: "Books / KDP", sourceType: "digital" },
  { sourceId: "affiliate", sourceName: "Affiliate", sourceType: "affiliate" },
  { sourceId: "merch_store", sourceName: "Merch / Store", sourceType: "store" },
  { sourceId: "creator_brand", sourceName: "Creator brand", sourceType: "brand" },
  { sourceId: "websites", sourceName: "Websites", sourceType: "web" },
  { sourceId: "sponsorships", sourceName: "Sponsorships", sourceType: "sponsor" },
  { sourceId: "digital_products", sourceName: "Digital products", sourceType: "digital" },
  { sourceId: "manual", sourceName: "Manual / other", sourceType: "manual" },
];

export const FAKE_FINANCIAL_DATA_USED = false;
export const FINANCIAL_PROVIDER_ARCHITECTURE = "adapter-stage-b";
export const ESTIMATED_COUNTS_AS_ACTUAL = false;
export const PENDING_COUNTS_AS_ACTUAL = false;

const KINDS = new Set(["settled", "pending", "estimated"]);

function ensure() {
  if (getSchemaVersion() < 4) throw new Error("STAGE_B_SCHEMA_REQUIRED");
}

export function listManualIncomeEntries(limit = 200) {
  ensure();
  return getDbInternal()
    .prepare(
      "SELECT * FROM manual_income_entries ORDER BY entry_date DESC, created_at DESC LIMIT ?",
    )
    .all(limit);
}

export function createManualIncomeEntry(input) {
  ensure();
  const sourceLabel = String(input.sourceLabel || input.source || "").trim();
  if (!sourceLabel) throw new Error("source required");
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount === 0) {
    throw new Error("amount must be a non-zero number");
  }
  if (amount < 0 && input.revenueKind !== "settled") {
    // allow negative expense via expense_amount instead
  }
  const revenueKind = String(input.revenueKind || "settled").toLowerCase();
  if (!KINDS.has(revenueKind)) throw new Error("invalid revenue kind");
  const entryDate = String(input.entryDate || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(entryDate)) {
    throw new Error("date required (YYYY-MM-DD)");
  }
  const expenseAmount = Number(input.expenseAmount || 0);
  if (!Number.isFinite(expenseAmount) || expenseAmount < 0) {
    throw new Error("expense amount must be >= 0");
  }
  const entryId = newId("inc");
  const now = new Date().toISOString();
  const sourceId = String(input.sourceId || "manual");
  getDbInternal()
    .prepare(
      `INSERT INTO manual_income_entries
       (entry_id, source_id, source_label, amount, entry_date, revenue_kind, expense_amount, currency, notes, is_manual, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    )
    .run(
      entryId,
      sourceId,
      sourceLabel,
      amount,
      entryDate.slice(0, 10),
      revenueKind,
      expenseAmount,
      String(input.currency || "USD").slice(0, 8),
      String(input.notes || "").slice(0, 1000),
      now,
      now,
    );
  recordActivity({
    kind: "manual_income_added",
    summary: `Manual income entry: ${sourceLabel} ${amount} (${revenueKind})`,
  });
  return getDbInternal()
    .prepare("SELECT * FROM manual_income_entries WHERE entry_id = ?")
    .get(entryId);
}

function sumManualByKind(kind) {
  ensure();
  const row = getDbInternal()
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS s, COALESCE(SUM(expense_amount), 0) AS e
       FROM manual_income_entries WHERE revenue_kind = ?`,
    )
    .get(kind);
  return { amount: row?.s || 0, expenses: row?.e || 0 };
}

/**
 * @returns {import('./income-providers.js').IncomeSourceAdapter[]}
 */
export function listIncomeSources() {
  const manualReady = getSchemaVersion() >= 4;
  const settled = manualReady ? sumManualByKind("settled") : { amount: 0, expenses: 0 };
  const pending = manualReady ? sumManualByKind("pending") : { amount: 0, expenses: 0 };
  const estimated = manualReady ? sumManualByKind("estimated") : { amount: 0, expenses: 0 };
  const hasManual =
    manualReady &&
    (settled.amount !== 0 ||
      pending.amount !== 0 ||
      estimated.amount !== 0 ||
      settled.expenses !== 0);

  return INCOME_SOURCE_CATALOG.map((s) => {
    if (s.sourceId === "manual") {
      return {
        sourceId: s.sourceId,
        sourceName: s.sourceName,
        sourceType: s.sourceType,
        connectionStatus: hasManual ? "CONNECTED" : "NOT_CONNECTED",
        actualSettled: hasManual ? settled.amount : null,
        pending: hasManual ? pending.amount : null,
        estimated: hasManual ? estimated.amount : null,
        expenses: hasManual ? settled.expenses + pending.expenses + estimated.expenses : null,
        netProfit: hasManual
          ? settled.amount - settled.expenses
          : null,
        lastSync: hasManual ? new Date().toISOString() : null,
        syncStatus: hasManual ? "OK" : "NONE",
        error: null,
        isDemo: false,
        isManual: true,
        connectionNote: hasManual
          ? "MANUAL entries (not provider-verified)"
          : "Available — Add Entry",
      };
    }
    return {
      sourceId: s.sourceId,
      sourceName: s.sourceName,
      sourceType: s.sourceType,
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
      isManual: false,
      connectionNote: "CONNECTION NOT CONFIGURED — coming next",
    };
  });
}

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
    // Net from settled only
    netProfit: sum("actualSettled") - sum("expenses"),
    label: "CONNECTED (includes MANUAL when present)",
  };
}

export function providerConnectStatus(sourceId) {
  const src = INCOME_SOURCE_CATALOG.find((s) => s.sourceId === sourceId);
  if (!src) return { ok: false, detail: "unknown source" };
  if (sourceId === "manual") {
    return { ok: true, detail: "MANUAL entry form available", configured: true };
  }
  return {
    ok: false,
    detail: "COMING NEXT / CONNECTION NOT CONFIGURED",
    configured: false,
    adapterReady: false,
  };
}
