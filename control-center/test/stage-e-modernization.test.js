import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  buildHomeBusinessSummary,
  buildExecutiveReport,
  getReconciliationDetails,
  NO_FAKE_FINANCIAL_DATA,
  REPORT_SNAPSHOT_OVERRIDES_LIVE_CANON,
} from "../lib/reporting-engine.js";
import { UNKNOWN_SYSTEM_STATE_COUNTS_AS_HEALTHY } from "../lib/modern-home.js";
import {
  CHAT_CAN_EXECUTE_SENSITIVE_EXTERNAL_ACTION,
  tryLocalReportAnswer,
  CHAT_CONTEXT_CONTAINS_RAW_SECRETS,
} from "../lib/rick-chat.js";
import { exportAs, DATA_EXPORT_CONTAINS_RAW_SECRETS } from "../lib/data-export.js";
import { listHumanAttentionItems, deriveAttentionUrgency } from "../lib/approvals-inbox.js";
import { SENSITIVE_EXTERNAL_ACTION_EXECUTION } from "../lib/prepared-actions.js";
import { runMigrations, closeDb, getSchemaVersion } from "../lib/db.js";
import { createManualIncomeEntry } from "../lib/income-providers.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "../lib/bog-gate-state.js";

describe("control-center Stage E wiring", () => {
  it("holds Stage E safety constants", () => {
    assert.equal(NO_FAKE_FINANCIAL_DATA, true);
    assert.equal(REPORT_SNAPSHOT_OVERRIDES_LIVE_CANON, false);
    assert.equal(UNKNOWN_SYSTEM_STATE_COUNTS_AS_HEALTHY, false);
    assert.equal(CHAT_CAN_EXECUTE_SENSITIVE_EXTERNAL_ACTION, false);
    assert.equal(CHAT_CONTEXT_CONTAINS_RAW_SECRETS, false);
    assert.equal(DATA_EXPORT_CONTAINS_RAW_SECRETS, false);
    assert.equal(SENSITIVE_EXTERNAL_ACTION_EXECUTION, false);
    assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");
  });

  it("builds home summary and executive report without inventing cash", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-e-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
    assert.ok(getSchemaVersion() >= 7);
    const home = buildHomeBusinessSummary();
    assert.equal(home.settledThisMonth, null);
    assert.ok(home.moneyFreshness);
    assert.ok(Array.isArray(home.providerHealth));
    assert.ok(Array.isArray(home.attention));
    const exec = buildExecutiveReport("THIS_MONTH");
    assert.equal(exec.actualSettledMoney, null);
    assert.equal(exec.noFakeData, true);
    createManualIncomeEntry({
      sourceLabel: "test",
      amount: 12.5,
      entryDate: new Date().toISOString().slice(0, 10),
      revenueKind: "settled",
    });
    const after = buildExecutiveReport("THIS_MONTH");
    assert.equal(after.actualSettledMoney, 12.5);
    assert.ok(Array.isArray(getReconciliationDetails()));
    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("answers local report questions deterministically", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-e-chat-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
    const today = tryLocalReportAnswer("today's business report");
    assert.ok(today && today.includes("Today's business report"));
    assert.ok(today.includes("NO DATA") || today.includes("Settled:"));
    const pending = tryLocalReportAnswer("pending income");
    assert.ok(pending && pending.includes("Pending income"));
    const approvals = tryLocalReportAnswer("what needs approval");
    assert.ok(approvals);
    const prepare = tryLocalReportAnswer("prepare the next step");
    assert.ok(prepare && /Prepared next ordinary step/i.test(prepare));
    assert.ok(/NOT executed/i.test(prepare));
    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("exports Stage E report kinds without secrets", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-e-exp-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
    for (const kind of [
      "executive_report",
      "goal_report",
      "project_report",
      "reconciliation",
    ]) {
      const out = exportAs(kind, "json");
      assert.equal(out.contentType.includes("json"), true);
      assert.doesNotMatch(out.body, /Bearer\s+[A-Za-z0-9._-]{12,}/);
      assert.doesNotMatch(out.body, /sk-[A-Za-z0-9]{10,}/);
    }
    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("exposes urgency and bound target on attention items", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-e-attn-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
    const items = listHumanAttentionItems();
    assert.ok(items.length >= 1);
    for (const i of items) {
      assert.ok(i.urgency);
      assert.ok("costsMoney" in i);
      assert.ok("publishes" in i);
      assert.ok("changesSecurity" in i);
      assert.ok(i.boundTarget || i.boundTo);
    }
    assert.equal(deriveAttentionUrgency({ changesSecurity: true }), "HIGH");
    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("serves /reports and home Stage E surfaces", async () => {
    await withTestServer(async ({ base }) => {
      const bare = await httpRequest(base, "GET", "/reports");
      assert.equal(bare.status, 302);

      const { cookie } = await login(base);
      const headers = { cookie };

      const home = await httpRequest(base, "GET", "/", { headers });
      assert.equal(home.status, 200);
      assert.match(home.body, /Today's Report|This Month/);
      assert.match(home.body, /BOG CLOSED|CLOSED/);
      assert.match(home.body, /PARKED_HUMAN/);
      assert.match(home.body, /Provider health|Freshness/);

      const reports = await httpRequest(base, "GET", "/reports?period=THIS_MONTH", {
        headers,
      });
      assert.equal(reports.status, 200);
      assert.match(reports.body, /Business Report|Executive Report|Live report/);
      assert.match(reports.body, /Create report snapshot/);

      const income = await httpRequest(base, "GET", "/income", { headers });
      assert.equal(income.status, 200);
      assert.match(income.body, /Provider reconciliation/);
      assert.match(income.body, /Source|Current\?|Revised\?/);

      const approvals = await httpRequest(base, "GET", "/approvals", { headers });
      assert.equal(approvals.status, 200);
      assert.match(approvals.body, /WHAT NEEDS ME/);
      assert.match(approvals.body, /Spend\?|Publish\?|Security\?/);

      const csrf = extractCsrf(reports.body);
      const snap = await httpRequest(base, "POST", "/reports/snapshot", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}&report_type=EXECUTIVE&period=THIS_MONTH`,
      });
      assert.equal(snap.status, 200);
      assert.match(snap.body, /Snapshot .* saved|evidence only/i);

      const exp = await httpRequest(
        base,
        "GET",
        "/export?kind=executive_report&format=json",
        { headers },
      );
      assert.equal(exp.status, 200);
      assert.match(exp.body, /EXECUTIVE|actualSettledMoney|reportType/);
    });
  });
});
