import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { closeDb, getDbInternal, runMigrations } from "../lib/db.js";
import {
  LEDGER_PRINTS_API_TOKENS,
  LEDGER_GRANTS_SPENDING_AUTHORITY,
  FIXTURE_COUNTS_AS_REAL,
  buildMoneyLedger,
  redactLedgerText,
} from "../lib/money-ledger.js";
import { createManualIncomeEntry } from "../lib/income-providers.js";
import { createMoneyGoal, goalProgress, monthlyIncomeTarget } from "../lib/money-goals.js";
import { budgetPageHtml, incomePageHtml, moneyGoalsPageHtml } from "../lib/stage-a-pages.js";
import { navPageReadiness } from "../lib/nav.js";

const SECRET = "ledger-token-do-not-print-9f3a";

function useDataDir() {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-ledger-"));
  process.env.CONTROL_CENTER_DATA_DIR = dir;
  closeDb();
  runMigrations();
  return dir;
}

function deckFile() {
  const dir = mkdtempSync(path.join(tmpdir(), "deck-ledger-"));
  const file = path.join(dir, "app.db");
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE settings (key TEXT, value TEXT);
    CREATE TABLE sales (
      platform TEXT, date TEXT, orders REAL, revenue_cents INTEGER,
      fees_cents INTEGER, fulfillment_cents INTEGER, refunds_cents INTEGER,
      source TEXT, upstream_source TEXT, retrieved_at TEXT
    );
    CREATE TABLE content_metrics (
      platform TEXT, date TEXT, views REAL, creator_revenue_cents INTEGER,
      source TEXT, upstream_source TEXT, retrieved_at TEXT
    );
    CREATE TABLE ad_campaigns (
      platform TEXT, date TEXT, spend_cents INTEGER,
      source TEXT, upstream_source TEXT, retrieved_at TEXT
    );
  `);
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run(
    "analytics_bearer_token",
    SECRET,
  );
  db.prepare(
    `INSERT INTO sales (platform, date, orders, revenue_cents, fees_cents, fulfillment_cents, refunds_cents, source, upstream_source, retrieved_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run("Etsy", "2026-10-02", 4, 2500, 300, 0, 0, "LIVE", "LIVE_PLATFORM_DATA", "2026-10-02T12:00:00Z");
  db.prepare(
    `INSERT INTO sales (platform, date, orders, revenue_cents, fees_cents, fulfillment_cents, refunds_cents, source, upstream_source, retrieved_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run("Etsy", "2026-10-02", 99, 999900, 0, 0, 0, "FIXTURE", "FIXTURE", "2026-10-02T12:00:00Z");
  db.prepare(
    `INSERT INTO sales (platform, date, orders, revenue_cents, fees_cents, fulfillment_cents, refunds_cents, source, upstream_source, retrieved_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run("Etsy", "2026-09-01", 2, 5000, 0, 0, 0, "SAMPLE", "SAMPLE", "2026-09-01T00:00:00Z");
  db.prepare(
    `INSERT INTO content_metrics (platform, date, views, creator_revenue_cents, source, upstream_source, retrieved_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run("YouTube", "2026-10-03", 1200, null, "LIVE", "LIVE_PLATFORM_DATA", "2026-10-03T00:00:00Z");
  db.prepare(
    `INSERT INTO content_metrics (platform, date, views, creator_revenue_cents, source, upstream_source, retrieved_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run("YouTube", "2026-10-03", 8400, null, "FIXTURE", "FIXTURE", "2026-10-03T00:00:00Z");
  db.prepare(
    `INSERT INTO ad_campaigns (platform, date, spend_cents, source, upstream_source, retrieved_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run("Other", "2026-10-04", 500, "MANUAL", "MANUAL_INPUT", "2026-10-04T00:00:00Z");
  db.close();
  return file;
}

describe("money ledger", () => {
  it("holds the read-only walls", () => {
    assert.equal(LEDGER_PRINTS_API_TOKENS, false);
    assert.equal(LEDGER_GRANTS_SPENDING_AUTHORITY, false);
    assert.equal(FIXTURE_COUNTS_AS_REAL, false);
    assert.equal(redactLedgerText(`ETSY_ACCESS_TOKEN=${SECRET}`).includes(SECRET), false);
  });

  it("says NO DATA until real rows exist", () => {
    useDataDir();
    delete process.env.CONTROL_DECK_DB_PATH;
    const ledger = buildMoneyLedger(new Date("2026-10-11T00:00:00Z"));
    assert.equal(ledger.hasRealData, false);
    assert.equal(ledger.printsApiTokens, false);
    const income = incomePageHtml();
    const budget = budgetPageHtml();
    const goals = moneyGoalsPageHtml();
    assert.match(income, /Money ledger/);
    assert.match(income, /NO DATA/);
    assert.match(budget, /NO DATA/);
    assert.match(budget, /BOG CLOSED/);
    assert.match(goals, /Michael sets this target/);
    assert.match(goals, /Monthly income target/);
    assert.equal(navPageReadiness("/budget").kind, "NO_DATA");
    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("rolls live sales, views, revenue, and per-avenue profit without fixtures or tokens", () => {
    useDataDir();
    process.env.ETSY_ACCESS_TOKEN = SECRET;
    process.env.CONTROL_DECK_DB_PATH = deckFile();
    try {
    rollLiveCase();
    } finally {
      delete process.env.ETSY_ACCESS_TOKEN;
      delete process.env.CONTROL_DECK_DB_PATH;
      closeDb();
      delete process.env.CONTROL_CENTER_DATA_DIR;
    }
  });
});

function rollLiveCase() {
    createManualIncomeEntry({
      sourceLabel: `Shop ETSY_ACCESS_TOKEN=${SECRET}`,
      amount: 80,
      entryDate: "2026-10-05",
      revenueKind: "settled",
      expenseAmount: 30,
      notes: `Bearer ${SECRET}`,
    });
    createManualIncomeEntry({
      sourceLabel: "KDP",
      amount: 999,
      entryDate: "2026-10-05",
      revenueKind: "estimated",
      expenseAmount: 0,
    });
    const now = "2026-10-11T00:00:00.000Z";
    getDbInternal()
      .prepare(
        `INSERT INTO provider_revenue_records
         (record_id, provider_id, stable_key, period, amount, currency, data_class, validation_status, freshness, fetched_at, is_current, account_label, detail_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'USD', 'SETTLED', 'VALID', 'FRESH', ?, 1, 'shop', ?, ?, ?)`,
      )
      .run(
        "prev_dup",
        "merch_store",
        "merch|dup",
        "THIS_MONTH",
        99,
        now,
        JSON.stringify({ note: SECRET }),
        now,
        now,
      );
    const ledger = buildMoneyLedger(new Date(now));
    const dumped = JSON.stringify(ledger);
    assert.equal(dumped.includes(SECRET), false);
    assert.equal(dumped.includes("8400"), false);
    assert.equal(dumped.includes("9999"), false);
    const etsy = ledger.avenues.find((row) => row.platform === "Etsy");
    const youtube = ledger.avenues.find((row) => row.platform === "YouTube");
    const ads = ledger.avenues.find((row) => row.platform === "Ads");
    const shop = ledger.avenues.find((row) => row.platform.startsWith("Shop"));
    assert.ok(etsy);
    assert.equal(etsy.sales, 4);
    assert.equal(etsy.settled, 25);
    assert.equal(etsy.spend, 3);
    assert.equal(etsy.profit, 22);
    assert.equal(youtube.views, 1200);
    assert.equal(youtube.settled, null);
    assert.equal(ads.spend, 5);
    assert.equal(ads.profit, null);
    assert.equal(shop.settled, 80);
    assert.equal(shop.spend, 30);
    assert.equal(shop.profit, 50);
    assert.equal(shop.platform.includes(SECRET), false);
    const kdp = ledger.avenues.find((row) => row.platform === "KDP");
    assert.equal(kdp.estimated, 999);
    assert.equal(kdp.settled, null);
    assert.equal(ledger.totals.settledRevenue, 105);
    assert.equal(ledger.thisMonth.settledRevenue, 105);
    assert.equal(ledger.fixtureCountsAsReal, false);

    const goal = createMoneyGoal({
      goalName: "October",
      targetAmount: 200,
      timePeriod: "monthly",
    });
    const progress = goalProgress(goal);
    assert.equal(progress.actualSettled, 105);
    assert.equal(progress.estimated, 999);
    assert.notEqual(progress.progressPct, 100);
    const target = monthlyIncomeTarget();
    assert.equal(target.setBy, "Michael");
    assert.equal(target.targetAmount, 200);

    const income = incomePageHtml();
    const budget = budgetPageHtml();
    const goals = moneyGoalsPageHtml();
    for (const html of [income, budget, goals, dumped]) {
      assert.equal(html.includes(SECRET), false);
    }
    assert.match(income, /Etsy/);
    assert.match(income, /1200/);
    assert.match(budget, />Ads<\/td>\s*<td>NO DATA<\/td>\s*<td>NO DATA<\/td>\s*<td>NO DATA<\/td>\s*<td>5\.00<\/td>/);
    assert.match(budget, /PLANNED BUDGET/);
    assert.match(goals, /October/);
    assert.match(goals, /200/);
    assert.equal(navPageReadiness("/budget").kind, "READY");
    assert.equal(navPageReadiness("/income").kind, "READY");
}
