/**
 * Roadmap #10 Slice-1 — New Chat + Archive + Sessions UI.
 * Covers defect class A1–A25 (not a single happy path).
 * No memory / FTS / attachments / Slice-2 archive search.
 */
import { describe, it, beforeEach, afterEach, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "node:url";
import { closeDb, runMigrations, getDbInternal, getSchemaVersion } from "../lib/db.js";
import {
  LEGACY_PRIMARY_THREAD_ID,
  OPS_THREAD_ID,
  LEGACY_TENANT_BIND_KEY,
  THREAD_KIND_USER,
  THREAD_KIND_OPS,
  THREAD_STATUS_ACTIVE,
  THREAD_STATUS_ARCHIVED,
  CHAT_THREAD_ARCHIVED_READONLY,
  CHAT_THREAD_TENANT_MISMATCH,
  CHAT_THREAD_WALLS,
  performNewChat,
  resolveActiveUserThread,
  resolveOrCreateOpsThread,
  listUserThreads,
  getActiveUserPointer,
  getChatThreadById,
  archiveUserThread,
  createUserThread,
  setActiveUserPointer,
  countThreadMessages,
  chatTenantIsolationMode,
  assertThreadWritable,
} from "../lib/chat-threads.js";
import {
  insertChatMessage,
  sendRickChat,
  listChatMessages,
  getOrCreatePrimaryThread,
  CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY,
  CHAT_CAN_BYPASS_AUTHORITY,
  CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL,
  CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL,
} from "../lib/rick-chat.js";
import {
  assertChatRequestAuthorizesArchivedAssistantWrite,
  claimOrGetChatRequest,
  computeMessageBindHash,
  getChatRequestById,
  mintClientRequestId,
  tenantBindKeyFromOpts,
  transitionChatRequest,
  tryBeginChatRequestExecution,
  CHAT_REQUEST_NOT_IN_FLIGHT,
  CHAT_REQUEST_NOT_FOUND,
  CHAT_REQUEST_THREAD_MISMATCH,
} from "../lib/chat-request-lifecycle.js";
import { runChatSessionOpenDiagnostics } from "../lib/chat-session-open-diagnostics.js";
import { chatWithRickPageHtml } from "../lib/stage-a-pages.js";
import {withTestServer,
  httpRequest,
  login,
  extractCsrf, extractActiveThreadId } from "./helpers.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const UX_JS = fs.readFileSync(path.join(ROOT, "public/rick-chat-ux.js"), "utf8");
const STAGE_PAGES = fs.readFileSync(path.join(ROOT, "lib/stage-a-pages.js"), "utf8");
const RICK_CHAT_JS = fs.readFileSync(path.join(ROOT, "lib/rick-chat.js"), "utf8");

let DATA_DIR;
let prevKey;

function setup() {
  DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r10-s1-"));
  process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
  delete process.env.OLLAMA_API_KEY;
  closeDb();
  runMigrations();
}

function teardown() {
  closeDb();
  if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  DATA_DIR = null;
}

function countThreads(kind = null) {
  const db = getDbInternal();
  if (kind) {
    return db
      .prepare("SELECT COUNT(*) AS n FROM chat_threads WHERE thread_kind = ?")
      .get(kind).n;
  }
  return db.prepare("SELECT COUNT(*) AS n FROM chat_threads").get().n;
}

function countAudits(action) {
  return getDbInternal()
    .prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action = ?")
    .get(action).n;
}

describe("Roadmap #10 Slice-1 New Chat + Archive", () => {
  before(() => {
    prevKey = process.env.OLLAMA_API_KEY;
  });
  after(() => {
    if (prevKey == null) delete process.env.OLLAMA_API_KEY;
    else process.env.OLLAMA_API_KEY = prevKey;
  });
  beforeEach(setup);
  afterEach(teardown);

  it("A1: cc_chat_primary survives migration with messages intact", () => {
    assert.ok(getSchemaVersion() >= 10);
    const primary = getChatThreadById(LEGACY_PRIMARY_THREAD_ID);
    assert.ok(primary);
    assert.equal(primary.thread_kind, THREAD_KIND_USER);
    assert.equal(primary.status, THREAD_STATUS_ACTIVE);
    assert.equal(primary.tenant_bind_key, LEGACY_TENANT_BIND_KEY);

    const m1 = insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "keep-me-a1");
    const m2 = insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "assistant", "reply-a1");
    assert.equal(countThreadMessages(LEGACY_PRIMARY_THREAD_ID), 2);

    // Re-open DB path — rows durable.
    closeDb();
    runMigrations();
    const again = getDbInternal()
      .prepare("SELECT content FROM chat_messages WHERE message_id = ?")
      .get(m1.message_id);
    assert.equal(again.content, "keep-me-a1");
    assert.ok(
      getDbInternal()
        .prepare("SELECT message_id FROM chat_messages WHERE message_id = ?")
        .get(m2.message_id),
    );
    assert.equal(
      getChatThreadById(LEGACY_PRIMARY_THREAD_ID).thread_id,
      LEGACY_PRIMARY_THREAD_ID,
    );
  });

  it("A2: non-empty New Chat archives + creates + pointer atomically", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "hello archive me");
    const beforeUsers = countThreads(THREAD_KIND_USER);
    const beforeCreated = countAudits("CHAT_THREAD_CREATED");
    const beforeArchived = countAudits("CHAT_THREAD_ARCHIVED");
    const beforeActive = countAudits("CHAT_ACTIVE_SET");

    const result = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.equal(result.noop, false);
    assert.ok(result.createdThreadId.startsWith("cc_thr_"));
    assert.equal(result.archivedThreadId, LEGACY_PRIMARY_THREAD_ID);

    const old = getChatThreadById(LEGACY_PRIMARY_THREAD_ID);
    assert.equal(old.status, THREAD_STATUS_ARCHIVED);
    assert.equal(old.archived_reason, "NEW_CHAT");
    assert.equal(countThreadMessages(LEGACY_PRIMARY_THREAD_ID), 1);

    const neu = getChatThreadById(result.createdThreadId);
    assert.equal(neu.status, THREAD_STATUS_ACTIVE);
    assert.equal(neu.thread_kind, THREAD_KIND_USER);
    assert.equal(countThreadMessages(neu.thread_id), 0);

    const ptr = getActiveUserPointer(LEGACY_TENANT_BIND_KEY);
    assert.equal(ptr.thread_id, result.createdThreadId);
    assert.equal(countThreads(THREAD_KIND_USER), beforeUsers + 1);
    assert.ok(countAudits("CHAT_THREAD_CREATED") > beforeCreated);
    assert.ok(countAudits("CHAT_THREAD_ARCHIVED") > beforeArchived);
    assert.ok(countAudits("CHAT_ACTIVE_SET") > beforeActive);
  });

  it("A3: empty fresh New Chat is no-op; double-click creates no spam", () => {
    const active = resolveActiveUserThread(LEGACY_TENANT_BIND_KEY);
    assert.equal(countThreadMessages(active.thread_id), 0);
    const usersBefore = countThreads(THREAD_KIND_USER);

    const r1 = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.equal(r1.noop, true);
    assert.equal(r1.threadId, active.thread_id);

    const r2 = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.equal(r2.noop, true);
    assert.equal(r2.threadId, active.thread_id);
    assert.equal(countThreads(THREAD_KIND_USER), usersBefore);
  });

  it("A4/A5: new thread exists before first message; message lands only on new", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "old-thread-msg");
    const r = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.ok(getChatThreadById(r.createdThreadId));
    assert.equal(countThreadMessages(r.createdThreadId), 0);

    const msg = insertChatMessage(r.createdThreadId, "user", "only-on-new");
    assert.equal(msg.thread_id, r.createdThreadId);
    assert.equal(countThreadMessages(LEGACY_PRIMARY_THREAD_ID), 1);
    assert.equal(countThreadMessages(r.createdThreadId), 1);
    const onOld = getDbInternal()
      .prepare(
        `SELECT COUNT(*) AS n FROM chat_messages WHERE thread_id = ? AND content = ?`,
      )
      .get(LEGACY_PRIMARY_THREAD_ID, "only-on-new").n;
    assert.equal(onOld, 0);
  });

  it("A6: archived USER thread rejects user writes", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "to-archive");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.throws(
      () => insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "should-fail"),
      (e) => e && e.code === CHAT_THREAD_ARCHIVED_READONLY,
    );
  });

  it("A7: listing archived does not change active pointer", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "list-me");
    const r = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    const ptrBefore = getActiveUserPointer(LEGACY_TENANT_BIND_KEY).thread_id;
    const listed = listUserThreads(LEGACY_TENANT_BIND_KEY);
    assert.ok(listed.some((t) => t.threadId === LEGACY_PRIMARY_THREAD_ID));
    assert.ok(listed.some((t) => t.status === "ARCHIVED" && t.writable === false));
    assert.equal(getActiveUserPointer(LEGACY_TENANT_BIND_KEY).thread_id, ptrBefore);
    assert.equal(ptrBefore, r.createdThreadId);
  });

  it("A8: client-supplied threadId cannot select write target on send", async () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "seed");
    // Repair-10: ordinary createUserThread refuses while ACTIVE pointer exists.
    // Force-insert a sibling ACTIVE then re-assert pointer on primary (heals stray).
    const forged = `cc_thr_forged_a8_${Date.now().toString(36)}`;
    const now = new Date().toISOString();
    getDbInternal()
      .prepare(
        `INSERT INTO chat_threads
         (thread_id, status, thread_kind, title, tenant_bind_key, created_at, updated_at)
         VALUES (?, 'ACTIVE', 'USER', NULL, ?, ?, ?)`,
      )
      .run(forged, LEGACY_TENANT_BIND_KEY, now, now);
    setActiveUserPointer(LEGACY_TENANT_BIND_KEY, LEGACY_PRIMARY_THREAD_ID, {
      audit: false,
    });
    const result = await sendRickChat({
      message: "forged-thread-attempt",
      clientRequestId: mintClientRequestId(),
      threadId: forged,
      tenantOpts: {},
    });
    assert.ok(result.userMessage);
    // Raw sendRickChat payload includes thread_id on the persisted row.
    assert.equal(result.userMessage.thread_id, LEGACY_PRIMARY_THREAD_ID);
    const row = getDbInternal()
      .prepare(
        `SELECT thread_id FROM chat_messages WHERE content = ? ORDER BY created_at DESC LIMIT 1`,
      )
      .get("forged-thread-attempt");
    assert.equal(row.thread_id, LEGACY_PRIMARY_THREAD_ID);
    assert.notEqual(row.thread_id, forged);
  });

  it("A9: client_request_id / bind hash cannot cross-bind threads", () => {
    const t1 = LEGACY_PRIMARY_THREAD_ID;
    insertChatMessage(t1, "user", "bind-base");
    const r = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    const t2 = r.createdThreadId;
    const msg = "same-text-cross-thread";
    const id = mintClientRequestId();
    const hash1 = computeMessageBindHash({
      threadId: t1,
      message: msg,
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
    });
    const hash2 = computeMessageBindHash({
      threadId: t2,
      message: msg,
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
    });
    assert.notEqual(hash1, hash2);

    const claim1 = claimOrGetChatRequest({
      clientRequestId: id,
      threadId: t2,
      messageBindHash: hash2,
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      insertUserMessage: () => insertChatMessage(t2, "user", msg),
    });
    assert.equal(claim1.role, "executor");

    const claim2 = claimOrGetChatRequest({
      clientRequestId: id,
      threadId: t1,
      messageBindHash: hash1,
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      insertUserMessage: () => insertChatMessage(t1, "user", msg),
    });
    assert.equal(claim2.bindConflict, true);
  });

  it("A10 (superseded by Repair-1 R4–R8): association preserved; generic assistant insert rejected", async () => {
    const oldId = LEGACY_PRIMARY_THREAD_ID;
    const creq = mintClientRequestId();
    const hash = computeMessageBindHash({
      threadId: oldId,
      message: "in-flight",
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
    });
    const claim = claimOrGetChatRequest({
      clientRequestId: creq,
      threadId: oldId,
      messageBindHash: hash,
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      insertUserMessage: () => insertChatMessage(oldId, "user", "in-flight"),
    });
    assert.equal(claim.row.thread_id, oldId);
    tryBeginChatRequestExecution(claim.row);

    const neu = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    const reqRow = getDbInternal()
      .prepare("SELECT thread_id, state FROM chat_requests WHERE client_request_id = ?")
      .get(creq);
    assert.equal(reqRow.thread_id, oldId);
    assert.equal(reqRow.state, "RUNNING");

    // Generic insert must NOT write to archived (Repair-1 defect class).
    assert.throws(
      () => insertChatMessage(oldId, "assistant", "completed-after-archive"),
      (e) => e && e.code === CHAT_THREAD_ARCHIVED_READONLY,
    );

    const sent = await sendRickChat({
      message: "post-new-chat",
      clientRequestId: mintClientRequestId(),
      tenantOpts: {},
    });
    assert.ok(sent.userMessage);
    const row = getDbInternal()
      .prepare(
        `SELECT thread_id FROM chat_messages WHERE content = ? ORDER BY created_at DESC LIMIT 1`,
      )
      .get("post-new-chat");
    assert.equal(row.thread_id, neu.createdThreadId);
  });

  it("A11: restart after New Chat preserves active pointer", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "before-restart");
    const r = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    closeDb();
    runMigrations();
    const active = resolveActiveUserThread(LEGACY_TENANT_BIND_KEY);
    assert.equal(active.thread_id, r.createdThreadId);
    assert.equal(
      getActiveUserPointer(LEGACY_TENANT_BIND_KEY).thread_id,
      r.createdThreadId,
    );
  });

  it("A12: rollback during New Chat produces no split state", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "tx-test");
    const db = getDbInternal();
    db.exec("BEGIN");
    try {
      archiveUserThread(
        LEGACY_PRIMARY_THREAD_ID,
        "NEW_CHAT",
        LEGACY_TENANT_BIND_KEY,
        { audit: false },
      );
      createUserThread(LEGACY_TENANT_BIND_KEY, { audit: false });
      throw new Error("simulated-crash");
    } catch {
      try {
        db.exec("ROLLBACK");
      } catch {
        /* */
      }
    }
    const primary = getChatThreadById(LEGACY_PRIMARY_THREAD_ID);
    assert.equal(primary.status, THREAD_STATUS_ACTIVE);
    const ptr = getActiveUserPointer(LEGACY_TENANT_BIND_KEY);
    assert.equal(ptr.thread_id, LEGACY_PRIMARY_THREAD_ID);
    // No orphan ACTIVE spam beyond healable state
    const activeUsers = getDbInternal()
      .prepare(
        `SELECT COUNT(*) AS n FROM chat_threads WHERE thread_kind='USER' AND status='ACTIVE'`,
      )
      .get().n;
    assert.ok(activeUsers >= 1);
  });

  it("A13/A14: OPS resolved server-side; session-open writes OPS not USER", async () => {
    const ops = resolveOrCreateOpsThread(LEGACY_TENANT_BIND_KEY);
    assert.equal(ops.thread_id, OPS_THREAD_ID);
    assert.equal(ops.thread_kind, THREAD_KIND_OPS);

    const userBefore = countThreadMessages(
      resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id,
    );
    const result = await runChatSessionOpenDiagnostics({
      force: true,
      tenantOpts: {},
      // Point at missing roots → fail-closed reply still writes to OPS
      pathConfig: { aliasOverrides: {}, extraRoots: [] },
      aliasOverrides: {},
      extraRoots: [],
    });
    assert.equal(result.opsThreadId, OPS_THREAD_ID);
    assert.ok(countThreadMessages(OPS_THREAD_ID) >= 1);
    assert.equal(
      countThreadMessages(resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id),
      userBefore,
    );
  });

  it("A15/A16: OPS excluded from Sessions; New Chat never archives OPS", () => {
    resolveOrCreateOpsThread(LEGACY_TENANT_BIND_KEY);
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "user-visible");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    const listed = listUserThreads(LEGACY_TENANT_BIND_KEY);
    assert.ok(!listed.some((t) => t.threadId === OPS_THREAD_ID));
    assert.ok(!listed.some((t) => t.threadKind === THREAD_KIND_OPS));
    const ops = getChatThreadById(OPS_THREAD_ID);
    assert.equal(ops.status, THREAD_STATUS_ACTIVE);
    assert.equal(ops.thread_kind, THREAD_KIND_OPS);
    assert.throws(
      () =>
        archiveUserThread(OPS_THREAD_ID, "NEW_CHAT", LEGACY_TENANT_BIND_KEY, {
          audit: false,
        }),
      (e) => e && e.code === "CHAT_THREAD_OPS_PROTECTED",
    );
  });

  it("A17: tenant_bind_key cannot be forged from body semantics", () => {
    // Server helpers never read body — forge attempt via opts is ignored by resolveCaller.
    const forged = tenantBindKeyFromOpts({
      tenantId: "evil",
      binding: "BOUND",
      tenantContext: null,
    });
    // Direct call with forged opts IS how server would compute IF it trusted body.
    // Production routes discard body.tenant_bind_key; send uses c5 context only.
    assert.match(RICK_CHAT_JS, /void opts\.threadId/);
    assert.match(
      fs.readFileSync(path.join(ROOT, "server.js"), "utf8"),
      /void body\.tenant_bind_key/,
    );
    assert.match(
      fs.readFileSync(path.join(ROOT, "server.js"), "utf8"),
      /void body\.threadId/,
    );
    void forged;
  });

  it("A18: bound-mode mismatch fails closed", () => {
    const t = createUserThread("BOUND:tenant-a", { audit: false });
    assert.throws(
      () => assertThreadWritable(t.thread_id, { callerBindKey: "BOUND:tenant-b" }),
      (e) => e && e.code === CHAT_THREAD_TENANT_MISMATCH,
    );
    assert.throws(
      () =>
        setActiveUserPointer("BOUND:tenant-b", t.thread_id, { audit: false }),
      (e) => e && e.code === CHAT_THREAD_TENANT_MISMATCH,
    );
  });

  it("A19: legacy shared-unscoped mode labeled honestly", () => {
    assert.equal(
      chatTenantIsolationMode(LEGACY_TENANT_BIND_KEY),
      "LEGACY_SHARED_UNSCOPED",
    );
    assert.equal(
      chatTenantIsolationMode("BOUND:abc"),
      "BOUND_TENANT_BIND_KEY",
    );
  });

  it("A20: hostile HTML escaped in Sessions rail", () => {
    const evil = `<img src=x onerror=alert(1)>`;
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", evil);
    const sessions = listUserThreads(LEGACY_TENANT_BIND_KEY);
    const html = chatWithRickPageHtml({
      csrf: "test",
      activeThreadId: LEGACY_PRIMARY_THREAD_ID,
      sessions,
      tenantIsolationMode: "LEGACY_SHARED_UNSCOPED",
    });
    assert.doesNotMatch(html, /<img src=x onerror/i);
    assert.match(html, /&lt;img src=x onerror/);
    assert.match(html, /New Chat/);
    assert.match(html, /ARCHIVED · read-only|ACTIVE/);
    assert.doesNotMatch(html, /cc_chat_ops/);
  });

  it("A21: T29 split — New Chat allowed; the only file input is the Attach button's", () => {
    // Re-read after edits in this suite's process lifetime.
    const ux = fs.readFileSync(path.join(ROOT, "public/rick-chat-ux.js"), "utf8");
    const pages = fs.readFileSync(path.join(ROOT, "lib/stage-a-pages.js"), "utf8");
    assert.match(ux, /\/api\/chat\/new|data-rick-chat-new/);
    assert.match(pages, /New Chat/);
    assert.doesNotMatch(ux, /<input(?![^>]*id=["']chat-file-input["'])[^>]*type=["']file["']|image upload/i);
    assert.doesNotMatch(ux, /<input[^>]+accept=["']image/i);
    assert.doesNotMatch(pages, /<input(?![^>]*id=["']chat-file-input["'])[^>]*type=["']file["']|image upload/i);
    assert.doesNotMatch(pages, /<input[^>]+accept=["']image/i);
  });

  it("A25: authority wall constants unchanged", () => {
    assert.equal(CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY, false);
    assert.equal(CHAT_CAN_BYPASS_AUTHORITY, false);
    assert.equal(CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL, false);
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
    assert.equal(CHAT_THREAD_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(CHAT_THREAD_WALLS.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
    assert.equal(CHAT_THREAD_WALLS.AUTHORITY_EXPANSION, "NO");
    assert.equal(CHAT_THREAD_WALLS.ROADMAP_ITEM_11, "NOT_STARTED");
    assert.equal(CHAT_THREAD_WALLS.MEMORY_EXTRACTION, "NO");
    assert.equal(CHAT_THREAD_WALLS.ATTACHMENTS, "SAFE_TYPES_OWNER_ONLY");
    assert.equal(CHAT_THREAD_WALLS.ARCHIVED_REACTIVATE, "OWNER_CONTINUE_ONLY");
  });

  it("getOrCreatePrimaryThread recovers active USER (compat)", () => {
    const t = getOrCreatePrimaryThread();
    assert.equal(t.thread_kind || getChatThreadById(t.thread_id).thread_kind, THREAD_KIND_USER);
    assert.notEqual(t.thread_id, OPS_THREAD_ID);
  });
});

describe("Roadmap #10 Slice-1 HTTP New Chat", () => {
  it("POST /api/chat/new archives and returns sessions; ignores forged threadId", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const headers = { cookie };
      const page = await httpRequest(base, "GET", "/chat", { headers });
      assert.equal(page.status, 200);
      assert.match(page.body, /New Chat/);
      assert.match(page.body, /data-rick-chat-new/);
      assert.doesNotMatch(page.body, /cc_chat_ops/);
      const csrf = extractCsrf(page.body);
      const expectedThreadId = extractActiveThreadId(page.body);

      // Seed a message via API so New Chat is not no-op.
      const creq = `creq_${Date.now().toString(36)}_r10s1`;
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf,
          expectedThreadId,
          message: "seed for new chat",
          clientRequestId: creq,
          threadId: "cc_thr_forged_should_ignore",
          tenant_bind_key: "BOUND:evil",
        }),
      });
      assert.equal(sent.status, 200);

      const page2 = await httpRequest(base, "GET", "/chat", { headers });
      const csrf2 = extractCsrf(page2.body);
      const expectedThreadId2 = extractActiveThreadId(page2.body);
      const neu = await httpRequest(base, "POST", "/api/chat/new", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf: csrf2,
          expectedThreadId: expectedThreadId2,
          threadId: "cc_thr_forged",
          tenant_bind_key: "BOUND:evil",
        }),
      });
      assert.equal(neu.status, 200);
      assert.equal(neu.json.ok, true);
      assert.equal(neu.json.noop, false);
      assert.ok(String(neu.json.createdThreadId).startsWith("cc_thr_"));
      assert.equal(neu.json.grantsSensitiveAuthority, false);
      assert.ok(Array.isArray(neu.json.sessions));
      assert.ok(!neu.json.sessions.some((s) => s.threadId === "cc_chat_ops"));

      // Empty New Chat no-op
      const page3 = await httpRequest(base, "GET", "/chat", { headers });
      const csrf3 = extractCsrf(page3.body);
      const expectedThreadId3 = extractActiveThreadId(page3.body);
      const noop = await httpRequest(base, "POST", "/api/chat/new", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf: csrf3,
          expectedThreadId: expectedThreadId3,
        }),
      });
      assert.equal(noop.status, 200);
      assert.equal(noop.json.noop, true);
      assert.equal(noop.json.threadId, neu.json.createdThreadId);
    });
  });
});

/**
 * Repair-1 — ARCHIVED_COMPLETION_NOT_REQUEST_BOUND defect class.
 * Proves Item #6 request-bound completion; generic assistant insert fails closed.
 */
describe("Roadmap #10 Slice-1 Repair-1 archived completion authority", () => {
  let origFetch;
  before(() => {
    origFetch = globalThis.fetch;
  });
  after(() => {
    globalThis.fetch = origFetch;
  });
  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r10-r1-"));
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    process.env.OLLAMA_API_KEY = "test-key-not-real";
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    globalThis.fetch = origFetch;
    closeDb();
    if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
    DATA_DIR = null;
    delete process.env.OLLAMA_API_KEY;
  });

  function bindRunningRequest(threadId, message, tenantBindKey = LEGACY_TENANT_BIND_KEY) {
    const creq = mintClientRequestId();
    const hash = computeMessageBindHash({ threadId, message, tenantBindKey });
    const claim = claimOrGetChatRequest({
      clientRequestId: creq,
      threadId,
      messageBindHash: hash,
      tenantBindKey,
      insertUserMessage: () => insertChatMessage(threadId, "user", message),
    });
    const running = tryBeginChatRequestExecution(claim.row);
    assert.ok(running);
    assert.equal(running.state, "RUNNING");
    return { creq, running };
  }

  it("R1/R2/R3: generic USER and assistant writes to ARCHIVED reject", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "archive-me");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.throws(
      () => insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "nope"),
      (e) => e && e.code === CHAT_THREAD_ARCHIVED_READONLY,
    );
    assert.throws(
      () => insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "assistant", "nope"),
      (e) => e && e.code === CHAT_THREAD_ARCHIVED_READONLY,
    );
    // Even if a caller tries to smuggle item6ChatRequestId through public API — stripped.
    assert.throws(
      () =>
        insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "assistant", "smuggle", null, {
          item6ChatRequestId: "creq_fake",
          allowArchivedCompletion: true,
          callerBindKey: LEGACY_TENANT_BIND_KEY,
        }),
      (e) => e && e.code === CHAT_THREAD_ARCHIVED_READONLY,
    );
  });

  it("R4–R8: real Item #6 in-flight + New Chat → completion on A; new send on B", async () => {
    let archivedDuringFetch = false;
    globalThis.fetch = async () => {
      if (!archivedDuringFetch) {
        archivedDuringFetch = true;
        const r = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
        assert.equal(r.noop, false);
        assert.equal(
          getChatThreadById(LEGACY_PRIMARY_THREAD_ID).status,
          THREAD_STATUS_ARCHIVED,
        );
      }
      return {
        ok: true,
        status: 200,
        async text() {
          return "";
        },
        async json() {
          return {
            choices: [
              { message: { content: "ASSISTANT_COMPLETION_ON_ARCHIVED_A" } },
            ],
          };
        },
      };
    };

    const creq = mintClientRequestId();
    const result = await sendRickChat({
      message:
        "Ordinary chat only. Do not run diagnostics or local actions. Reply briefly.",
      clientRequestId: creq,
      tenantOpts: {},
    });
    assert.equal(result.ok, true);
    assert.equal(result.state, "COMPLETED");
    assert.match(result.reply.content, /ASSISTANT_COMPLETION_ON_ARCHIVED_A/);

    const req = getDbInternal()
      .prepare(
        `SELECT thread_id, state, assistant_message_id, client_request_id
         FROM chat_requests WHERE client_request_id = ?`,
      )
      .get(creq);
    assert.equal(req.thread_id, LEGACY_PRIMARY_THREAD_ID);
    assert.equal(req.state, "COMPLETED");
    assert.ok(req.assistant_message_id);

    const asst = getDbInternal()
      .prepare(`SELECT thread_id, content FROM chat_messages WHERE message_id = ?`)
      .get(req.assistant_message_id);
    assert.equal(asst.thread_id, LEGACY_PRIMARY_THREAD_ID);
    assert.match(asst.content, /ASSISTANT_COMPLETION_ON_ARCHIVED_A/);

    // R8 — subsequent send targets B only
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      async text() {
        return "";
      },
      async json() {
        return { choices: [{ message: { content: "ON_THREAD_B" } }] };
      },
    });
    const active = resolveActiveUserThread(LEGACY_TENANT_BIND_KEY);
    assert.notEqual(active.thread_id, LEGACY_PRIMARY_THREAD_ID);
    const r2 = await sendRickChat({
      message: "follow-up on new chat please",
      clientRequestId: mintClientRequestId(),
      tenantOpts: {},
    });
    assert.equal(r2.userMessage.thread_id, active.thread_id);
    const follow = getDbInternal()
      .prepare(
        `SELECT thread_id FROM chat_messages WHERE content = ? ORDER BY created_at DESC LIMIT 1`,
      )
      .get("follow-up on new chat please");
    assert.equal(follow.thread_id, active.thread_id);
    assert.notEqual(follow.thread_id, LEGACY_PRIMARY_THREAD_ID);
  });

  it("R9: request bound to A cannot authorize write to archived C", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "A-seed");
    const { running } = bindRunningRequest(LEGACY_PRIMARY_THREAD_ID, "req-on-A");
    const neu = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    // Create unrelated archived thread C
    insertChatMessage(neu.createdThreadId, "user", "B-seed");
    const again = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    const threadC = neu.createdThreadId;
    assert.equal(getChatThreadById(threadC).status, THREAD_STATUS_ARCHIVED);
    void again;

    assert.throws(
      () =>
        assertChatRequestAuthorizesArchivedAssistantWrite({
          chatRequestId: running.request_id,
          threadId: threadC,
          tenantBindKey: LEGACY_TENANT_BIND_KEY,
        }),
      (e) => e && e.code === CHAT_REQUEST_THREAD_MISMATCH,
    );
  });

  it("R10: wrong tenant_bind_key fails closed", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "tenant-seed");
    const { running } = bindRunningRequest(LEGACY_PRIMARY_THREAD_ID, "tenant-msg");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.throws(
      () =>
        assertChatRequestAuthorizesArchivedAssistantWrite({
          chatRequestId: running.request_id,
          threadId: LEGACY_PRIMARY_THREAD_ID,
          tenantBindKey: "BOUND:other-tenant",
        }),
      (e) => e && e.code === CHAT_THREAD_TENANT_MISMATCH,
    );
  });

  it("R11: invented client/request id cannot gain archived completion authority", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "invent-seed");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.throws(
      () =>
        assertChatRequestAuthorizesArchivedAssistantWrite({
          chatRequestId: "creq_does_not_exist_zzzz",
          threadId: LEGACY_PRIMARY_THREAD_ID,
          tenantBindKey: LEGACY_TENANT_BIND_KEY,
        }),
      (e) => e && e.code === CHAT_REQUEST_NOT_FOUND,
    );
  });

  it("R12: COMPLETED request cannot be reused as archived-write authority", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "done-seed");
    const { running } = bindRunningRequest(LEGACY_PRIMARY_THREAD_ID, "done-msg");
    transitionChatRequest(running, "COMPLETED", {});
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.throws(
      () =>
        assertChatRequestAuthorizesArchivedAssistantWrite({
          chatRequestId: running.request_id,
          threadId: LEGACY_PRIMARY_THREAD_ID,
          tenantBindKey: LEGACY_TENANT_BIND_KEY,
        }),
      (e) => e && e.code === CHAT_REQUEST_NOT_IN_FLIGHT,
    );
    // Idempotent observer replay must not insert a new assistant row.
    const before = countThreadMessages(LEGACY_PRIMARY_THREAD_ID);
    // Public insert still rejected
    assert.throws(
      () => insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "assistant", "replay-insert"),
      (e) => e && e.code === CHAT_THREAD_ARCHIVED_READONLY,
    );
    assert.equal(countThreadMessages(LEGACY_PRIMARY_THREAD_ID), before);
  });

  it("R13: OPS diagnostics still succeed only via OPS authorization", async () => {
    const ops = resolveOrCreateOpsThread(LEGACY_TENANT_BIND_KEY);
    const result = await runChatSessionOpenDiagnostics({
      force: true,
      tenantOpts: {},
      pathConfig: { aliasOverrides: {}, extraRoots: [] },
      aliasOverrides: {},
      extraRoots: [],
    });
    assert.equal(result.opsThreadId, ops.thread_id);
    assert.ok(countThreadMessages(OPS_THREAD_ID) >= 1);
    // OPS is not USER-archived path
    assert.notEqual(ops.thread_kind, THREAD_KIND_USER);
  });

  it("R14: archived threads listed read-only", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "list-ro");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    const listed = listUserThreads(LEGACY_TENANT_BIND_KEY);
    const arch = listed.find((t) => t.threadId === LEGACY_PRIMARY_THREAD_ID);
    assert.ok(arch);
    assert.equal(arch.status, "ARCHIVED");
    assert.equal(arch.writable, false);
  });

  it("R18: authority walls unchanged after Repair-1", () => {
    assert.equal(CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY, false);
    assert.equal(CHAT_CAN_BYPASS_AUTHORITY, false);
    assert.equal(CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL, false);
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
    assert.equal(CHAT_THREAD_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(CHAT_THREAD_WALLS.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
    assert.equal(CHAT_THREAD_WALLS.AUTHORITY_EXPANSION, "NO");
    assert.equal(CHAT_THREAD_WALLS.ROADMAP_ITEM_11, "NOT_STARTED");
    assert.equal(CHAT_THREAD_WALLS.ARCHIVED_REACTIVATE, "OWNER_CONTINUE_ONLY");
    // Source wall: no role===assistant auto-allow
    const rick = fs.readFileSync(path.join(ROOT, "lib/rick-chat.js"), "utf8");
    assert.doesNotMatch(
      rick,
      /allowArchivedCompletion\s*=\s*[\s\S]{0,80}role\s*===\s*["']assistant["']/,
    );
    assert.match(rick, /assertChatRequestAuthorizesArchivedAssistantWrite/);
    assert.match(rick, /item6ChatRequestId/);
  });
});
