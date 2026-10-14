import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  FAKE_FINANCIAL_DATA_USED,
  ESTIMATED_COUNTS_AS_ACTUAL,
  PENDING_COUNTS_AS_ACTUAL,
  INCOME_PROVIDER_WRITE_AUTHORITY,
  RAW_PROVIDER_SECRETS_IN_CONTROL_CENTER_DB,
  RAW_PROVIDER_SECRETS_IN_CLIENT,
  UNVERIFIED_CURRENCY_CONVERSION_ALLOWED,
  STALE_PROVIDER_DATA_MARKED_STALE,
  LIVE_SPEND_EXECUTION,
  LIVE_PUBLISH_EXECUTION,
  listIncomeSources,
  createManualIncomeEntry,
} from "../lib/income-providers.js";
import {
  buildProviderCapabilityMatrix,
  matrixCounts,
  PROVIDER_SYNC_WRITE_ACTIONS,
} from "../lib/provider-capability-matrix.js";
import {
  FINANCIAL_DATA_PROVENANCE,
  MANUAL_COUNTS_AS_PROVIDER_VERIFIED,
  recordMetricProvenance,
  listMetricProvenance,
  displayMetric,
} from "../lib/financial-provenance.js";
import { syncProvider } from "../lib/provider-sync.js";
import {
  createManagedTask,
  transitionTask,
  listManagedTasks,
  TASK_STATUS_CHANGE_GRANTS_AUTHORITY,
} from "../lib/task-mgmt.js";
import { getTaskExecutionReadiness, TASK_READINESS_GRANTS_AUTHORITY } from "../lib/task-readiness.js";
import {
  createBoundApproval,
  recordApprovalDecision,
  markApprovalStale,
  markReapprovalRequired,
  revalidateApprovalBind,
  consumeBoundApproval,
  APPROVAL_BIND_REQUIRED,
  STALE_APPROVAL_CAN_EXECUTE,
  GENERIC_APPROVAL_EXECUTOR,
  APPROVAL_DECISION_AND_EXECUTION_SEPARATED,
} from "../lib/bound-approvals.js";
import {
  createPreparedAction,
  setPreparedActionStatus,
  assertPacketDoesNotExecute,
} from "../lib/prepared-actions.js";
import { computeGoalPace, buildDeepGoalStrategy, FORECAST_PRESENTED_AS_GUARANTEE } from "../lib/goal-pace.js";
import { createMoneyGoal, GOAL_PROGRESS_USES_SETTLED_REVENUE } from "../lib/money-goals.js";
import { getProjectAnalytics, listProjectAnalytics } from "../lib/project-analytics.js";
import { listActivity, ACTIVITY_EVENTS_SOURCE_REAL, recordActivity } from "../lib/activity.js";
import { buildSyncRepairView, SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES } from "../lib/sync-components.js";
import { EXTERNAL_RECOVERY_BOOTSTRAPPER } from "../lib/nav.js";
import {
  CHAT_CONTEXT_CONTAINS_RAW_SECRETS,
  RAW_PROVIDER_SECRETS_IN_CHAT_CONTEXT,
  CHAT_CAN_BYPASS_AUTHORITY,
  CHAT_TASK_CREATION_BYPASSES_AUTHORITY,
  createTaskFromChat,
} from "../lib/rick-chat.js";
import { UNKNOWN_SYSTEM_STATE_COUNTS_AS_HEALTHY } from "../lib/modern-home.js";
import { exportAs, DATA_EXPORT_CONTAINS_RAW_SECRETS } from "../lib/data-export.js";
import {
  CONTROL_CENTER_USER_STATE_ATOMIC_WRITE,
  runMigrations,
  closeDb,
  getSchemaVersion,
} from "../lib/db.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "../lib/bog-gate-state.js";

describe("control-center Stage D", () => {
  it("holds Stage D safety constants", () => {
    assert.equal(FAKE_FINANCIAL_DATA_USED, false);
    assert.equal(ESTIMATED_COUNTS_AS_ACTUAL, false);
    assert.equal(PENDING_COUNTS_AS_ACTUAL, false);
    assert.equal(INCOME_PROVIDER_WRITE_AUTHORITY, false);
    assert.equal(PROVIDER_SYNC_WRITE_ACTIONS, false);
    assert.equal(RAW_PROVIDER_SECRETS_IN_CONTROL_CENTER_DB, false);
    assert.equal(RAW_PROVIDER_SECRETS_IN_CLIENT, false);
    assert.equal(UNVERIFIED_CURRENCY_CONVERSION_ALLOWED, false);
    assert.equal(STALE_PROVIDER_DATA_MARKED_STALE, true);
    assert.equal(FINANCIAL_DATA_PROVENANCE, true);
    assert.equal(MANUAL_COUNTS_AS_PROVIDER_VERIFIED, false);
    assert.equal(LIVE_SPEND_EXECUTION, false);
    assert.equal(LIVE_PUBLISH_EXECUTION, false);
    assert.equal(GOAL_PROGRESS_USES_SETTLED_REVENUE, true);
    assert.equal(FORECAST_PRESENTED_AS_GUARANTEE, false);
    assert.equal(APPROVAL_BIND_REQUIRED, true);
    assert.equal(STALE_APPROVAL_CAN_EXECUTE, false);
    assert.equal(GENERIC_APPROVAL_EXECUTOR, false);
    assert.equal(APPROVAL_DECISION_AND_EXECUTION_SEPARATED, true);
    assert.equal(TASK_READINESS_GRANTS_AUTHORITY, false);
    assert.equal(TASK_STATUS_CHANGE_GRANTS_AUTHORITY, false);
    assert.equal(CHAT_CONTEXT_CONTAINS_RAW_SECRETS, false);
    assert.equal(RAW_PROVIDER_SECRETS_IN_CHAT_CONTEXT, false);
    assert.equal(CHAT_CAN_BYPASS_AUTHORITY, false);
    assert.equal(CHAT_TASK_CREATION_BYPASSES_AUTHORITY, false);
    assert.equal(UNKNOWN_SYSTEM_STATE_COUNTS_AS_HEALTHY, false);
    assert.equal(SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES, "NO");
    assert.equal(DATA_EXPORT_CONTAINS_RAW_SECRETS, false);
    assert.equal(CONTROL_CENTER_USER_STATE_ATOMIC_WRITE, true);
    assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");
    assert.match(EXTERNAL_RECOVERY_BOOTSTRAPPER, /rick-canonical-sync\.ps1/);
  });

  it("provider capability matrix + provenance + fixture sync", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-d-prov-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.YOUTUBE_ACCESS_TOKEN;
    delete process.env.ETSY_CLIENT_ID;
    closeDb();
    runMigrations();
    assert.ok(getSchemaVersion() >= 6);

    const matrix = buildProviderCapabilityMatrix();
    assert.equal(matrix.length, 9);
    const yt = matrix.find((m) => m.providerId === "youtube_ads");
    assert.equal(yt.status, "WAITING_FOR_HUMAN_CONFIGURATION");
    assert.ok(yt.setupInstructions.humanConfigurationRequired);
    assert.ok(yt.requiredSecretNames.length > 0);
    assert.ok(!JSON.stringify(yt).includes("sk-"));

    const counts = matrixCounts();
    assert.equal(counts.connected, 0);
    assert.equal(counts.waiting, 2);
    assert.equal(counts.unsupported, 7);

    const kdp = matrix.find((m) => m.providerId === "books_kdp");
    assert.equal(kdp.readOnlyApiSupported, false);
    assert.equal(kdp.status, "UNSUPPORTED");

    process.env.RICK_CC_PROVIDER_FIXTURE = "1";
    const sync = await syncProvider("youtube_ads", { allowFixture: true });
    assert.equal(sync.actualSettled, null);
    assert.equal(sync.metrics.settledRevenue.availability, "NOT_AVAILABLE");
    const prov = listMetricProvenance("youtube_ads");
    assert.ok(prov.length >= 1);
    assert.equal(prov[0].availability, "NOT_AVAILABLE");
    delete process.env.RICK_CC_PROVIDER_FIXTURE;

    const dm = displayMetric(null);
    assert.equal(dm.availability, "NOT_AVAILABLE");
    assert.equal(displayMetric(0).value, 0);

    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("goal pace + forecast labeling + settled-only progress", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-d-goal-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();

    createManualIncomeEntry({
      sourceLabel: "Books",
      amount: 100,
      entryDate: "2026-09-01",
      revenueKind: "settled",
    });
    createManualIncomeEntry({
      sourceLabel: "Books",
      amount: 50,
      entryDate: "2026-09-15",
      revenueKind: "pending",
    });
    const goal = createMoneyGoal({
      goalName: "$3k month",
      targetAmount: 3000,
      startDate: "2026-09-01",
      deadline: "2026-09-30",
      status: "ACTIVE",
    });
    const pace = computeGoalPace(goal);
    assert.equal(pace.settledActual, 100);
    assert.equal(pace.pending, 50);
    assert.ok(["ON_PACE", "BELOW_PACE", "AHEAD_OF_PACE", "UNKNOWN"].includes(pace.paceStatus));
    assert.equal(pace.forecast.label, "PROJECTION");
    assert.equal(pace.forecast.presentedAsGuarantee, false);
    assert.equal(pace.usesSettledRevenue, true);

    const strat = buildDeepGoalStrategy(goal.goalId);
    assert.ok(Array.isArray(strat.recommended));
    assert.ok(Array.isArray(strat.authorized));
    assert.equal(strat.grantsSpendingAuthority, false);

    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("bound approvals validity + reapproval + consume bookkeeping only", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-d-apr-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();

    const a = createBoundApproval({
      actionType: "MERGE_ORDINARY_PR",
      resourceTarget: "pr:1001",
      requestedAction: "human-merge",
      prHead: "aaa",
      diffHash: "hash1",
    });
    assert.equal(a.validityState, "VALID");

    assert.throws(
      () =>
        recordApprovalDecision(a.approvalId, "APPROVE", {
          expectedActionType: "SPEND_ADS",
        }),
      /UNRELATED/,
    );

    const tipFail = revalidateApprovalBind(a.approvalId, { prHead: "bbb", diffHash: "hash1" });
    assert.equal(tipFail.ok, false);
    assert.equal(tipFail.reason, "REAPPROVAL_REQUIRED");

    const b = createBoundApproval({
      actionType: "X",
      resourceTarget: "y",
      requestedAction: "z",
      prHead: "ccc",
      diffHash: "hhh",
    });
    assert.throws(
      () =>
        recordApprovalDecision(b.approvalId, "APPROVE", {
          expectedActionType: "X",
          expectedResourceTarget: "y",
          prHead: "CHANGED",
        }),
      /REAPPROVAL_REQUIRED/,
    );

    const c = createBoundApproval({
      actionType: "OK",
      resourceTarget: "r",
      requestedAction: "do",
      prHead: "tip",
      diffHash: "d1",
    });
    const approved = recordApprovalDecision(c.approvalId, "APPROVE", {
      expectedActionType: "OK",
      expectedResourceTarget: "r",
      prHead: "tip",
      diffHash: "d1",
    });
    assert.equal(approved.status, "APPROVED");
    const consumed = consumeBoundApproval(c.approvalId, { actor: "test" });
    assert.equal(consumed.status, "CONSUMED");
    assert.equal(GENERIC_APPROVAL_EXECUTOR, false);

    const stale = createBoundApproval({
      actionType: "S",
      resourceTarget: "t",
      requestedAction: "u",
    });
    markApprovalStale(stale.approvalId);
    assert.throws(() => recordApprovalDecision(stale.approvalId, "DENY"), /STALE/);

    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("prepared actions + task readiness + priority filter", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-d-task-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();

    const pkt = createPreparedAction({
      actionType: "MERGE_ORDINARY_PR",
      target: "pr:55",
      expectedEffect: "human merge when approved",
      preconditions: ["APPROVE bound"],
    });
    assert.equal(pkt.status, "PREPARED");
    assertPacketDoesNotExecute(pkt);
    setPreparedActionStatus(pkt.actionId, "WAITING_FOR_APPROVAL");

    const t = createManagedTask({
      title: "Urgent research",
      priority: "urgent",
      ready: true,
    });
    const readiness = getTaskExecutionReadiness(t.id);
    assert.equal(readiness.grantsAuthority, false);
    assert.ok(["READY", "WAITING_FOR_APPROVAL", "NOT_EXECUTABLE"].includes(readiness.readiness));

    createManagedTask({ title: "Low work", priority: "low", ready: true });
    const sorted = listManagedTasks({ sort: "priority" });
    assert.equal(sorted[0].priority, "urgent");

    const sens = createManagedTask({
      title: "Buy ads now",
      description: "spend money",
    });
    const r2 = getTaskExecutionReadiness(sens.id);
    assert.equal(r2.readiness, "WAITING_FOR_APPROVAL");
    assert.equal(TASK_READINESS_GRANTS_AUTHORITY, false);

    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("project analytics + activity + sync + export + chat safety", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-d-misc-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    delete process.env.OLLAMA_API_KEY;
    closeDb();
    runMigrations();

    createManagedTask({ title: "YouTube thumbnail research", ready: true });
    const analytics = getProjectAnalytics("youtube", { range: "30D" });
    assert.ok(analytics.projectKey === "youtube");
    assert.ok(analytics.range === "30D");
    const all = listProjectAnalytics("ALL");
    assert.ok(all.length >= 1);

    recordActivity({ kind: "goal_updated", summary: "pace check", projectId: "youtube" });
    const filtered = listActivity({ kind: "goal_updated", limit: 10 });
    assert.ok(filtered.length >= 1);
    assert.equal(ACTIVITY_EVENTS_SOURCE_REAL, true);

    const sync = buildSyncRepairView();
    assert.equal(sync.syncAloneCanSetDiscordCurrentYes, "NO");
    assert.ok(sync.recovery.path.includes("rick-canonical-sync.ps1"));
    const discord = sync.components.find((c) => c.id === "discord_rick");
    assert.notEqual(discord.state, "ACTIVE_VERIFIED_CURRENT");

    const exp = exportAs("tasks", "json");
    assert.match(exp.contentType, /json/);
    assert.ok(!/GOOGLE_CLIENT_SECRET|sk-/.test(exp.body));

    const created = createTaskFromChat(
      "Add a high-priority task to research better YouTube thumbnails",
    );
    assert.ok(created.task.id.startsWith("cc_task_"));
    assert.equal(CHAT_CAN_BYPASS_AUTHORITY, false);

    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("serves Stage D routes with auth/csrf mutations", async () => {
    await withTestServer(async ({ base }) => {
      const bare = await httpRequest(base, "GET", "/income");
      assert.equal(bare.status, 302);

      const { cookie } = await login(base);
      const headers = { cookie };

      const home = await httpRequest(base, "GET", "/", { headers });
      assert.equal(home.status, 200);
      assert.match(home.body, /Goal|Pace|Money|Rick/);

      const income = await httpRequest(base, "GET", "/income", { headers });
      assert.equal(income.status, 200);
      assert.match(
        income.body,
        /HUMAN CONFIGURATION REQUIRED|WAITING_FOR_HUMAN_CONFIGURATION|Needs you to set it up|Waiting for you to set it up|where each income source stands/i,
      );
      assert.match(income.body, /YOUTUBE|GOOGLE_CLIENT_ID/);

      const goals = await httpRequest(base, "GET", "/money-goals", { headers });
      assert.match(goals.body, /RECOMMENDED|AUTHORIZED|Pace/);

      const sync = await httpRequest(base, "GET", "/system/sync", { headers });
      assert.match(sync.body, /WHEN TO USE|WHAT IT DOES NOT CHANGE|rick-canonical-sync/);

      const exp = await httpRequest(base, "GET", "/export?kind=provider_matrix&format=json", {
        headers,
      });
      assert.equal(exp.status, 200);
      assert.match(exp.body, /youtube_ads/);

      const csrfPage = await httpRequest(base, "GET", "/tasks", { headers });
      const csrf = extractCsrf(csrfPage.body);
      const bad = await httpRequest(base, "POST", "/income/manual", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=bad&source_label=x&amount=1&entry_date=2026-09-21&revenue_kind=settled`,
      });
      assert.ok(bad.status === 403 || bad.status === 400 || /csrf|CSRF/i.test(bad.body));

      const ok = await httpRequest(base, "POST", "/income/manual", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}&source_label=Books&amount=12&entry_date=2026-09-21&revenue_kind=settled`,
      });
      assert.ok(ok.status === 200 || ok.status === 302);

      assert.match(
        (await httpRequest(base, "GET", "/multi-ai", { headers })).body,
        /<h1>Agents<\/h1>[\s\S]*Rick&#39;s team of 32 specialists|<h1>Agents<\/h1>[\s\S]*Rick's team of 32 specialists/,
      );
    });
  });
});
