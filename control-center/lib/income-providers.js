/**
 * Income / passive-revenue provider adapter architecture (Stage B + C).
 * Manual entries durable; external providers read-only when configured.
 * ACTUAL never includes PENDING or ESTIMATED.
 */
import { getDbInternal, getSchemaVersion } from "./db.js";
import { newId } from "./security.js";
import { recordActivity } from "./activity.js";
import {
  resolveProviderUx,
  PROVIDER_POSTURE,
  INCOME_PROVIDER_WRITE_AUTHORITY,
  RAW_PROVIDER_SECRETS_IN_CONTROL_CENTER_DB,
  RAW_PROVIDER_SECRETS_IN_LOGS,
  RAW_PROVIDER_SECRETS_IN_CLIENT,
  UNVERIFIED_CURRENCY_CONVERSION_ALLOWED,
  STALE_PROVIDER_DATA_MARKED_STALE,
  LIVE_SPEND_EXECUTION,
  LIVE_PUBLISH_EXECUTION,
} from "./provider-adapters.js";
import { getProviderMeta } from "./provider-sync.js";

/** @typedef {'NOT_CONNECTED' | 'CONNECTED' | 'ERROR' | 'SYNCING' | 'DEMO' | 'NOT_CONFIGURED' | 'AUTH_REQUIRED' | 'UNSUPPORTED' | 'MANUAL_ONLY' | 'WAITING_FOR_HUMAN_CONFIGURATION'} ConnectionStatus */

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
export const FINANCIAL_PROVIDER_ARCHITECTURE = "adapter-stage-c";
export const ESTIMATED_COUNTS_AS_ACTUAL = false;
export const PENDING_COUNTS_AS_ACTUAL = false;
export {
  INCOME_PROVIDER_WRITE_AUTHORITY,
  RAW_PROVIDER_SECRETS_IN_CONTROL_CENTER_DB,
  RAW_PROVIDER_SECRETS_IN_LOGS,
  RAW_PROVIDER_SECRETS_IN_CLIENT,
  UNVERIFIED_CURRENCY_CONVERSION_ALLOWED,
  STALE_PROVIDER_DATA_MARKED_STALE,
  LIVE_SPEND_EXECUTION,
  LIVE_PUBLISH_EXECUTION,
  PROVIDER_POSTURE,
};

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
    const ux = resolveProviderUx(s.sourceId);
    const meta = getSchemaVersion() >= 5 ? getProviderMeta(s.sourceId) : null;

    if (s.sourceId === "manual") {
      return {
        sourceId: s.sourceId,
        sourceName: s.sourceName,
        sourceType: s.sourceType,
        connectionStatus: hasManual ? "CONNECTED" : "MANUAL_ONLY",
        actualSettled: hasManual ? settled.amount : null,
        pending: hasManual ? pending.amount : null,
        estimated: hasManual ? estimated.amount : null,
        expenses: hasManual
          ? settled.expenses + pending.expenses + estimated.expenses
          : null,
        netProfit: hasManual ? settled.amount - settled.expenses : null,
        lastSync: hasManual ? new Date().toISOString() : null,
        lastSuccessAt: hasManual ? new Date().toISOString() : null,
        syncStatus: hasManual ? "OK" : "NONE",
        error: null,
        freshness: hasManual ? "FRESH" : "UNKNOWN",
        isDemo: false,
        isManual: true,
        currency: "USD",
        accountLabel: ux.accountLabel,
        scopeSummary: ux.scopeSummary,
        actions: ux.actions,
        connectionNote: hasManual
          ? "MANUAL entries (not provider-verified)"
          : ux.connectionNote,
      };
    }

    const freshness = meta?.freshness || "UNKNOWN";
    const statusFromMeta = meta?.connection_status;
    const connectionStatus = statusFromMeta || ux.connectionStatus;
    const stale =
      STALE_PROVIDER_DATA_MARKED_STALE && freshness === "STALE"
        ? "STALE — last successful sync preserved; not treated as current"
        : null;

    return {
      sourceId: s.sourceId,
      sourceName: s.sourceName,
      sourceType: s.sourceType,
      connectionStatus,
      actualSettled: null, // never invent
      pending: null,
      estimated: null,
      expenses: null,
      netProfit: null,
      lastSync: meta?.last_sync_at || null,
      lastSuccessAt: meta?.last_success_at || null,
      syncStatus: meta?.last_error ? "ERROR" : meta?.last_sync_at ? "OK" : "NONE",
      error: meta?.last_error || null,
      freshness,
      isDemo: false,
      isManual: false,
      currency: meta?.currency || "USD",
      accountLabel: meta?.account_label || ux.accountLabel,
      scopeSummary: ux.scopeSummary,
      actions: ux.actions,
      connectionNote: stale || meta?.last_error || ux.connectionNote,
    };
  });
}

export function aggregateIncome(sources) {
  // Only CONNECTED sources with numeric settled count toward ACTUAL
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
    netProfit: sum("actualSettled") - sum("expenses"),
    label: "CONNECTED (includes MANUAL when present)",
  };
}

export function providerConnectStatus(sourceId) {
  const src = INCOME_SOURCE_CATALOG.find((s) => s.sourceId === sourceId);
  if (!src) return { ok: false, detail: "unknown source" };
  const ux = resolveProviderUx(sourceId);
  return {
    ok: ux.configured || ux.actions.addEntry,
    detail: ux.connectionNote,
    configured: ux.configured,
    adapterReady: ux.adapterReady,
    connectionStatus: ux.connectionStatus,
    actions: ux.actions,
  };
}

export function providerCounts() {
  const sources = listIncomeSources();
  return {
    connected: sources.filter((s) => s.connectionStatus === "CONNECTED").length,
    waiting: sources.filter((s) =>
      ["WAITING_FOR_HUMAN_CONFIGURATION", "AUTH_REQUIRED", "NOT_CONFIGURED"].includes(
        s.connectionStatus,
      ),
    ).length,
    unsupported: sources.filter((s) =>
      ["UNSUPPORTED", "MANUAL_ONLY"].includes(s.connectionStatus),
    ).length,
  };
}
