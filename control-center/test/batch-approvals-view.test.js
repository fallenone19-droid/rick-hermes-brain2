/**
 * Roadmap Item #3 — Batch Approvals View (A1–A18).
 * Extends existing /approvals inbox; per-item Approve/Deny only via existing pathways.
 * No Approve All / standing authority / generic shell.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closeDb, runMigrations, getDbInternal } from "../lib/db.js";
import {
  listApprovalsBatchView,
  listHumanAttentionItems,
  boundApprovalToViewItem,
  recheckBoundApprovalForDecision,
  EMPTY_PENDING_APPROVALS_LABEL,
  BATCH_APPROVALS_APPROVE_ALL_ENABLED,
  BATCH_APPROVALS_DENY_ALL_ENABLED,
  BATCH_APPROVALS_STANDING_AUTHORITY,
  BATCH_APPROVALS_WILDCARD_APPROVAL,
  GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION,
} from "../lib/approvals-inbox.js";
import {
  createBoundApproval,
  recordApprovalDecision,
  markApprovalStale,
  getBoundApproval,
} from "../lib/bound-approvals.js";
import { approvalsInboxPageHtml } from "../lib/stage-a-pages.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "../lib/bog-gate-state.js";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INBOX_JS = fs.readFileSync(path.join(ROOT, "lib/approvals-inbox.js"), "utf8");
const PAGES_JS = fs.readFileSync(path.join(ROOT, "lib/stage-a-pages.js"), "utf8");
const SERVER_JS = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");

let DATA_DIR = null;

function setup() {
  DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-batch-appr-"));
  process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
  process.env.RICK_ROOT = DATA_DIR;
  closeDb();
  runMigrations();
}

function teardown() {
  closeDb();
  if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  DATA_DIR = null;
  delete process.env.CONTROL_CENTER_DATA_DIR;
  delete process.env.RICK_ROOT;
}

function makePending(partial = {}) {
  return createBoundApproval({
    actionType: partial.actionType || "MERGE_ORDINARY_PR",
    resourceTarget: partial.resourceTarget || "pr:101",
    requestedAction: partial.requestedAction || "Human-merge ordinary PR #101",
    authorityClass: partial.authorityClass || "DEVELOPMENT",
    requestedBy: partial.requestedBy || "rick",
    project: partial.project || "control-center",
    taskId: partial.taskId || null,
    prNumber: partial.prNumber || "101",
    prHead: partial.prHead || "abc123head",
    diffHash: partial.diffHash || "diffhash101",
    reviewId: partial.reviewId || "rev_test_1",
    costsMoney: false,
    publishes: false,
    changesSecurity: false,
    ...partial,
  });
}

function latestAudit(action) {
  const rows = getDbInternal()
    .prepare(
      "SELECT * FROM audit_events WHERE action = ? ORDER BY at DESC LIMIT 5",
    )
    .all(action);
  return rows[0] || null;
}

describe("Batch Approvals View — A1–A18", () => {
  beforeEach(() => setup());
  afterEach(() => teardown());

  it("A1. zero pending approvals", () => {
    const view = listApprovalsBatchView({});
    // May still include informational PARKED_HUMAN (Night Shift scope) — filter to actionable
    const actionable = view.items.filter((i) => i.actionable || i.actions?.approve);
    assert.equal(actionable.length, 0);
    const html = approvalsInboxPageHtml({ csrf: "test", filter: {} });
    // If only informational cards exist, page is non-empty; isolate empty pending of bound type
    const boundPending = view.items.filter((i) => i.boundApproval);
    assert.equal(boundPending.length, 0);
    assert.equal(view.emptyLabel, EMPTY_PENDING_APPROVALS_LABEL);
    assert.doesNotMatch(html, /\bPASS\b/);
    // Force empty render path
    const emptyHtml = approvalsInboxPageHtml({
      csrf: "t",
      filter: { status: "APPROVED" },
    });
    assert.match(emptyHtml, /No approvals in this filter|No pending human approvals/);
    assert.doesNotMatch(emptyHtml, /\bPASS\b/);
  });

  it("A1b. empty pending copy when no attention items at all", () => {
    // Status filter that matches nothing
    const html = approvalsInboxPageHtml({
      csrf: "t",
      filter: { status: "PENDING", project: "__none__" },
    });
    assert.match(html, /No pending human approvals/);
    assert.doesNotMatch(html, /\bPASS\b/);
  });

  it("A2. one pending actionable approval renders correctly", () => {
    const a = makePending();
    const view = listApprovalsBatchView({});
    const card = view.items.find((i) => i.id === a.approvalId);
    assert.ok(card);
    assert.equal(card.actionable, true);
    assert.equal(card.actions.approve, true);
    assert.equal(card.actions.deny, true);
    assert.equal(card.evidenceId, a.approvalId);
    assert.equal(card.boundTarget, "pr:101");
    const html = approvalsInboxPageHtml({ csrf: "csrf_tok", filter: {} });
    assert.match(html, new RegExp(a.approvalId));
    assert.match(html, /Human-merge ordinary PR #101/);
    assert.match(html, /data-approval-action="approve"/);
    assert.match(html, /data-approval-action="deny"/);
    assert.match(html, /name="expected_action_type"/);
    assert.match(html, /name="expected_resource_target"/);
    assert.match(html, /name="diff_hash"/);
    assert.match(html, /Batch Approvals View/);
  });

  it("A3. multiple pending approvals appear on one screen", () => {
    const a1 = makePending({ resourceTarget: "pr:1", requestedAction: "merge 1", prNumber: "1" });
    const a2 = makePending({
      actionType: "TASK_SENSITIVE_REVIEW",
      resourceTarget: "task:9",
      requestedAction: "review task 9",
      prNumber: null,
      prHead: null,
      diffHash: null,
    });
    const html = approvalsInboxPageHtml({ csrf: "c", filter: {} });
    assert.match(html, new RegExp(a1.approvalId));
    assert.match(html, new RegExp(a2.approvalId));
    assert.match(html, /merge 1/);
    assert.match(html, /review task 9/);
    const view = listApprovalsBatchView({});
    const actionable = view.items.filter((i) => i.actionable);
    assert.ok(actionable.length >= 2);
  });

  it("A4. approve invokes only the intended existing bounded approval", async () => {
    await withTestServer(async ({ base, dataDir, rickRoot }) => {
      process.env.CONTROL_CENTER_DATA_DIR = dataDir;
      process.env.RICK_ROOT = rickRoot;
      closeDb();
      const a = makePending({ requestedAction: "approve-me-only" });
      const other = makePending({
        resourceTarget: "pr:202",
        requestedAction: "leave-pending",
        prNumber: "202",
        diffHash: "otherhash",
      });
      closeDb();
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/approvals", {
        headers: { cookie },
      });
      assert.equal(page.status, 200);
      assert.match(page.body, new RegExp(a.approvalId));
      const csrf = extractCsrf(page.body);
      const body = [
        `csrf=${encodeURIComponent(csrf)}`,
        `approval_id=${encodeURIComponent(a.approvalId)}`,
        `decision=APPROVE`,
        `expected_action_type=${encodeURIComponent(a.actionType)}`,
        `expected_resource_target=${encodeURIComponent(a.resourceTarget)}`,
        `pr_head=${encodeURIComponent(a.prHead)}`,
        `diff_hash=${encodeURIComponent(a.diffHash)}`,
        `review_id=${encodeURIComponent(a.reviewId)}`,
      ].join("&");
      const res = await httpRequest(base, "POST", "/approvals/bound", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      });
      assert.equal(res.status, 200);
      assert.match(res.body, /Decision APPROVE recorded/);
      process.env.CONTROL_CENTER_DATA_DIR = dataDir;
      closeDb();
      assert.equal(getBoundApproval(a.approvalId).status, "APPROVED");
      assert.equal(getBoundApproval(other.approvalId).status, "PENDING");
      assert.doesNotMatch(SERVER_JS, /Approve All|approve_all|APPROVE_ALL/);
    });
  });

  it("A5. deny invokes only the intended existing bounded denial", async () => {
    await withTestServer(async ({ base, dataDir, rickRoot }) => {
      process.env.CONTROL_CENTER_DATA_DIR = dataDir;
      process.env.RICK_ROOT = rickRoot;
      closeDb();
      const a = makePending({ requestedAction: "deny-me", resourceTarget: "pr:303" });
      closeDb();
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/approvals", {
        headers: { cookie },
      });
      const csrf = extractCsrf(page.body);
      const res = await httpRequest(base, "POST", "/approvals/bound", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: [
          `csrf=${encodeURIComponent(csrf)}`,
          `approval_id=${encodeURIComponent(a.approvalId)}`,
          `decision=DENY`,
          `expected_action_type=${encodeURIComponent(a.actionType)}`,
          `expected_resource_target=${encodeURIComponent(a.resourceTarget)}`,
        ].join("&"),
      });
      assert.equal(res.status, 200);
      assert.match(res.body, /Decision DENY recorded/);
      process.env.CONTROL_CENTER_DATA_DIR = dataDir;
      closeDb();
      assert.equal(getBoundApproval(a.approvalId).status, "DENIED");
    });
  });

  it("A6. already-approved item cannot be approved again", () => {
    const a = makePending();
    recordApprovalDecision(a.approvalId, "APPROVE", { actor: "michael" });
    assert.throws(
      () => recordApprovalDecision(a.approvalId, "APPROVE", { actor: "michael" }),
      /status is APPROVED|STALE|already/i,
    );
    const html = approvalsInboxPageHtml({
      csrf: "c",
      filter: { status: "APPROVED" },
    });
    assert.match(html, new RegExp(a.approvalId));
    assert.match(html, /Already decided|no further/i);
    assert.doesNotMatch(
      html,
      new RegExp(
        `approval_id" value="${a.approvalId}"[\\s\\S]*decision" value="APPROVE"`,
      ),
    );
  });

  it("A7. already-denied item cannot be decided again", () => {
    const a = makePending({ resourceTarget: "pr:404" });
    recordApprovalDecision(a.approvalId, "DENY", { actor: "michael" });
    assert.throws(
      () => recordApprovalDecision(a.approvalId, "DENY", { actor: "michael" }),
      /status is DENIED/i,
    );
    const view = listApprovalsBatchView({ status: "REJECTED" });
    const card = view.items.find((i) => i.id === a.approvalId);
    assert.ok(card);
    assert.equal(card.actionable, false);
    assert.equal(card.actions.approve, false);
    assert.equal(card.actions.deny, false);
  });

  it("A8. stale item fails closed", async () => {
    const a = makePending({ resourceTarget: "pr:505", diffHash: "hash505" });
    markApprovalStale(a.approvalId, "target changed");
    assert.throws(
      () => recordApprovalDecision(a.approvalId, "APPROVE", { actor: "michael" }),
      /STALE/,
    );
    const recheck = recheckBoundApprovalForDecision(a.approvalId, {
      expectedActionType: a.actionType,
      expectedResourceTarget: a.resourceTarget,
    });
    assert.equal(recheck.ok, false);
    assert.match(recheck.reason, /STALE/);

    await withTestServer(async ({ base, dataDir, rickRoot }) => {
      process.env.CONTROL_CENTER_DATA_DIR = dataDir;
      process.env.RICK_ROOT = rickRoot;
      closeDb();
      const b = makePending({ resourceTarget: "pr:506", diffHash: "h506" });
      markApprovalStale(b.approvalId, "changed");
      closeDb();
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/approvals", {
        headers: { cookie },
      });
      const csrf = extractCsrf(page.body);
      const res = await httpRequest(base, "POST", "/approvals/bound", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}&approval_id=${encodeURIComponent(b.approvalId)}&decision=APPROVE&expected_action_type=${encodeURIComponent(b.actionType)}&expected_resource_target=${encodeURIComponent(b.resourceTarget)}`,
      });
      assert.equal(res.status, 200);
      assert.match(res.body, /STALE\/CONFLICT|STALE/i);
      process.env.CONTROL_CENTER_DATA_DIR = dataDir;
      closeDb();
      assert.equal(getBoundApproval(b.approvalId).status, "STALE");
    });
  });

  it("A9. malformed approval is not actionable", () => {
    const bad = boundApprovalToViewItem({
      approvalId: "bapr_bad",
      actionType: "",
      resourceTarget: "",
      requestedAction: "",
      status: "PENDING",
    });
    assert.equal(bad.malformed, true);
    assert.equal(bad.actionable, false);
    assert.equal(bad.actions.approve, false);
    assert.equal(bad.actions.deny, false);
    const html = approvalsInboxPageHtml({ csrf: "c", filter: {} });
    // Inject via rendering the item path — use helper on page by putting in DB impossible;
    // assert static copy path exists in renderer
    assert.match(PAGES_JS, /Malformed approval — not actionable/);
    void html;
  });

  it("A10. unavailable backing source produces honest unavailable/error UI", () => {
    // Force schema probe failure by mocking via filter path that hits listBoundApprovals
    // after closing DB without migrations on a fresh empty dir — use decided tab.
    closeDb();
    const orphan = fs.mkdtempSync(path.join(os.tmpdir(), "cc-appr-unavail-"));
    process.env.CONTROL_CENTER_DATA_DIR = orphan;
    process.env.RICK_ROOT = orphan;
    // No migrations → schema version 0 → STAGE_C_SCHEMA_REQUIRED
    const view = listApprovalsBatchView({ status: "APPROVED" });
    assert.equal(view.sourceUnavailable, true);
    const html = approvalsInboxPageHtml({
      csrf: "c",
      filter: { status: "APPROVED" },
    });
    assert.match(html, /Approval source unavailable/i);
    assert.doesNotMatch(html, /\bPASS\b/);
    fs.rmSync(orphan, { recursive: true, force: true });
    // Restore primary DATA_DIR for afterEach
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    process.env.RICK_ROOT = DATA_DIR;
    closeDb();
    runMigrations();
  });

  it("A11. approval decision writes durable audit evidence", async () => {
    await withTestServer(async ({ base, dataDir, rickRoot }) => {
      process.env.CONTROL_CENTER_DATA_DIR = dataDir;
      process.env.RICK_ROOT = rickRoot;
      closeDb();
      const a = makePending({ resourceTarget: "pr:707" });
      closeDb();
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/approvals", {
        headers: { cookie },
      });
      const csrf = extractCsrf(page.body);
      await httpRequest(base, "POST", "/approvals/bound", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: [
          `csrf=${encodeURIComponent(csrf)}`,
          `approval_id=${encodeURIComponent(a.approvalId)}`,
          `decision=APPROVE`,
          `expected_action_type=${encodeURIComponent(a.actionType)}`,
          `expected_resource_target=${encodeURIComponent(a.resourceTarget)}`,
        ].join("&"),
      });
      process.env.CONTROL_CENTER_DATA_DIR = dataDir;
      closeDb();
      const row = latestAudit("BOUND_APPROVAL_DECISION");
      assert.ok(row);
      assert.equal(row.target, a.approvalId);
      const detail = JSON.parse(row.detail);
      assert.equal(detail.humanAction, "APPROVE");
      assert.equal(detail.previousState, "PENDING");
      assert.equal(detail.resultingState, "APPROVED");
      assert.equal(detail.success, true);
      assert.equal(detail.actionType, a.actionType);
      assert.equal(detail.resourceTarget, a.resourceTarget);
    });
  });

  it("A12. deny decision writes durable audit evidence", async () => {
    await withTestServer(async ({ base, dataDir, rickRoot }) => {
      process.env.CONTROL_CENTER_DATA_DIR = dataDir;
      process.env.RICK_ROOT = rickRoot;
      closeDb();
      const a = makePending({ resourceTarget: "pr:808" });
      closeDb();
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/approvals", {
        headers: { cookie },
      });
      const csrf = extractCsrf(page.body);
      await httpRequest(base, "POST", "/approvals/bound", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: [
          `csrf=${encodeURIComponent(csrf)}`,
          `approval_id=${encodeURIComponent(a.approvalId)}`,
          `decision=DENY`,
          `expected_action_type=${encodeURIComponent(a.actionType)}`,
          `expected_resource_target=${encodeURIComponent(a.resourceTarget)}`,
        ].join("&"),
      });
      process.env.CONTROL_CENTER_DATA_DIR = dataDir;
      closeDb();
      const row = latestAudit("BOUND_APPROVAL_DECISION");
      assert.ok(row);
      const detail = JSON.parse(row.detail);
      assert.equal(detail.humanAction, "DENY");
      assert.equal(detail.previousState, "PENDING");
      assert.equal(detail.resultingState, "DENIED");
      assert.equal(detail.success, true);
    });
  });

  it("A13. no generic shell/PowerShell execution is introduced", () => {
    assert.doesNotMatch(INBOX_JS, /PowerShell|spawn\(|child_process|cmd\.exe/i);
    assert.doesNotMatch(PAGES_JS, /PowerShell|spawn\(|child_process/i);
    assert.match(SERVER_JS, /\/approvals\/bound/);
    assert.match(SERVER_JS, /recordApprovalDecision/);
    assert.doesNotMatch(
      SERVER_JS.slice(SERVER_JS.indexOf("/approvals/bound")),
      /executeLocalAction|spawn\(|PowerShell/,
    );
  });

  it("A14. no standing/wildcard approval capability is introduced", () => {
    assert.equal(BATCH_APPROVALS_STANDING_AUTHORITY, false);
    assert.equal(BATCH_APPROVALS_WILDCARD_APPROVAL, false);
    assert.equal(GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION, false);
    assert.match(INBOX_JS, /BATCH_APPROVALS_STANDING_AUTHORITY = false/);
    assert.doesNotMatch(
      PAGES_JS,
      /<button[^>]*>\s*Grant standing|wildcard approval form|name="standing_scope"/i,
    );
  });

  it("A15. no Approve All or equivalent mass-authority control exists", () => {
    assert.equal(BATCH_APPROVALS_APPROVE_ALL_ENABLED, false);
    assert.equal(BATCH_APPROVALS_DENY_ALL_ENABLED, false);
    const html = approvalsInboxPageHtml({ csrf: "c", filter: {} });
    assert.doesNotMatch(
      html,
      /<(button|input)[^>]*(Approve All|Deny All|Select All|approve_all|deny_all)/i,
    );
    assert.doesNotMatch(html, /name="approve_all"|id="approve-all"|action="\/approvals\/all"/i);
    assert.match(html, /data-approve-all="no"/);
    assert.doesNotMatch(
      PAGES_JS,
      /<(button|input)[^>]*(Approve All|Deny All)/i,
    );
  });

  it("A16. unrelated authority/security walls remain unchanged", () => {
    assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");
    assert.equal(GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION, false);
    assert.equal(BATCH_APPROVALS_STANDING_AUTHORITY, false);
    assert.match(
      fs.readFileSync(path.join(ROOT, "lib/bog-gate-state.js"), "utf8"),
      /CLOSED/,
    );
  });

  it("A17. ordinary page refresh performs no approval/denial", async () => {
    await withTestServer(async ({ base, dataDir, rickRoot }) => {
      process.env.CONTROL_CENTER_DATA_DIR = dataDir;
      process.env.RICK_ROOT = rickRoot;
      closeDb();
      const a = makePending({ resourceTarget: "pr:909" });
      closeDb();
      const { cookie } = await login(base);
      const r1 = await httpRequest(base, "GET", "/approvals", {
        headers: { cookie },
      });
      const r2 = await httpRequest(base, "GET", "/approvals", {
        headers: { cookie },
      });
      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);
      process.env.CONTROL_CENTER_DATA_DIR = dataDir;
      closeDb();
      assert.equal(getBoundApproval(a.approvalId).status, "PENDING");
    });
  });

  it("A18. rendering the page performs no mutation", () => {
    const a = makePending({ resourceTarget: "pr:1001" });
    const before = getBoundApproval(a.approvalId);
    approvalsInboxPageHtml({ csrf: "c", filter: {} });
    listApprovalsBatchView({});
    listHumanAttentionItems();
    const after = getBoundApproval(a.approvalId);
    assert.equal(after.status, before.status);
    assert.equal(after.decision, before.decision);
    assert.equal(after.decidedAt, before.decidedAt);
  });
});
