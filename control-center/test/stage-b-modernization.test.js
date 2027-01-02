import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest as rawRequest, login, extractCsrf, isolateLiveRickState } from "./helpers.js";
import {
  FAKE_FINANCIAL_DATA_USED,
  ESTIMATED_COUNTS_AS_ACTUAL,
  PENDING_COUNTS_AS_ACTUAL,
  createManualIncomeEntry,
  listIncomeSources,
  aggregateIncome,
} from "../lib/income-providers.js";
import {
  createMoneyGoal,
  goalProgress,
  GOAL_GRANTS_SPENDING_AUTHORITY,
  GOAL_GRANTS_PUBLISHING_AUTHORITY,
  GOAL_GRANTS_BUSINESS_OPERATIONS_AUTHORITY,
  GOAL_PROGRESS_USES_SETTLED_REVENUE,
  listMoneyGoals,
} from "../lib/money-goals.js";
import {
  createManagedTask,
  TASK_DUPLICATE_AUTHORITY_SYSTEM_CREATED,
  TASK_STORAGE_DURABLE,
} from "../lib/task-mgmt.js";
import {
  CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY,
  chatConnectionStatus,
  sendRickChat,
  listChatMessages,
} from "../lib/rick-chat.js";
import {
  GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION,
  APPROVAL_EQUALS_AUTHORITY_FOR_UNRELATED_ACTIONS,
  listHumanAttentionItems,
} from "../lib/approvals-inbox.js";
import { SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES } from "../lib/nav.js";
import { runMigrations, closeDb, getSchemaVersion, CONTROL_CENTER_USER_STATE_ATOMIC_WRITE } from "../lib/db.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A step here can outlast the server's 5 s keep-alive, and a reused idle connection then resets: a new one per request.
const httpRequest = (base, method, url, o = {}) => rawRequest(base, method, url, { ...o, headers: { Connection: "close", ...o.headers } });

describe("control-center Stage B", () => {
  it("holds financial and goal safety constants", () => {
    assert.equal(FAKE_FINANCIAL_DATA_USED, false);
    assert.equal(ESTIMATED_COUNTS_AS_ACTUAL, false);
    assert.equal(PENDING_COUNTS_AS_ACTUAL, false);
    assert.equal(GOAL_GRANTS_SPENDING_AUTHORITY, false);
    assert.equal(GOAL_GRANTS_PUBLISHING_AUTHORITY, false);
    assert.equal(GOAL_GRANTS_BUSINESS_OPERATIONS_AUTHORITY, false);
    assert.equal(GOAL_PROGRESS_USES_SETTLED_REVENUE, true);
    assert.equal(CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY, false);
    assert.equal(TASK_DUPLICATE_AUTHORITY_SYSTEM_CREATED, false);
    assert.equal(TASK_STORAGE_DURABLE, true);
    assert.equal(GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION, false);
    assert.equal(APPROVAL_EQUALS_AUTHORITY_FOR_UNRELATED_ACTIONS, false);
    assert.equal(SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES, "NO");
    assert.equal(CONTROL_CENTER_USER_STATE_ATOMIC_WRITE, true);
  });

  it("persists tasks, goals, manual income with validation", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-b-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
    assert.ok(getSchemaVersion() >= 4);

    assert.throws(() => createManagedTask({ title: "" }), /title required/);
    const t = createManagedTask({
      title: "Ordinary research",
      description: "look into youtube ideas",
      authorityClass: "OBSERVE_RESEARCH",
      ready: true,
    });
    assert.equal(t.workflowState, "READY");
    assert.equal(TASK_STORAGE_DURABLE, true);

    const sens = createManagedTask({
      title: "Buy ads now",
      description: "spend money on ads",
      authorityClass: "ORDINARY_LOCAL_WORK",
    });
    assert.equal(sens.authorityClass, "REQUIRES_APPROVAL");
    assert.equal(sens.workflowState, "WAITING_FOR_YOU");

    assert.throws(() => createMoneyGoal({ goalName: "x", targetAmount: 0 }), /target/);
    const g = createMoneyGoal({
      goalName: "3k month",
      targetAmount: 3000,
      timePeriod: "monthly",
    });
    assert.ok(g.goalId);
    assert.equal(listMoneyGoals().length, 1);

    assert.throws(
      () =>
        createManualIncomeEntry({
          sourceLabel: "Books",
          amount: "x",
          entryDate: "2026-09-01",
          revenueKind: "settled",
        }),
      /amount/,
    );
    createManualIncomeEntry({
      sourceLabel: "Books",
      amount: 100,
      entryDate: "2026-09-01",
      revenueKind: "settled",
    });
    createManualIncomeEntry({
      sourceLabel: "Books",
      amount: 50,
      entryDate: "2026-09-02",
      revenueKind: "pending",
    });
    createManualIncomeEntry({
      sourceLabel: "Books",
      amount: 999,
      entryDate: "2026-09-03",
      revenueKind: "estimated",
    });
    const agg = aggregateIncome(listIncomeSources());
    assert.equal(agg.actualSettled, 100);
    assert.equal(agg.pending, 50);
    assert.equal(agg.estimated, 999);
    const prog = goalProgress(g);
    assert.equal(prog.actualSettled, 100);
    assert.equal(prog.remainingGap, 2900);
    assert.notEqual(prog.progressPct, 100);

    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("chat blocks sensitive authority and handles unavailable connection", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-b-chat-"));
    const restoreLive = isolateLiveRickState(); // "What are you working on?" reads the worker ledger: never Rick's live one
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    delete process.env.OLLAMA_API_KEY;
    closeDb();
    runMigrations();

    const blocked = await sendRickChat({ message: "Please spend $500 on ads" });
    assert.equal(blocked.grantsSensitiveAuthority, false);
    assert.match(blocked.reply.content, /can't authorize|Approvals/i);

    const unavail = await sendRickChat({ message: "Explain in one sentence what a skill pack is." });
    assert.equal(unavail.fabricated, false);
    assert.match(unavail.reply.content, /RICK CONNECTION UNAVAILABLE/);
    assert.equal(chatConnectionStatus().status, "UNAVAILABLE");
    assert.ok(listChatMessages().length >= 4);

    closeDb();
    delete process.env.CONTROL_CENTER_DATA_DIR;
    restoreLive();
  });

  it("serves Stage B routes with auth/csrf mutations", async () => {
    await withTestServer(async ({ base, dataDir }) => {
      const gated = await httpRequest(base, "GET", "/tasks");
      assert.equal(gated.status, 302);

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
        "/system/sync",
        "/multi-ai",
        "/night-shift",
        "/runtime-sync",
      ]) {
        const page = await httpRequest(base, "GET", path, { headers });
        assert.equal(page.status, 200, path);
        assert.doesNotMatch(page.body, /sk-[A-Za-z0-9]{10,}|OLLAMA_API_KEY=\S+/);
      }

      const home = await httpRequest(base, "GET", "/", { headers });
      assert.equal(home.status, 200);
      // Money and sync detail moved off Home to their own pages.
      const incomeMoved = await httpRequest(base, "GET", "/income", { headers });
      assert.match(incomeMoved.body, /Not connected yet|No data yet/i);
      const syncPage = await httpRequest(base, "GET", "/system/sync", { headers });
      assert.match(syncPage.body, /Check Again/);

      const chat = await httpRequest(base, "GET", "/chat", { headers });
      const csrf = extractCsrf(chat.body);
      assert.ok(csrf);
      const sent = await httpRequest(base, "POST", "/chat", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}&message=${encodeURIComponent("Hello Rick")}`,
      });
      assert.equal(sent.status, 200);
      assert.match(sent.body, /RICK CONNECTION UNAVAILABLE|Message sent|Chat/);

      const tasksPage = await httpRequest(base, "GET", "/tasks", { headers });
      const tCsrf = extractCsrf(tasksPage.body);
      const created = await httpRequest(base, "POST", "/tasks", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(tCsrf)}&title=${encodeURIComponent("Stage B task")}&description=desc&priority=normal&authority_class=ORDINARY_LOCAL_WORK&ready=1`,
      });
      assert.equal(created.status, 200);
      assert.match(created.body, /cc_task_/);

      const income = await httpRequest(base, "GET", "/income", { headers });
      const iCsrf = extractCsrf(income.body);
      const man = await httpRequest(base, "POST", "/income/manual", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(iCsrf)}&source_label=Books&amount=25&entry_date=2026-09-21&revenue_kind=settled&expense_amount=0`,
      });
      assert.equal(man.status, 200);
      assert.match(man.body, /MANUAL/);

      const goals = await httpRequest(base, "GET", "/money-goals", { headers });
      const gCsrf = extractCsrf(goals.body);
      const g = await httpRequest(base, "POST", "/money-goals", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(gCsrf)}&goal_name=${encodeURIComponent("Ten k")}&target_amount=10000&time_period=monthly&scope=OVERALL`,
      });
      assert.equal(g.status, 200);
      assert.match(g.body, /goal_/);

      const appr = await httpRequest(base, "GET", "/approvals", { headers });
      assert.equal(appr.status, 200);
      assert.match(appr.body, /waiting for your yes or no/);
      // The item this test created is not waiting for Michael any more (it is parked), so the page must count it under History: the data is shown, not only the heading.
      const apprText = appr.body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      assert.match(apprText, /In History [1-9]\d*/, "the parked item is counted under History");

      process.env.CONTROL_CENTER_DATA_DIR = dataDir;
      closeDb();
      assert.ok(listHumanAttentionItems().length >= 1);
      closeDb();
      delete process.env.CONTROL_CENTER_DATA_DIR;

      const syncPost = await httpRequest(base, "POST", "/system/sync", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}`,
      });
      assert.equal(syncPost.status, 405);
    });
  });
});
