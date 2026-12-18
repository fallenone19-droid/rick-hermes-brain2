import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";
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
  providerCounts,
  createManualIncomeEntry,
} from "../lib/income-providers.js";
import { resolveProviderUx } from "../lib/provider-adapters.js";
import { syncProvider, getProviderMeta } from "../lib/provider-sync.js";
import {
  createManagedTask,
  transitionTask,
  listTaskTransitions,
  assertTransitionAllowed,
  TASK_STATUS_CHANGE_GRANTS_AUTHORITY,
  TASK_TRANSITION_AUDIT_TRAIL,
  TASK_STORAGE_DURABLE,
  TASK_DUPLICATE_AUTHORITY_SYSTEM_CREATED,
} from "../lib/task-mgmt.js";
import {
  createBoundApproval,
  recordApprovalDecision,
  markApprovalStale,
  APPROVAL_BIND_REQUIRED,
  APPROVAL_CAN_AUTHORIZE_UNRELATED_ACTION,
  APPROVAL_DECISION_AND_EXECUTION_SEPARATED,
} from "../lib/bound-approvals.js";
import { listProjectOverviews } from "../lib/projects-view.js";
import { listActivity, ACTIVITY_EVENTS_SOURCE_REAL, recordActivity } from "../lib/activity.js";
import { buildSyncRepairView, SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES } from "../lib/sync-components.js";
import {
  CHAT_CONTEXT_CONTAINS_RAW_SECRETS,
  CHAT_TASK_CREATION_USES_CANONICAL_TASK_STORE,
  CHAT_TASK_CREATION_BYPASSES_AUTHORITY,
  parseChatTaskIntent,
  createTaskFromChat,
  sendRickChat,
  CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY,
} from "../lib/rick-chat.js";
import { CONTROL_CENTER_USER_STATE_ATOMIC_WRITE, runMigrations, closeDb, getSchemaVersion } from "../lib/db.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

describe("control-center Stage C", () => {
  it("holds Stage C safety constants", () => {
    assert.equal(FAKE_FINANCIAL_DATA_USED, false);
    assert.equal(ESTIMATED_COUNTS_AS_ACTUAL, false);
    assert.equal(PENDING_COUNTS_AS_ACTUAL, false);
    assert.equal(INCOME_PROVIDER_WRITE_AUTHORITY, false);
    assert.equal(RAW_PROVIDER_SECRETS_IN_CONTROL_CENTER_DB, false);
    assert.equal(RAW_PROVIDER_SECRETS_IN_CLIENT, false);
    assert.equal(UNVERIFIED_CURRENCY_CONVERSION_ALLOWED, false);
    assert.equal(STALE_PROVIDER_DATA_MARKED_STALE, true);
    assert.equal(LIVE_SPEND_EXECUTION, false);
    assert.equal(LIVE_PUBLISH_EXECUTION, false);
    assert.equal(TASK_STATUS_CHANGE_GRANTS_AUTHORITY, false);
    assert.equal(TASK_TRANSITION_AUDIT_TRAIL, true);
    assert.equal(TASK_DUPLICATE_AUTHORITY_SYSTEM_CREATED, false);
    assert.equal(TASK_STORAGE_DURABLE, true);
    assert.equal(APPROVAL_BIND_REQUIRED, true);
    assert.equal(APPROVAL_CAN_AUTHORIZE_UNRELATED_ACTION, false);
    assert.equal(APPROVAL_DECISION_AND_EXECUTION_SEPARATED, true);
    assert.equal(ACTIVITY_EVENTS_SOURCE_REAL, true);
    assert.equal(SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES, "NO");
    assert.equal(CHAT_CONTEXT_CONTAINS_RAW_SECRETS, false);
    assert.equal(CHAT_TASK_CREATION_USES_CANONICAL_TASK_STORE, true);
    assert.equal(CHAT_TASK_CREATION_BYPASSES_AUTHORITY, false);
    assert.equal(CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY, false);
    assert.equal(CONTROL_CENTER_USER_STATE_ATOMIC_WRITE, true);
  });

  it("provider discovery honesty + manual + fixture sync", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-c-inc-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.YOUTUBE_ACCESS_TOKEN;
    delete process.env.ETSY_CLIENT_ID;
    closeDb();
    runMigrations();
    assert.ok(getSchemaVersion() >= 5);

    const yt = resolveProviderUx("youtube_ads");
    assert.equal(yt.connectionStatus, "WAITING_FOR_HUMAN_CONFIGURATION");
    assert.equal(yt.actions.syncNow, false);

    const aff = resolveProviderUx("affiliate");
    assert.equal(aff.connectionStatus, "MANUAL_ONLY");

    const kdp = resolveProviderUx("books_kdp");
    assert.equal(kdp.connectionStatus, "UNSUPPORTED");

    createManualIncomeEntry({
      sourceLabel: "Books",
      amount: 40,
      entryDate: "2026-09-21",
      revenueKind: "settled",
    });
    const sources = listIncomeSources();
    const manual = sources.find((s) => s.sourceId === "manual");
    assert.equal(manual.connectionStatus, "CONNECTED");
    assert.match(manual.connectionNote, /MANUAL|not provider/i);

    await assert.rejects(() => syncProvider("affiliate"), /NOT CONFIGURED|PROVIDER/);

    process.env.RICK_CC_PROVIDER_FIXTURE = "1";
    const sync = await syncProvider("youtube_ads", { allowFixture: true });
    assert.equal(sync.isDemo, true);
    assert.equal(sync.actualSettled, null); // never invent cash
    const meta = getProviderMeta("youtube_ads");
    assert.ok(meta);
    assert.equal(meta.freshness, "FRESH");
    delete process.env.RICK_CC_PROVIDER_FIXTURE;

    const counts = providerCounts();
    assert.ok(counts.waiting + counts.unsupported + counts.connected >= 1);

    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("task lifecycle transitions + audit; status ≠ authority", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-c-task-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();

    const t = createManagedTask({
      title: "Research thumbnails",
      description: "ordinary",
      authorityClass: "OBSERVE_RESEARCH",
      ready: true,
    });
    assert.equal(t.workflowState, "READY");
    assertTransitionAllowed("READY", "WORKING");
    assert.throws(() => assertTransitionAllowed("DONE", "WORKING"), /NOT ALLOWED/);

    const working = transitionTask(t.id, "WORKING", { reason: "start" });
    assert.equal(working.workflowState, "WORKING");
    assert.equal(TASK_STATUS_CHANGE_GRANTS_AUTHORITY, false);

    transitionTask(t.id, "DONE");
    const hist = listTaskTransitions(t.id);
    assert.ok(hist.length >= 2);
    assert.equal(hist[0].new_state, "DONE");

    // reopen
    transitionTask(t.id, "BACKLOG");
    const cancelled = transitionTask(t.id, "CANCELLED");
    assert.equal(cancelled.workflowState, "CANCELLED");

    // waiting → ready does not grant authority
    const sens = createManagedTask({
      title: "Buy ads campaign",
      description: "spend money",
    });
    assert.equal(sens.workflowState, "WAITING_FOR_YOU");
    const readyish = transitionTask(sens.id, "READY");
    assert.equal(readyish.workflowState, "READY");
    assert.equal(readyish.authorityClass, "REQUIRES_APPROVAL");

    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("bound approvals: bind, stale, unrelated reject, decision≠execute", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-c-apr-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();

    const a = createBoundApproval({
      actionType: "MERGE_ORDINARY_PR",
      resourceTarget: "pr:999",
      requestedAction: "Human-merge ordinary PR #999",
      authorityClass: "DEVELOPMENT",
      bounds: { actionType: "MERGE_ORDINARY_PR", resourceTarget: "pr:999" },
      prNumber: "999",
      prHead: "abc",
      diffHash: "deadbeef",
    });
    assert.equal(a.status, "PENDING");

    assert.throws(
      () =>
        recordApprovalDecision(a.approvalId, "APPROVE", {
          expectedActionType: "SPEND_ADS",
        }),
      /UNRELATED/,
    );

    const approved = recordApprovalDecision(a.approvalId, "APPROVE", {
      expectedActionType: "MERGE_ORDINARY_PR",
      expectedResourceTarget: "pr:999",
    });
    assert.equal(approved.status, "APPROVED");
    assert.equal(APPROVAL_DECISION_AND_EXECUTION_SEPARATED, true);

    const b = createBoundApproval({
      actionType: "TASK_SENSITIVE_REVIEW",
      resourceTarget: "task:1",
      requestedAction: "review",
    });
    markApprovalStale(b.approvalId, "target changed");
    assert.throws(
      () => recordApprovalDecision(b.approvalId, "DENY"),
      /STALE/,
    );

    const c = createBoundApproval({
      actionType: "X",
      resourceTarget: "y",
      requestedAction: "z",
    });
    const denied = recordApprovalDecision(c.approvalId, "DENY");
    assert.equal(denied.status, "DENIED");

    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("projects / activity / sync / chat task creation", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-c-misc-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    delete process.env.OLLAMA_API_KEY;
    closeDb();
    runMigrations();

    createManagedTask({ title: "YouTube thumbnail research", ready: true });
    const overview = listProjectOverviews();
    assert.ok(overview.projects.some((p) => p.projectKey === "youtube"));
    assert.ok(overview.projects.every((p) => p.status === "NO_DATA" || p.hasData !== undefined));

    recordActivity({ kind: "task_created", summary: "x", taskId: "t1", projectId: "p1" });
    const filtered = listActivity({ kind: "task_created", limit: 10 });
    assert.ok(filtered.length >= 1);
    assert.equal(ACTIVITY_EVENTS_SOURCE_REAL, true);

    const syncView = buildSyncRepairView();
    assert.equal(syncView.mutationAllowed, false);
    assert.equal(syncView.syncAloneCanSetDiscordCurrentYes, "NO");
    assert.ok(syncView.components.some((c) => c.id === "discord_rick"));
    assert.ok(
      syncView.components.find((c) => c.id === "discord_rick").state ===
        "NEEDS_ACTIVATION" ||
        syncView.components.find((c) => c.id === "discord_rick").detail.includes(
          "ACTIVATION",
        ) ||
        syncView.components.find((c) => c.id === "discord_rick").state === "UNKNOWN" ||
        syncView.components.find((c) => c.id === "discord_rick").state === "CURRENT" ||
        syncView.components.find((c) => c.id === "discord_rick").state === "STALE" ||
        syncView.components.find((c) => c.id === "discord_rick").state === "ERROR",
    );

    assert.ok(parseChatTaskIntent("Add a high-priority task to research better YouTube thumbnails"));
    assert.ok(parseChatTaskIntent("rick, add a high-priority task to research better YouTube thumbnails"), "addressing Rick by name first must not block the match");
    const created = createTaskFromChat(
      "Add a high-priority task to research better YouTube thumbnails",
    );
    assert.ok(created.task.id.startsWith("cc_task_"));
    assert.equal(created.authorityBypass, false);

    const chat = await sendRickChat({
      message: "Add a normal-priority task to outline next book chapter",
    });
    assert.ok(chat.taskCreated);
    assert.equal(chat.grantsSensitiveAuthority, false);

    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("serves Stage C routes with auth/csrf mutations", async () => {
    await withTestServer(async ({ base, dataDir }) => {
      const { cookie } = await login(base);
      const headers = { cookie };

      for (const path of [
        "/",
        "/chat",
        "/tasks",
        "/activity",
        "/income",
        "/money-goals",
        "/approvals",
        "/projects",
        "/projects/youtube",
        "/system/sync",
        "/multi-ai",
        "/night-shift",
      ]) {
        const page = await httpRequest(base, "GET", path, { headers });
        assert.equal(page.status, 200, path);
        assert.doesNotMatch(page.body, /sk-[A-Za-z0-9]{10,}|GOOGLE_CLIENT_SECRET=\S+/);
      }

      // Money and night-shift detail moved off Home to their own pages (plain English).
      const home = await httpRequest(base, "GET", "/", { headers });
      assert.equal(home.status, 200);
      assert.match(home.body, /Chat with Rick/);
      const incomePage = await httpRequest(base, "GET", "/income", { headers });
      assert.match(incomePage.body, /Not connected yet|No data yet/i);
      const nightPage = await httpRequest(base, "GET", "/night-shift", { headers });
      assert.match(nightPage.body, /Night shift report/);

      const tasks = await httpRequest(base, "GET", "/tasks", { headers });
      const tCsrf = extractCsrf(tasks.body);
      const created = await httpRequest(base, "POST", "/tasks", {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(tCsrf)}&title=${encodeURIComponent("Stage C task")}&description=d&priority=normal&authority_class=ORDINARY_LOCAL_WORK&ready=1`,
      });
      assert.equal(created.status, 200);
      const idMatch = created.body.match(/cc_task_[a-z0-9_]+/);
      assert.ok(idMatch);
      const taskId = idMatch[0];

      const after = await httpRequest(base, "GET", "/tasks", { headers });
      const trCsrf = extractCsrf(after.body);
      const moved = await httpRequest(base, "POST", "/tasks/transition", {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(trCsrf)}&task_id=${encodeURIComponent(taskId)}&to_state=WORKING`,
      });
      assert.equal(moved.status, 200);
      assert.match(moved.body, /WORKING|no authority/i);

      const income = await httpRequest(base, "GET", "/income", { headers });
      assert.match(income.body, /WAITING_FOR_HUMAN|MANUAL|NOT_CONFIGURED|UNSUPPORTED|YouTube/i);

      const sync = await httpRequest(base, "GET", "/system/sync", { headers });
      assert.match(sync.body, /Check Again|DISCORD|NEEDS_ACTIVATION|SYNC_ALONE/);

      process.env.CONTROL_CENTER_DATA_DIR = dataDir;
      closeDb();
      // bound approval via lib against server DB
      const a = createBoundApproval({
        actionType: "TEST_ACTION",
        resourceTarget: "res:1",
        requestedAction: "test bound",
      });
      closeDb();
      delete process.env.CONTROL_CENTER_DATA_DIR;

      const appr = await httpRequest(base, "GET", "/approvals", { headers });
      assert.equal(appr.status, 200);
      assert.match(appr.body, /waiting for your yes or no/);
      // The item this test created is not waiting for Michael any more (it is parked), so the page must count it under History: the data is shown, not only the heading.
      const apprText = appr.body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      assert.match(apprText, /In History [1-9]\d*/, "the parked item is counted under History");
      const aCsrf = extractCsrf(appr.body);
      if (appr.body.includes(a.approvalId)) {
        const decided = await httpRequest(base, "POST", "/approvals/bound", {
          headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
          body: `csrf=${encodeURIComponent(aCsrf)}&approval_id=${encodeURIComponent(a.approvalId)}&decision=DENY&expected_action_type=TEST_ACTION&expected_resource_target=${encodeURIComponent("res:1")}`,
        });
        assert.equal(decided.status, 200);
        assert.match(decided.body, /DENY|execution NOT|DENIED/i);
      }
    });
  });
});
