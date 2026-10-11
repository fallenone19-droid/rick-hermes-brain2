/**
 * Read-only money ledger.
 * Sales, views, and settled revenue by platform.
 * Per-avenue profit = settled revenue − spend when both figures are known.
 * Sample, fixture, and demo rows are ignored. Pending and estimated never
 * count as revenue. API tokens are never copied into the result.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { getDbInternal, getSchemaVersion } from "./db.js";
import { escapeHtml } from "./html.js";

export const MONEY_LEDGER_READ_ONLY = true;
export const LEDGER_GRANTS_SPENDING_AUTHORITY = false;
export const LEDGER_PRINTS_API_TOKENS = false;
export const FIXTURE_COUNTS_AS_REAL = false;
export const ESTIMATED_COUNTS_AS_LEDGER_REVENUE = false;
export const PENDING_COUNTS_AS_LEDGER_REVENUE = false;

const REAL_SOURCES = new Set(["LIVE", "LIVE_PLATFORM_DATA", "MANUAL", "MANUAL_INPUT"]);
const REJECTED_SOURCES = new Set([
  "SAMPLE",
  "FIXTURE",
  "TEST",
  "DEMO",
  "IMPORT",
  "UNKNOWN",
]);

const PROVIDER_PLATFORM = {
  youtube_ads: "YouTube",
  books_kdp: "KDP",
  affiliate: "Affiliate",
  merch_store: "Etsy",
  creator_brand: "Creator brand",
  websites: "Websites",
  sponsorships: "Sponsorships",
  digital_products: "Digital products",
  manual: "Manual",
  etsy: "Etsy",
  youtube: "YouTube",
  tiktok: "TikTok",
  facebook: "Facebook",
  kdp: "KDP",
};

export function redactLedgerText(input) {
  let out = String(input ?? "");
  out = out.replace(/\b(Bearer\s+)\S+/gi, "$1[REDACTED]");
  out = out.replace(
    /\b([A-Z0-9_]*(?:TOKEN|SECRET|API_KEY|PASSWORD|CLIENT_ID)[A-Z0-9_]*)(\s*[=:]\s*)(\S+)/gi,
    "$1$2[REDACTED]",
  );
  out = out.replace(/\b(?:sk-|ghp_|xox[baprs]-|ya29\.)\S+/gi, "[REDACTED]");
  return out;
}

function labelForPlatform(raw) {
  return redactLedgerText(String(raw || ""))
    .replace(
      /\b[A-Z0-9_]*(?:TOKEN|SECRET|API_KEY|PASSWORD|CLIENT_ID)[A-Z0-9_]*\s*[=:]\s*\[REDACTED\]/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
}

export function platformName(raw) {
  const key = labelForPlatform(raw);
  if (!key) return "Manual";
  const lower = key.toLowerCase();
  if (PROVIDER_PLATFORM[lower]) return PROVIDER_PLATFORM[lower];
  if (/\byoutube\b/.test(lower)) return "YouTube";
  if (/\betsy\b/.test(lower) || /\bmerch\b/.test(lower)) return "Etsy";
  if (/\btiktok\b/.test(lower)) return "TikTok";
  if (/\bfacebook\b/.test(lower) || lower === "meta") return "Facebook";
  if (/\bkdp\b/.test(lower) || lower === "books") return "KDP";
  if (/\bgoogle ads\b/.test(lower) || lower === "ads" || lower === "other") return "Ads";
  return key.slice(0, 80);
}

export function controlDeckDbPath() {
  if (process.env.CONTROL_DECK_DB_PATH) return process.env.CONTROL_DECK_DB_PATH;
  if (process.env.CONTROL_DECK_DATA_DIR) {
    return path.join(process.env.CONTROL_DECK_DATA_DIR, "app.db");
  }
  const here = path.dirname(fileURLToPath(import.meta.url));
  const sibling = path.resolve(here, "../../control-deck/data/app.db");
  return existsSync(sibling) ? sibling : null;
}

function emptyTotals() {
  return {
    sales: null,
    views: null,
    settledRevenue: null,
    pending: null,
    estimated: null,
    spend: null,
    profit: null,
    salesKnown: false,
    viewsKnown: false,
    settledKnown: false,
    pendingKnown: false,
    estimatedKnown: false,
    spendKnown: false,
    profitKnown: false,
    spendPartial: false,
  };
}

function emptyLedger(note) {
  return {
    readOnly: true,
    grantsSpendingAuthority: false,
    printsApiTokens: false,
    fixtureCountsAsReal: false,
    hasRealData: false,
    staleSkipped: 0,
    note: note ? redactLedgerText(note) : null,
    avenues: [],
    totals: emptyTotals(),
    thisMonth: emptyTotals(),
    month: currentMonth(),
  };
}

function currentMonth(now = new Date()) {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

function isRealSource(source, upstream) {
  const s = String(source || "").toUpperCase();
  const u = String(upstream || "").toUpperCase();
  if (REJECTED_SOURCES.has(s) || REJECTED_SOURCES.has(u)) return false;
  return REAL_SOURCES.has(s) || REAL_SOURCES.has(u);
}

function asNumber(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function centsToDollars(value) {
  const n = asNumber(value);
  return n == null ? null : n / 100;
}

function addKnown(bucket, key, value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  bucket[key] = (bucket[key] ?? 0) + value;
  return true;
}

function freshAvenue(name) {
  return {
    platform: name,
    sales: null,
    views: null,
    settled: null,
    pending: null,
    estimated: null,
    spend: null,
    spendPartial: false,
    profit: null,
    observedAt: null,
    origins: [],
    deckSettled: false,
  };
}

function touchObserved(avenue, stamp) {
  const value = stamp ? String(stamp) : "";
  if (!value) return;
  if (!avenue.observedAt || value > avenue.observedAt) avenue.observedAt = value;
}

function noteOrigin(avenue, origin) {
  if (origin && !avenue.origins.includes(origin)) avenue.origins.push(origin);
}

function monthOf(dateLike) {
  const value = String(dateLike || "");
  return /^\d{4}-\d{2}/.test(value) ? value.slice(0, 7) : null;
}

function providerMonth(period, fetchedAt, month) {
  const p = String(period || "");
  if (/^\d{4}-\d{2}/.test(p)) return p.slice(0, 7);
  if (p === "THIS_MONTH") return monthOf(fetchedAt);
  return null;
}

function detailIsFake(raw) {
  if (!raw) return false;
  try {
    const d = JSON.parse(raw);
    if (!d || typeof d !== "object") return false;
    if (d.isDemo || d.fixture) return true;
    const src = String(d.source || d.mode || "").toUpperCase();
    return REJECTED_SOURCES.has(src);
  } catch {
    return false;
  }
}

function readDeck(file) {
  if (!file || !existsSync(file)) return { sales: [], content: [], ads: [] };
  let db;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    const names = new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((row) => row.name),
    );
    const sales = names.has("sales")
      ? db
          .prepare(
            `SELECT platform, date, orders, revenue_cents, fees_cents, fulfillment_cents,
                    refunds_cents, source, upstream_source, retrieved_at
             FROM sales`,
          )
          .all()
      : [];
    const content = names.has("content_metrics")
      ? db
          .prepare(
            `SELECT platform, date, views, creator_revenue_cents, source, upstream_source, retrieved_at
             FROM content_metrics`,
          )
          .all()
      : [];
    const ads = names.has("ad_campaigns")
      ? db
          .prepare(
            `SELECT platform, date, spend_cents, source, upstream_source, retrieved_at
             FROM ad_campaigns`,
          )
          .all()
      : [];
    return { sales, content, ads };
  } catch (e) {
    return {
      sales: [],
      content: [],
      ads: [],
      note: redactLedgerText(e?.message || "deck unreadable"),
    };
  } finally {
    try {
      db?.close();
    } catch {
      /* read-only handle */
    }
  }
}

function finalizeAvenue(avenue) {
  const settledKnown = avenue.settled != null;
  const spendKnown = avenue.spend != null && !avenue.spendPartial;
  avenue.profit =
    settledKnown && spendKnown ? avenue.settled - avenue.spend : null;
  delete avenue.deckSettled;
  return avenue;
}

function rollup(avenues, month) {
  const totals = emptyTotals();
  const thisMonth = emptyTotals();
  let profitBlocked = false;
  let monthProfitBlocked = false;
  for (const avenue of avenues) {
    if (avenue.sales != null) {
      totals.sales = (totals.sales ?? 0) + avenue.sales;
      totals.salesKnown = true;
    }
    if (avenue.views != null) {
      totals.views = (totals.views ?? 0) + avenue.views;
      totals.viewsKnown = true;
    }
    if (avenue.settled != null) {
      totals.settledRevenue = (totals.settledRevenue ?? 0) + avenue.settled;
      totals.settledKnown = true;
    }
    if (avenue.pending != null) {
      totals.pending = (totals.pending ?? 0) + avenue.pending;
      totals.pendingKnown = true;
    }
    if (avenue.estimated != null) {
      totals.estimated = (totals.estimated ?? 0) + avenue.estimated;
      totals.estimatedKnown = true;
    }
    if (avenue.spend != null) {
      totals.spend = (totals.spend ?? 0) + avenue.spend;
      totals.spendKnown = true;
      if (avenue.spendPartial) totals.spendPartial = true;
    }
    const money = avenue.settled != null || avenue.spend != null;
    if (money && avenue.profit == null) profitBlocked = true;
    if (avenue.profit != null && !profitBlocked) {
      totals.profit = (totals.profit ?? 0) + avenue.profit;
    }

    const monthHit = avenue.monthBuckets?.[month];
    if (!monthHit) continue;
    if (monthHit.sales != null) {
      thisMonth.sales = (thisMonth.sales ?? 0) + monthHit.sales;
      thisMonth.salesKnown = true;
    }
    if (monthHit.views != null) {
      thisMonth.views = (thisMonth.views ?? 0) + monthHit.views;
      thisMonth.viewsKnown = true;
    }
    if (monthHit.settled != null) {
      thisMonth.settledRevenue = (thisMonth.settledRevenue ?? 0) + monthHit.settled;
      thisMonth.settledKnown = true;
    }
    if (monthHit.pending != null) {
      thisMonth.pending = (thisMonth.pending ?? 0) + monthHit.pending;
      thisMonth.pendingKnown = true;
    }
    if (monthHit.estimated != null) {
      thisMonth.estimated = (thisMonth.estimated ?? 0) + monthHit.estimated;
      thisMonth.estimatedKnown = true;
    }
    if (monthHit.spend != null) {
      thisMonth.spend = (thisMonth.spend ?? 0) + monthHit.spend;
      thisMonth.spendKnown = true;
      if (monthHit.spendPartial) thisMonth.spendPartial = true;
    }
    const monthMoney = monthHit.settled != null || monthHit.spend != null;
    const monthProfit =
      monthHit.settled != null && monthHit.spend != null && !monthHit.spendPartial
        ? monthHit.settled - monthHit.spend
        : null;
    if (monthMoney && monthProfit == null) monthProfitBlocked = true;
    if (monthProfit != null && !monthProfitBlocked) {
      thisMonth.profit = (thisMonth.profit ?? 0) + monthProfit;
    }
  }
  if (profitBlocked) totals.profit = null;
  else if (totals.profit != null) totals.profitKnown = true;
  if (monthProfitBlocked) thisMonth.profit = null;
  else if (thisMonth.profit != null) thisMonth.profitKnown = true;
  return { totals, thisMonth };
}

function ensureMonth(avenue, month) {
  if (!avenue.monthBuckets) avenue.monthBuckets = {};
  if (!avenue.monthBuckets[month]) {
    avenue.monthBuckets[month] = {
      sales: null,
      views: null,
      settled: null,
      pending: null,
      estimated: null,
      spend: null,
      spendPartial: false,
    };
  }
  return avenue.monthBuckets[month];
}

/**
 * @param {Map<string, object>} avenues
 * @param {string} name
 */
function lane(avenues, name) {
  const key = name || "Manual";
  if (!avenues.has(key)) avenues.set(key, freshAvenue(key));
  return avenues.get(key);
}

function applyMoney(avenue, field, value, whenMonth, month) {
  if (!addKnown(avenue, field, value)) return;
  if (whenMonth && whenMonth === month) addKnown(ensureMonth(avenue, month), field, value);
}

function applySpend(avenue, value, partial, whenMonth, month) {
  if (!addKnown(avenue, "spend", value)) return;
  if (partial) avenue.spendPartial = true;
  if (whenMonth && whenMonth === month) {
    const bucket = ensureMonth(avenue, month);
    addKnown(bucket, "spend", value);
    if (partial) bucket.spendPartial = true;
  }
}

export function buildMoneyLedger(now = new Date()) {
  const month = currentMonth(now);
  const avenues = new Map();
  let staleSkipped = 0;
  let note = null;

  const deck = readDeck(controlDeckDbPath());
  if (deck.note) note = deck.note;
  const deckSettledPlatforms = new Set();

  for (const row of deck.sales || []) {
    if (!isRealSource(row.source, row.upstream_source)) continue;
    const avenue = lane(avenues, platformName(row.platform));
    noteOrigin(avenue, "control-deck");
    touchObserved(avenue, row.retrieved_at || row.date);
    const when = monthOf(row.date);
    applyMoney(avenue, "sales", asNumber(row.orders), when, month);
    const revenue = centsToDollars(row.revenue_cents);
    applyMoney(avenue, "settled", revenue, when, month);
    if (revenue != null) {
      avenue.deckSettled = true;
      deckSettledPlatforms.add(avenue.platform);
    }
    const parts = [
      centsToDollars(row.fees_cents),
      centsToDollars(row.fulfillment_cents),
      centsToDollars(row.refunds_cents),
    ];
    const known = parts.filter((n) => n != null);
    if (known.length) {
      applySpend(
        avenue,
        known.reduce((sum, n) => sum + n, 0),
        known.length < parts.length,
        when,
        month,
      );
    }
  }

  for (const row of deck.content || []) {
    if (!isRealSource(row.source, row.upstream_source)) continue;
    const avenue = lane(avenues, platformName(row.platform));
    noteOrigin(avenue, "control-deck");
    touchObserved(avenue, row.retrieved_at || row.date);
    const when = monthOf(row.date);
    applyMoney(avenue, "views", asNumber(row.views), when, month);
    if (!avenue.deckSettled) {
      applyMoney(
        avenue,
        "settled",
        centsToDollars(row.creator_revenue_cents),
        when,
        month,
      );
    }
  }

  for (const row of deck.ads || []) {
    if (!isRealSource(row.source, row.upstream_source)) continue;
    const name =
      String(row.platform || "").toLowerCase() === "other"
        ? "Ads"
        : platformName(row.platform);
    const avenue = lane(avenues, name);
    noteOrigin(avenue, "control-deck");
    touchObserved(avenue, row.retrieved_at || row.date);
    applySpend(avenue, centsToDollars(row.spend_cents), false, monthOf(row.date), month);
  }

  if (getSchemaVersion() >= 4) {
    const manual = getDbInternal()
      .prepare("SELECT * FROM manual_income_entries")
      .all();
    for (const row of manual) {
      const sourceId = String(row.source_id || "manual");
      const name =
        sourceId === "manual"
          ? platformName(row.source_label || "Manual")
          : platformName(sourceId);
      const avenue = lane(avenues, name);
      noteOrigin(avenue, "manual");
      touchObserved(avenue, row.updated_at || row.entry_date);
      const when = monthOf(row.entry_date);
      const amount = asNumber(row.amount);
      const kind = String(row.revenue_kind || "settled").toLowerCase();
      if (kind === "settled") applyMoney(avenue, "settled", amount, when, month);
      else if (kind === "pending") applyMoney(avenue, "pending", amount, when, month);
      else if (kind === "estimated") applyMoney(avenue, "estimated", amount, when, month);
      const expense = asNumber(row.expense_amount);
      if (expense != null) applySpend(avenue, expense, false, when, month);
    }
  }

  const providersWithRevenue = new Set();
  if (getSchemaVersion() >= 7) {
    const records = getDbInternal()
      .prepare("SELECT * FROM provider_revenue_records WHERE is_current = 1")
      .all();
    for (const row of records) {
      if (String(row.validation_status || "").toUpperCase() === "INVALID") continue;
      if (String(row.freshness || "").toUpperCase() === "STALE") {
        staleSkipped += 1;
        continue;
      }
      if (detailIsFake(row.detail_json)) continue;
      const amount = asNumber(row.amount);
      if (amount == null) continue;
      const name = platformName(row.provider_id);
      if (deckSettledPlatforms.has(name) && String(row.data_class).toUpperCase() === "SETTLED") {
        continue;
      }
      const avenue = lane(avenues, name);
      noteOrigin(avenue, "provider");
      touchObserved(avenue, row.fetched_at);
      const when = providerMonth(row.period, row.fetched_at, month);
      const klass = String(row.data_class || "").toUpperCase();
      if (klass === "SETTLED") {
        applyMoney(avenue, "settled", amount, when, month);
        providersWithRevenue.add(row.provider_id);
      } else if (klass === "PENDING") {
        applyMoney(avenue, "pending", amount, when, month);
        providersWithRevenue.add(row.provider_id);
      } else if (klass === "ESTIMATED") {
        applyMoney(avenue, "estimated", amount, when, month);
        providersWithRevenue.add(row.provider_id);
      }
    }
  }

  if (getSchemaVersion() >= 6) {
    const rows = getDbInternal()
      .prepare(
        "SELECT * FROM financial_metric_provenance ORDER BY fetched_at DESC",
      )
      .all();
    const seen = new Set();
    for (const row of rows) {
      const field = String(row.field_name || "");
      const key = `${row.source_provider}|${field}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (String(row.availability || "") !== "AVAILABLE") continue;
      if (String(row.freshness || "").toUpperCase() === "STALE") {
        staleSkipped += 1;
        continue;
      }
      const amount = asNumber(row.amount);
      if (amount == null) continue;
      const name = platformName(row.source_provider);
      const avenue = lane(avenues, name);
      const when = providerMonth(row.data_period, row.fetched_at, month);
      if (field === "views" && avenue.views == null) {
        noteOrigin(avenue, "provenance");
        touchObserved(avenue, row.fetched_at);
        applyMoney(avenue, "views", amount, when, month);
      } else if (field === "orders" && avenue.sales == null) {
        noteOrigin(avenue, "provenance");
        touchObserved(avenue, row.fetched_at);
        applyMoney(avenue, "sales", amount, when, month);
      } else if (
        (field === "ad_spend" || field === "spend") &&
        avenue.spend == null
      ) {
        noteOrigin(avenue, "provenance");
        touchObserved(avenue, row.fetched_at);
        applySpend(avenue, amount, false, when, month);
      } else if (
        !providersWithRevenue.has(row.source_provider) &&
        !deckSettledPlatforms.has(name) &&
        field === "settledRevenue" &&
        avenue.settled == null
      ) {
        noteOrigin(avenue, "provenance");
        touchObserved(avenue, row.fetched_at);
        applyMoney(avenue, "settled", amount, when, month);
      }
    }
  }

  const list = [...avenues.values()]
    .map((avenue) => {
      const buckets = avenue.monthBuckets;
      const finalized = finalizeAvenue(avenue);
      finalized.monthBuckets = buckets;
      return finalized;
    })
    .filter(
      (avenue) =>
        avenue.sales != null ||
        avenue.views != null ||
        avenue.settled != null ||
        avenue.pending != null ||
        avenue.estimated != null ||
        avenue.spend != null,
    )
    .sort((a, b) => a.platform.localeCompare(b.platform));

  const { totals, thisMonth } = rollup(list, month);
  for (const avenue of list) delete avenue.monthBuckets;

  const hasRealData = list.length > 0;
  return {
    readOnly: true,
    grantsSpendingAuthority: false,
    printsApiTokens: false,
    fixtureCountsAsReal: false,
    hasRealData,
    staleSkipped,
    note,
    avenues: list,
    totals,
    thisMonth,
    month,
  };
}

export function ledgerCell(value, { money = false, partial = false } = {}) {
  if (value == null || !Number.isFinite(Number(value))) return "NO DATA";
  const text = money ? Number(value).toFixed(2) : String(value);
  return partial ? `${text} · PARTIAL` : text;
}

export function moneyLedgerTableHtml(ledger) {
  const rows = ledger?.avenues?.length
    ? ledger.avenues
        .map(
          (avenue) => `<tr>
        <td>${escapeHtml(avenue.platform)}</td>
        <td>${escapeHtml(ledgerCell(avenue.sales))}</td>
        <td>${escapeHtml(ledgerCell(avenue.views))}</td>
        <td>${escapeHtml(ledgerCell(avenue.settled, { money: true }))}</td>
        <td>${escapeHtml(ledgerCell(avenue.spend, { money: true, partial: avenue.spendPartial }))}</td>
        <td>${escapeHtml(ledgerCell(avenue.profit, { money: true }))}</td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="6">NO DATA</td></tr>`;
  return `<table class="kv">
    <thead><tr>
      <th>Platform</th><th>Sales</th><th>Views</th><th>Revenue</th><th>Spend</th><th>Profit / loss</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

export function avenueForProvider(ledger, sourceId) {
  if (!ledger?.avenues || sourceId === "manual") return null;
  const name = platformName(sourceId);
  return ledger.avenues.find((avenue) => avenue.platform === name) || null;
}
