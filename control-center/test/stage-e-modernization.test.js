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
      // Report and provider detail live on /reports and /income; Home links them in the nav.
      assert.match(home.body, /href="\/reports"/);
      assert.match(home.body, /href="\/income"/);
      const today = await httpRequest(base, "GET", "/reports?period=TODAY", { headers });
      assert.match(today.body, /Today's Report|This Month|TODAY/);
      const incomePage = await httpRequest(base, "GET", "/income", { headers });
      assert.match(incomePage.body, /Provider health|Freshness/);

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
      assert.match(approvals.body, /Waiting for you/);
      const history = await httpRequest(base, "GET", "/approvals?view=history", { headers });
      assert.equal(history.status, 200);
      assert.match(history.body, /Costs money\?|Publishes something\?|Changes security\?|Nothing in History yet/);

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

import {
  validateProviderPayload,
  verifyLiveProviderPayload,
  discoverProviderConfiguration,
  computeProviderHealth,
  INVALID_PROVIDER_PAYLOAD_COUNTS_AS_CURRENT,
  UNKNOWN_PROVIDER_STATE_COUNTS_AS_HEALTHY,
  RAW_PROVIDER_SECRETS_IN_CONTROL_CENTER_DB,
  RAW_PROVIDER_SECRETS_IN_LOGS,
  RAW_PROVIDER_SECRETS_IN_CLIENT,
} from "../lib/provider-payload.js";
import {
  upsertProviderRevenueRecord,
  reconcileProviderRevenue,
  DUPLICATE_PROVIDER_REVENUE_DOUBLE_COUNTED,
  ESTIMATED_COUNTS_AS_ACTUAL,
  PENDING_COUNTS_AS_ACTUAL,
  MANUAL_COUNTS_AS_PROVIDER_VERIFIED,
  UNVERIFIED_CURRENCY_CONVERSION_ALLOWED,
} from "../lib/provider-reconciliation.js";
import {
  createReportSnapshot,
  listReportSnapshots,
} from "../lib/report-snapshots.js";
import {
  buildGoalPerformanceReport,
  buildProjectComparison,
  buildProjectPerformanceReport,
} from "../lib/reporting-engine.js";
import {
  createPreparedAction,
  bindApprovalToPacket,
  revalidateActionPacket,
  tryExecutePreparedAction,
  STALE_ACTION_PACKET_EXECUTABLE,
  GENERIC_EXTERNAL_ACTION_EXECUTOR,
  APPROVAL_FOR_PACKET_A_CAN_EXECUTE_PACKET_B,
  prepareNextStepForProject,
} from "../lib/prepared-actions.js";
import {
  createBoundApproval,
  recordApprovalDecision,
  APPROVAL_BIND_REQUIRED,
} from "../lib/bound-approvals.js";
import { getTaskExecutionReadiness } from "../lib/task-readiness.js";
import { createManagedTask } from "../lib/task-mgmt.js";
import { createMoneyGoal } from "../lib/money-goals.js";
import { CONTROL_CENTER_USER_STATE_ATOMIC_WRITE } from "../lib/db.js";
import { SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES } from "../lib/sync-components.js";
import { EXTERNAL_RECOVERY_BOOTSTRAPPER } from "../lib/nav.js";

describe("control-center Stage E provider payload + reconciliation", () => {
  it("validates payloads and refuses invalid as current", () => {
    assert.equal(INVALID_PROVIDER_PAYLOAD_COUNTS_AS_CURRENT, false);
    assert.equal(UNKNOWN_PROVIDER_STATE_COUNTS_AS_HEALTHY, false);
    assert.equal(RAW_PROVIDER_SECRETS_IN_CONTROL_CENTER_DB, false);
    assert.equal(RAW_PROVIDER_SECRETS_IN_LOGS, false);
    assert.equal(RAW_PROVIDER_SECRETS_IN_CLIENT, false);

    const bad = validateProviderPayload({ amount: "twelve", forceInvalid: true });
    assert.equal(bad.status, "INVALID");
    assert.equal(bad.sanitized, null);

    const partial = validateProviderPayload({
      providerId: "youtube_ads",
      period: "THIS_MONTH",
      amount: 10,
      dataClass: "SETTLED",
      currency: "USD",
      fetchedAt: new Date().toISOString(),
    });
    assert.ok(["PARTIAL", "VALID"].includes(partial.status));
    const missingPeriod = validateProviderPayload({
      providerId: "youtube_ads",
      amount: 10,
      dataClass: "SETTLED",
      currency: "USD",
      fetchedAt: new Date().toISOString(),
    });
    assert.ok(["PARTIAL", "INVALID"].includes(missingPeriod.status));

    const stale = validateProviderPayload({
      providerId: "youtube_ads",
      period: "THIS_MONTH",
      fetchedAt: new Date().toISOString(),
      amount: null,
      availability: "NOT_AVAILABLE",
      freshness: "STALE",
      dataClass: "SETTLED",
      currency: "USD",
    });
    assert.equal(stale.status, "STALE");

    const ok = validateProviderPayload({
      providerId: "youtube_ads",
      period: "THIS_MONTH",
      fetchedAt: new Date().toISOString(),
      amount: null,
      availability: "NOT_AVAILABLE",
      freshness: "FRESH",
      metrics: { settledRevenue: { value: null, availability: "NOT_AVAILABLE" } },
    });
    assert.equal(ok.status, "VALID");
  });

  it("discovers config without secret values + live verify waiting", async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.YOUTUBE_CLIENT_ID;
    delete process.env.YOUTUBE_ACCESS_TOKEN;
    delete process.env.ETSY_CLIENT_ID;
    delete process.env.ETSY_ACCESS_TOKEN;
    const cfg = discoverProviderConfiguration();
    const yt = cfg.find((c) => c.PROVIDER_ID === "youtube_ads");
    assert.equal(yt.CONFIGURATION_PRESENT, false);
    assert.equal(yt.BLOCKER, "WAITING_FOR_HUMAN_CONFIGURATION");
    assert.ok(!JSON.stringify(cfg).match(/sk-[A-Za-z0-9]{10,}/));
    const live = await verifyLiveProviderPayload("youtube_ads");
    assert.equal(live.LIVE_PAYLOAD_VERIFICATION, "WAITING_FOR_CONFIGURATION");
    const unsup = await verifyLiveProviderPayload("books_kdp");
    assert.equal(unsup.LIVE_PAYLOAD_VERIFICATION, "UNSUPPORTED");
  });

  it("reconciles without double counting and preserves classes", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-e-rec-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
    assert.equal(DUPLICATE_PROVIDER_REVENUE_DOUBLE_COUNTED, false);
    assert.equal(ESTIMATED_COUNTS_AS_ACTUAL, false);
    assert.equal(PENDING_COUNTS_AS_ACTUAL, false);
    assert.equal(MANUAL_COUNTS_AS_PROVIDER_VERIFIED, false);
    assert.equal(UNVERIFIED_CURRENCY_CONVERSION_ALLOWED, false);

    const a = upsertProviderRevenueRecord({
      providerId: "merch_store",
      period: "2026-09",
      amount: 100,
      currency: "USD",
      dataClass: "SETTLED",
      fetchedAt: new Date().toISOString(),
      freshness: "FRESH",
    });
    assert.equal(a.quarantined, false);
    const b = upsertProviderRevenueRecord({
      providerId: "merch_store",
      period: "2026-09",
      amount: 110,
      currency: "USD",
      dataClass: "SETTLED",
      fetchedAt: new Date().toISOString(),
      freshness: "FRESH",
    });
    assert.equal(b.revised, true);
    const rec = reconcileProviderRevenue("merch_store");
    assert.equal(rec.settledActual, 110);
    assert.equal(rec.doubleCounted, false);
    assert.equal(rec.uniqueKeys, 1);

    upsertProviderRevenueRecord({
      providerId: "merch_store",
      period: "2026-09-pending",
      amount: 50,
      currency: "USD",
      dataClass: "PENDING",
      fetchedAt: new Date().toISOString(),
    });
    const rec2 = reconcileProviderRevenue("merch_store");
    assert.equal(rec2.settledActual, 110);
    assert.equal(rec2.pending, 50);

    const inv = upsertProviderRevenueRecord({
      providerId: "merch_store",
      period: "bad",
      amount: "nope",
      forceInvalid: true,
      dataClass: "SETTLED",
    });
    // forceInvalid goes through validateProviderPayload via input shape
    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("provider health never promotes UNKNOWN to HEALTHY", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-e-hlth-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.YOUTUBE_ACCESS_TOKEN;
    const h = computeProviderHealth("youtube_ads");
    assert.notEqual(h.health, "HEALTHY");
    assert.ok(["WAITING_FOR_HUMAN", "NOT_CONNECTED", "UNKNOWN"].includes(h.health));
    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });
});

describe("control-center Stage E reporting + goals + packets", () => {
  it("goal report uses settled-only progress", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-e-goal-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
    createManualIncomeEntry({
      sourceLabel: "Books",
      amount: 80,
      entryDate: "2026-09-10",
      revenueKind: "settled",
    });
    createManualIncomeEntry({
      sourceLabel: "Books",
      amount: 40,
      entryDate: "2026-09-11",
      revenueKind: "estimated",
    });
    const goal = createMoneyGoal({
      goalName: "Sept",
      targetAmount: 1000,
      startDate: "2026-09-01",
      deadline: "2026-09-30",
      status: "ACTIVE",
    });
    const report = buildGoalPerformanceReport(goal.goalId);
    assert.equal(report.goals[0].SETTLED_ACTUAL, 80);
    assert.equal(report.goals[0].ESTIMATED, 40);
    assert.ok(["AHEAD_OF_PACE", "ON_PACE", "BELOW_PACE", "UNKNOWN"].includes(report.goals[0].PACE_STATUS));
    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("project comparison returns INSUFFICIENT_DATA when incomplete", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-e-cmp-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
    const cmp = buildProjectComparison("THIS_MONTH");
    assert.equal(cmp.status, "INSUFFICIENT_DATA");
    assert.equal(cmp.bestProjectScore, null);
    const snap = createReportSnapshot("EXECUTIVE", { period: "TODAY" });
    assert.equal(snap.overridesLiveCanon, false);
    assert.ok(listReportSnapshots("EXECUTIVE").length >= 1);
    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("action packets v2: bind, stale, cross-packet deny, sensitive non-exec", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-e-pkt-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
    assert.equal(STALE_ACTION_PACKET_EXECUTABLE, false);
    assert.equal(GENERIC_EXTERNAL_ACTION_EXECUTOR, false);
    assert.equal(APPROVAL_FOR_PACKET_A_CAN_EXECUTE_PACKET_B, false);
    assert.equal(APPROVAL_BIND_REQUIRED, true);
    assert.equal(CONTROL_CENTER_USER_STATE_ATOMIC_WRITE, true);
    assert.equal(SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES, "NO");
    assert.match(EXTERNAL_RECOVERY_BOOTSTRAPPER, /rick-canonical-sync\.ps1/);

    const packet = createPreparedAction({
      actionType: "ORDINARY_LOCAL",
      target: "task:demo",
      authorityClass: "ORDINARY",
      expectedEffect: "local only",
      status: "PREPARED",
    });
    assert.ok(packet.ACTION_ID);
    assert.ok(packet.materialFingerprint);

    const approval = createBoundApproval({
      actionType: "ORDINARY_LOCAL",
      resourceTarget: `action:${packet.actionId}`,
      requestedAction: "Approve ordinary local",
      authorityClass: "ORDINARY",
      bounds: { actionId: packet.actionId },
    });
    bindApprovalToPacket(packet.actionId, approval.approvalId);
    recordApprovalDecision(approval.approvalId, "APPROVE", { actor: "michael" });

    const other = createPreparedAction({
      actionType: "ORDINARY_LOCAL",
      target: "task:other",
      status: "PREPARED",
    });
    const wrong = createBoundApproval({
      actionType: "ORDINARY_LOCAL",
      resourceTarget: `action:${other.actionId}`,
      requestedAction: "Wrong packet",
      bounds: { actionId: other.actionId },
    });
    assert.throws(() => bindApprovalToPacket(packet.actionId, wrong.approvalId));

    const staleCheck = revalidateActionPacket(packet.actionId, { target: "task:changed" });
    assert.equal(staleCheck.ok, false);
    assert.equal(staleCheck.reapprovalRequired, true);

    const sens = createPreparedAction({
      actionType: "SPEND",
      target: "ads:buy",
      authorityClass: "REQUIRES_APPROVAL",
      status: "APPROVED_NOT_EXECUTED",
    });
    const exec = tryExecutePreparedAction(sens.actionId);
    assert.equal(exec.executed, false);

    const prep = prepareNextStepForProject({ project: "books", sensitive: true });
    assert.equal(prep.executed, false);
    assert.ok(prep.approval);

    const task = createManagedTask({
      title: "Ordinary draft",
      authorityClass: "ORDINARY_LOCAL_WORK",
      ready: true,
    });
    const ready = getTaskExecutionReadiness(task.id);
    assert.ok(ready.NEXT_ALLOWED_ACTION);

    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });
});
