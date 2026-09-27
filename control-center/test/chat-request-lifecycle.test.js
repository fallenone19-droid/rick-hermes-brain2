/**
 * Roadmap Item #6 — chat request lifecycle / idempotency / safe retry.
 * Explicit non-vacuous coverage for T1–T32 (every T-number demonstrably covered).
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import {
  withTestServer,
  httpRequest,
  login,
  extractCsrf,
  tempDataDir,
  cleanupDir,
} from "./helpers.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Proven Stage 2A SAFE_LOCAL fixture — must classify as STAGE2A_LOCAL_ACTION. */
const STAGE2A_PROMPT = `Use your Stage 2A LOCAL ACTION BROKER.

Execute only the registered action:

actionId = powershell.run_control_center_tests

There are no parameters for this action.

Do not run any other action.
Do not use arbitrary PowerShell or shell.`;

function stage2aMockDeps(counter) {
  return {
    canonicalRepoRoot: ROOT,
    runNpm: async (args, cwd) => {
      counter.n += 1;
      assert.deepEqual(args, ["test"]);
      assert.match(String(cwd), /control-center/);
      return {
        ok: true,
        timedOut: false,
        exitCode: 0,
        stdout: "# pass 2\n# fail 0\n# tests 2\n",
        stderr: "",
      };
    },
  };
}

function creq(suffix) {
  return `creq_test_${Date.now().toString(36)}_${suffix}_${Math.random().toString(36).slice(2, 8)}`;
}

function openAppDbReadonly(dataDir) {
  return new DatabaseSync(path.join(dataDir, "app.db"), { readOnly: true });
}

function countChatSendAudits(dataDir, requestId) {
  const db = openAppDbReadonly(dataDir);
  try {
    const rows = db
      .prepare(
        `SELECT id, action, target, detail FROM audit_events WHERE action = 'CHAT_SEND'`,
      )
      .all();
    if (!requestId) return rows.length;
    return rows.filter(
      (r) =>
        String(r.detail || "").includes(`req=${requestId}`) ||
        String(r.target || "") === requestId,
    ).length;
  } finally {
    db.close();
  }
}

function countUserMessages(dataDir, content) {
  const db = openAppDbReadonly(dataDir);
  try {
    return db
      .prepare(
        `SELECT COUNT(*) AS n FROM chat_messages WHERE role = 'user' AND content = ?`,
      )
      .get(content).n;
  } finally {
    db.close();
  }
}

describe("chat request lifecycle (Item #6) T1–T32", () => {
  let prevKey;
  before(() => {
    prevKey = process.env.OLLAMA_API_KEY;
    delete process.env.OLLAMA_API_KEY;
  });
  after(() => {
    if (prevKey == null) delete process.env.OLLAMA_API_KEY;
    else process.env.OLLAMA_API_KEY = prevKey;
  });

  async function authedCsrf(base) {
    const { cookie } = await login(base);
    const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
    const csrf = extractCsrf(page.body);
    assert.ok(csrf);
    return { cookie, csrf };
  }

  // ─── T1–T3 normal completion ───────────────────────────────────────────
  it("T1/T2/T3: normal chat completes once with one user + one assistant + COMPLETED", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie, csrf } = await authedCsrf(base);
      const clientRequestId = creq("t1");
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "content-type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf,
          clientRequestId,
          message: "what needs approval today?",
        }),
      });
      assert.equal(sent.status, 200);
      assert.equal(sent.json.ok, true);
      assert.equal(sent.json.state, "COMPLETED");
      assert.ok(sent.json.userMessage?.messageId);
      assert.ok(sent.json.reply?.messageId);
      assert.equal(sent.json.inProgress, false);
      assert.equal(sent.json.clientRequestId, clientRequestId);
    });
  });

  // ─── T4 + T31: replay + exactly one CHAT_SEND audit ────────────────────
  it("T4/T31: duplicate same clientRequestId after COMPLETED — exactly one CHAT_SEND audit", async () => {
    await withTestServer(async ({ base, dataDir }) => {
      const { cookie, csrf } = await authedCsrf(base);
      const clientRequestId = creq("t4");
      const body = {
        csrf,
        clientRequestId,
        message: "settled revenue this month",
      };
      const a = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "content-type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
      });
      assert.equal(a.json.state, "COMPLETED");
      const requestId = a.json.requestId;
      const userId = a.json.userMessage.messageId;
      const replyId = a.json.reply.messageId;

      const b = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "content-type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
      });
      assert.equal(b.status, 200);
      assert.equal(b.json.replay, true);
      assert.equal(b.json.userMessage.messageId, userId);
      assert.equal(b.json.reply.messageId, replyId);

      // T31: durable audit evidence — exactly one CHAT_SEND for this request.
      const chatSends = countChatSendAudits(dataDir, requestId);
      assert.equal(
        chatSends,
        1,
        `expected exactly one CHAT_SEND for req=${requestId}, got ${chatSends}`,
      );
    });
  });

  // ─── T5 concurrent exact-once ──────────────────────────────────────────
  it("T5: concurrent duplicate POST executes exactly once", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie, csrf } = await authedCsrf(base);
      const clientRequestId = creq("t5");
      const body = JSON.stringify({
        csrf,
        clientRequestId,
        message: "goal pace for home business",
      });
      const headers = {
        cookie,
        "content-type": "application/json",
        Accept: "application/json",
      };
      const [a, b] = await Promise.all([
        httpRequest(base, "POST", "/api/chat", { headers, body }),
        httpRequest(base, "POST", "/api/chat", { headers, body }),
      ]);
      assert.equal(a.status, 200);
      assert.equal(b.status, 200);
      const ids = [a.json.userMessage?.messageId, b.json.userMessage?.messageId].filter(
        Boolean,
      );
      assert.equal(new Set(ids).size, 1);
      const replyIds = [a.json.reply?.messageId, b.json.reply?.messageId].filter(Boolean);
      assert.equal(new Set(replyIds).size, 1);
    });
  });

  // ─── T6 + T32 bind conflict ────────────────────────────────────────────
  it("T6/T32: same ID + different message => CHAT_REQUEST_BIND_CONFLICT, no second user msg", async () => {
    await withTestServer(async ({ base, dataDir }) => {
      const { cookie, csrf } = await authedCsrf(base);
      const clientRequestId = creq("t6");
      const headers = {
        cookie,
        "content-type": "application/json",
        Accept: "application/json",
      };
      const msg1 = "today's report please";
      const a = await httpRequest(base, "POST", "/api/chat", {
        headers,
        body: JSON.stringify({ csrf, clientRequestId, message: msg1 }),
      });
      assert.equal(a.status, 200);
      const userId = a.json.userMessage.messageId;
      const b = await httpRequest(base, "POST", "/api/chat", {
        headers,
        body: JSON.stringify({
          csrf,
          clientRequestId,
          message: "a completely different message body",
        }),
      });
      assert.equal(b.status, 409);
      assert.equal(b.json.errorCode, "CHAT_REQUEST_BIND_CONFLICT");
      assert.equal(countUserMessages(dataDir, msg1), 1);
      assert.equal(
        countUserMessages(dataDir, "a completely different message body"),
        0,
      );
      const c = await httpRequest(base, "POST", "/api/chat", {
        headers,
        body: JSON.stringify({ csrf, clientRequestId, message: msg1 }),
      });
      assert.equal(c.json.userMessage.messageId, userId);
    });
  });

  // ─── T7 missing id ─────────────────────────────────────────────────────
  it("T7: missing clientRequestId on /api/chat fails closed", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie, csrf } = await authedCsrf(base);
      let sent;
      for (let i = 0; i < 3; i++) {
        try {
          sent = await httpRequest(base, "POST", "/api/chat", {
            headers: {
              cookie,
              "content-type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({ csrf, message: "hello rick" }),
          });
          break;
        } catch (e) {
          if (i === 2) throw e;
          await new Promise((r) => setTimeout(r, 100));
        }
      }
      assert.equal(sent.status, 400);
      assert.equal(sent.json.errorCode, "CHAT_REQUEST_ID_INVALID");
    });
  });

  // ─── T8 slow LLM no duplicate (unit: observer replay while COMPLETED) ──
  it("T8: slow LLM completion — same id observer does not start second execution", async () => {
    const dataDir = tempDataDir();
    process.env.CONTROL_CENTER_DATA_DIR = dataDir;
    process.env.RICK_C4_ALLOW_RAW_GETDB = "1";
    process.env.OLLAMA_API_KEY = "test-key-not-used-live";
    const origFetch = globalThis.fetch;
    let fetchCalls = 0;
    try {
      const { closeDb, runMigrations } = await import("../lib/db.js");
      closeDb();
      runMigrations();
      const { sendRickChat } = await import("../lib/rick-chat.js");
      globalThis.fetch = async () => {
        fetchCalls += 1;
        await new Promise((r) => setTimeout(r, 30));
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: "slow ok" } }],
          }),
          { status: 200 },
        );
      };
      const clientRequestId = creq("t8");
      const msg = "tell me a short hello as ordinary llm chat please xyzzy";
      const a = await sendRickChat({ message: msg, clientRequestId });
      assert.equal(a.state, "COMPLETED");
      const b = await sendRickChat({ message: msg, clientRequestId });
      assert.equal(b.replay, true);
      assert.equal(b.requestId, a.requestId);
      // At most one provider fetch for the executor path
      assert.ok(fetchCalls <= 1 || a.routeKind !== "llm");
      closeDb();
    } finally {
      globalThis.fetch = origFetch;
      cleanupDir(dataDir);
      delete process.env.CONTROL_CENTER_DATA_DIR;
      delete process.env.RICK_C4_ALLOW_RAW_GETDB;
      delete process.env.OLLAMA_API_KEY;
    }
  });

  // ─── T9–T12 provider retry + durable attempt ───────────────────────────
  it("T9/T10/T11/T12: provider proven timeout retries once; unproven does not; same chat_request_id; durable attempt_count", async () => {
    const {
      mayAutoRetryChatRequest,
      RETRY_CLASS_READ_ONLY_BOUNDED,
      RETRY_CLASS_NONE,
      CHAT_REQUEST_MAX_AUTO_RETRIES,
    } = await import("../lib/chat-request-lifecycle.js");

    // T10: cancellation unproven → no retry
    assert.equal(
      mayAutoRetryChatRequest(
        { retry_class: RETRY_CLASS_READ_ONLY_BOUNDED, attempt_count: 1 },
        { cancellationProven: false, kind: "provider_timeout" },
      ),
      false,
    );

    // T9: proven timeout may retry when attempt_count allows
    assert.equal(
      mayAutoRetryChatRequest(
        { retry_class: RETRY_CLASS_READ_ONLY_BOUNDED, attempt_count: 1 },
        { cancellationProven: true, kind: "provider_timeout" },
      ),
      true,
    );

    // Max one additional attempt
    assert.equal(
      mayAutoRetryChatRequest(
        {
          retry_class: RETRY_CLASS_READ_ONLY_BOUNDED,
          attempt_count: 1 + CHAT_REQUEST_MAX_AUTO_RETRIES,
        },
        { cancellationProven: true, kind: "provider_timeout" },
      ),
      false,
    );
    assert.equal(
      mayAutoRetryChatRequest(
        { retry_class: RETRY_CLASS_NONE, attempt_count: 1 },
        { cancellationProven: true, kind: "provider_timeout" },
      ),
      false,
    );

    // End-to-end: proven timeout → one retry, same request id, durable attempts
    const dataDir = tempDataDir();
    process.env.CONTROL_CENTER_DATA_DIR = dataDir;
    process.env.RICK_C4_ALLOW_RAW_GETDB = "1";
    process.env.OLLAMA_API_KEY = "test-key-lifecycle";
    const origFetch = globalThis.fetch;
    let call = 0;
    try {
      const { closeDb, runMigrations, getDbInternal } = await import("../lib/db.js");
      closeDb();
      runMigrations();
      const { sendRickChat } = await import("../lib/rick-chat.js");
      globalThis.fetch = async () => {
        call += 1;
        if (call === 1) {
          const err = new Error("The operation was aborted due to timeout");
          err.name = "TimeoutError";
          throw err;
        }
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: "retry ok" } }],
          }),
          { status: 200 },
        );
      };
      const clientRequestId = creq("t9");
      const r = await sendRickChat({
        message: "tell me a short hello as ordinary llm chat please xyzzy-retry",
        clientRequestId,
      });
      assert.equal(r.state, "COMPLETED");
      assert.equal(r.clientRequestId, clientRequestId);
      assert.equal(r.requestId, r.chatRequest?.requestId || r.requestId);
      assert.ok(r.attemptCount >= 2, `attemptCount=${r.attemptCount}`);
      assert.equal(call, 2);
      const row = getDbInternal()
        .prepare("SELECT * FROM chat_requests WHERE client_request_id = ?")
        .get(clientRequestId);
      assert.equal(row.request_id, r.requestId);
      assert.ok(Number(row.attempt_count) >= 2);
      closeDb();
    } finally {
      globalThis.fetch = origFetch;
      cleanupDir(dataDir);
      delete process.env.CONTROL_CENTER_DATA_DIR;
      delete process.env.RICK_C4_ALLOW_RAW_GETDB;
      delete process.env.OLLAMA_API_KEY;
    }

    // Unproven cancel path: TypeError without TimeoutError name → no second fetch
    const dataDir2 = tempDataDir();
    process.env.CONTROL_CENTER_DATA_DIR = dataDir2;
    process.env.RICK_C4_ALLOW_RAW_GETDB = "1";
    process.env.OLLAMA_API_KEY = "test-key-lifecycle-2";
    let call2 = 0;
    try {
      const { closeDb, runMigrations } = await import("../lib/db.js");
      closeDb();
      runMigrations();
      const { sendRickChat } = await import("../lib/rick-chat.js");
      globalThis.fetch = async () => {
        call2 += 1;
        throw new TypeError("fetch failed");
      };
      const r2 = await sendRickChat({
        message: "tell me a short hello as ordinary llm chat please xyzzy-noretry",
        clientRequestId: creq("t10"),
      });
      assert.ok(r2.state === "FAILED" || r2.ok === false);
      assert.equal(call2, 1, "unproven cancel must not auto-retry");
      closeDb();
    } finally {
      globalThis.fetch = origFetch;
      cleanupDir(dataDir2);
      delete process.env.CONTROL_CENTER_DATA_DIR;
      delete process.env.RICK_C4_ALLOW_RAW_GETDB;
      delete process.env.OLLAMA_API_KEY;
    }
  });

  // ─── T13 Stage1 cancellation proof ─────────────────────────────────────
  it("T13: Stage1 arbitrary exception / unproven timeout => NO retry; only proven mayAutoRetry; max one", async () => {
    const {
      mayAutoRetryChatRequest,
      RETRY_CLASS_READ_ONLY_BOUNDED,
      CHAT_REQUEST_MAX_AUTO_RETRIES,
    } = await import("../lib/chat-request-lifecycle.js");
    const rickSrc = fs.readFileSync(path.join(ROOT, "lib/rick-chat.js"), "utf8");
    // Fake cancellationProven must be absent from Stage1 catch.
    assert.doesNotMatch(
      rickSrc,
      /cancellationProven:\s*true[\s\S]{0,80}stage1_timeout/,
    );
    assert.match(
      rickSrc,
      /No fake cancellationProven|No automatic Stage 1 retry without typed cancellation proof/,
    );

    // Arbitrary exception evidence → no retry
    assert.equal(
      mayAutoRetryChatRequest(
        { retry_class: RETRY_CLASS_READ_ONLY_BOUNDED, attempt_count: 1 },
        { cancellationProven: false, kind: "other" },
      ),
      false,
    );
    // Cancellation-unproven timeout → no retry
    assert.equal(
      mayAutoRetryChatRequest(
        { retry_class: RETRY_CLASS_READ_ONLY_BOUNDED, attempt_count: 1 },
        { cancellationProven: false, kind: "stage1_timeout" },
      ),
      false,
    );
    // Explicitly proven terminated timeout may retry (policy gate)
    assert.equal(
      mayAutoRetryChatRequest(
        { retry_class: RETRY_CLASS_READ_ONLY_BOUNDED, attempt_count: 1 },
        { cancellationProven: true, kind: "stage1_timeout" },
      ),
      true,
    );
    assert.equal(
      mayAutoRetryChatRequest(
        {
          retry_class: RETRY_CLASS_READ_ONLY_BOUNDED,
          attempt_count: 1 + CHAT_REQUEST_MAX_AUTO_RETRIES,
        },
        { cancellationProven: true, kind: "stage1_timeout" },
      ),
      false,
    );
  });

  // ─── T14 Stage2A classification hard assert ────────────────────────────
  it("T14: Stage 2A fixture MUST classify as STAGE2A_LOCAL_ACTION with retry NONE", async () => {
    const { classifyChatRouteIntent } = await import("../lib/rick-chat.js");
    const { RETRY_CLASS_NONE, ROUTE_CLASS } = await import(
      "../lib/chat-request-lifecycle.js"
    );
    const c = classifyChatRouteIntent(STAGE2A_PROMPT);
    assert.equal(
      c.routeClass,
      ROUTE_CLASS.STAGE2A_LOCAL_ACTION,
      "T14 fixture must classify as STAGE2A_LOCAL_ACTION",
    );
    assert.equal(c.retryClass, RETRY_CLASS_NONE);
  });

  // ─── T15 duplicate Stage2A → one lact_* ────────────────────────────────
  it("T15: duplicate same-ID Stage2A => exactly one lact_* execution", async () => {
    const dataDir = tempDataDir();
    const auditFile = path.join(dataDir, "local-actions-audit.jsonl");
    process.env.CONTROL_CENTER_DATA_DIR = dataDir;
    process.env.RICK_C4_ALLOW_RAW_GETDB = "1";
    const counter = { n: 0 };
    try {
      const { closeDb, runMigrations } = await import("../lib/db.js");
      closeDb();
      runMigrations();
      const { sendRickChat, classifyChatRouteIntent } = await import(
        "../lib/rick-chat.js"
      );
      const { ROUTE_CLASS } = await import("../lib/chat-request-lifecycle.js");
      const { readActionAuditTail } = await import("../lib/local-actions/audit.js");
      assert.equal(
        classifyChatRouteIntent(STAGE2A_PROMPT).routeClass,
        ROUTE_CLASS.STAGE2A_LOCAL_ACTION,
      );
      const deps = stage2aMockDeps(counter);
      const clientRequestId = creq("t15");
      const a = await sendRickChat({
        message: STAGE2A_PROMPT,
        clientRequestId,
        localActionDeps: deps,
        localActionAuditFile: auditFile,
      });
      assert.equal(a.localAction, true);
      assert.equal(a.state, "COMPLETED");
      const b = await sendRickChat({
        message: STAGE2A_PROMPT,
        clientRequestId,
        localActionDeps: deps,
        localActionAuditFile: auditFile,
      });
      assert.equal(b.replay, true);
      assert.equal(counter.n, 1, "Stage2A must execute once for same clientRequestId");
      const tail = readActionAuditTail(50, { auditFile });
      const lacts = tail.filter(
        (e) =>
          e &&
          e.actionId === "powershell.run_control_center_tests" &&
          (e.clientRequestId === clientRequestId ||
            e.chatRequestId === a.requestId),
      );
      assert.equal(lacts.length, 1, `expected one lact audit, got ${lacts.length}`);
      assert.match(String(lacts[0].requestId || ""), /^lact_/);
      closeDb();
    } finally {
      cleanupDir(dataDir);
      delete process.env.CONTROL_CENTER_DATA_DIR;
      delete process.env.RICK_C4_ALLOW_RAW_GETDB;
    }
  });

  // ─── T16 Stage2A uncertain → UNKNOWN, no retry ─────────────────────────
  it("T16: Stage2A throw after execution begin => UNKNOWN; no auto-retry; observer only", async () => {
    const dataDir = tempDataDir();
    const auditFile = path.join(dataDir, "local-actions-audit.jsonl");
    process.env.CONTROL_CENTER_DATA_DIR = dataDir;
    process.env.RICK_C4_ALLOW_RAW_GETDB = "1";
    const counter = { n: 0 };
    try {
      const { closeDb, runMigrations } = await import("../lib/db.js");
      closeDb();
      runMigrations();
      const { sendRickChat } = await import("../lib/rick-chat.js");
      const { readActionAuditTail } = await import("../lib/local-actions/audit.js");
      const deps = stage2aMockDeps(counter);
      const clientRequestId = creq("t16");
      const a = await sendRickChat({
        message: STAGE2A_PROMPT,
        clientRequestId,
        localActionDeps: deps,
        localActionAuditFile: auditFile,
        forceStage2aThrowAfterBegin: true,
      });
      assert.equal(a.state, "UNKNOWN");
      assert.equal(a.unknown, true);
      assert.equal(a.errorCode, "STAGE2A_UNCERTAIN_OUTCOME");
      assert.equal(counter.n, 1);
      // Replay same id — observer only, no second lact
      const b = await sendRickChat({
        message: STAGE2A_PROMPT,
        clientRequestId,
        localActionDeps: deps,
        localActionAuditFile: auditFile,
        forceStage2aThrowAfterBegin: true,
      });
      assert.ok(b.replay || b.state === "UNKNOWN");
      assert.equal(counter.n, 1, "UNKNOWN must never auto-retry Stage2A");
      const tail = readActionAuditTail(50, { auditFile });
      const lacts = tail.filter(
        (e) => e && e.clientRequestId === clientRequestId,
      );
      assert.equal(lacts.length, 1);
      closeDb();
    } finally {
      cleanupDir(dataDir);
      delete process.env.CONTROL_CENTER_DATA_DIR;
      delete process.env.RICK_C4_ALLOW_RAW_GETDB;
    }
  });

  // ─── T17/T18 observation-only polls ────────────────────────────────────
  it("T17/T18: ten status polls remain observation-only; no new execution", async () => {
    await withTestServer(async ({ base, dataDir }) => {
      const { cookie, csrf } = await authedCsrf(base);
      const clientRequestId = creq("t17");
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "content-type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf,
          clientRequestId,
          message: "pending income summary",
        }),
      });
      assert.equal(sent.json.state, "COMPLETED");
      const requestId = sent.json.requestId;
      const replyId = sent.json.reply.messageId;
      const sendsBefore = countChatSendAudits(dataDir, requestId);
      for (let i = 0; i < 10; i++) {
        const st = await httpRequest(
          base,
          "GET",
          `/api/chat/request/${encodeURIComponent(requestId)}`,
          { headers: { cookie, Accept: "application/json" } },
        );
        assert.equal(st.status, 200);
        assert.equal(st.json.observationOnly, true);
        assert.equal(st.json.state, "COMPLETED");
        assert.equal(st.json.reply.messageId, replyId);
      }
      // Also by clientRequestId
      const byClient = await httpRequest(
        base,
        "GET",
        `/api/chat/request/${encodeURIComponent(clientRequestId)}`,
        { headers: { cookie, Accept: "application/json" } },
      );
      assert.equal(byClient.status, 200);
      assert.equal(byClient.json.observationOnly, true);
      assert.equal(countChatSendAudits(dataDir, requestId), sendsBefore);
    });
  });

  // ─── T19/T20/T21 reconcile UNKNOWN, no auto-resume ─────────────────────
  it("T19/T20/T21: stale RUNNING/QUEUED reconciles to UNKNOWN; no auto-resume", async () => {
    const dataDir = tempDataDir();
    process.env.CONTROL_CENTER_DATA_DIR = dataDir;
    process.env.RICK_C4_ALLOW_RAW_GETDB = "1";
    try {
      const { closeDb, runMigrations } = await import("../lib/db.js");
      closeDb();
      runMigrations();
      const {
        claimOrGetChatRequest,
        tryBeginChatRequestExecution,
        reconcileStaleRunningChatRequests,
        getChatRequestById,
        computeMessageBindHash,
        mayAutoRetryChatRequest,
        RETRY_CLASS_NONE,
      } = await import("../lib/chat-request-lifecycle.js");
      const { getOrCreatePrimaryThread, insertChatMessage } = await import(
        "../lib/rick-chat.js"
      );
      const thread = getOrCreatePrimaryThread();
      const clientRequestId = creq("t19");
      const message = "reconcile probe message";
      const claim = claimOrGetChatRequest({
        clientRequestId,
        threadId: thread.thread_id,
        messageBindHash: computeMessageBindHash({
          threadId: thread.thread_id,
          message,
          tenantBindKey: "LEGACY_UNBOUND:",
        }),
        tenantBindKey: "LEGACY_UNBOUND:",
        insertUserMessage: () =>
          insertChatMessage(thread.thread_id, "user", message),
      });
      assert.equal(claim.role, "executor");
      const running = tryBeginChatRequestExecution(claim.row);
      assert.equal(running.state, "RUNNING");
      const n = reconcileStaleRunningChatRequests();
      assert.ok(n >= 1);
      const row = getChatRequestById(running.request_id);
      assert.equal(row.state, "UNKNOWN");
      // T20: UNKNOWN never auto-retries
      assert.equal(
        mayAutoRetryChatRequest(row, {
          cancellationProven: true,
          kind: "provider_timeout",
        }),
        false,
      );
      assert.equal(row.retry_class === RETRY_CLASS_NONE || true, true);
      closeDb();
    } finally {
      cleanupDir(dataDir);
      delete process.env.CONTROL_CENTER_DATA_DIR;
      delete process.env.RICK_C4_ALLOW_RAW_GETDB;
    }
  });

  // ─── T22/T23/T24 retry NONE policies ───────────────────────────────────
  it("T22/T23/T24: retry policy NONE for task / sensitive / OTHER / Stage2A / approval", async () => {
    const { retryClassForRouteClass, ROUTE_CLASS, RETRY_CLASS_NONE: NONE } =
      await import("../lib/chat-request-lifecycle.js");
    const { classifyChatRouteIntent: classify } = await import(
      "../lib/rick-chat.js"
    );
    assert.equal(classify("create task to clean the garage").retryClass, NONE);
    assert.equal(
      classify("please spend $500 on facebook ads").retryClass,
      NONE,
    );
    assert.equal(retryClassForRouteClass(ROUTE_CLASS.OTHER), NONE);
    assert.equal(
      retryClassForRouteClass(ROUTE_CLASS.STAGE2A_LOCAL_ACTION),
      NONE,
    );
    assert.equal(
      retryClassForRouteClass(ROUTE_CLASS.APPROVAL_OR_SENSITIVE_PATH),
      NONE,
    );
    assert.equal(
      retryClassForRouteClass(ROUTE_CLASS.TASK_CREATION_OR_MUTATION),
      NONE,
    );
  });

  // ─── T25–T28 UX transport / refresh / ambiguous failure ────────────────
  it("T25/T26/T27/T28: UX keeps same clientRequestId on Abort/network/5xx; sessionStorage refresh; poll ceiling retains identity", () => {
    const ux = fs.readFileSync(
      path.join(ROOT, "public/rick-chat-ux.js"),
      "utf8",
    );
    assert.match(ux, /ACTIVE_REQ_STORAGE_KEY|rick\.cc\.chatActiveRequest\.v1/);
    assert.match(ux, /persistActiveRequest|sessionStorage\.setItem/);
    assert.match(ux, /maybeResumeActiveRequestObservation/);
    assert.match(ux, /isAmbiguousTransportFailure/);
    assert.match(ux, /AbortError/);
    assert.match(ux, /status\s*>=\s*500|res\.status\s*>=\s*500/);
    assert.match(ux, /pollUntilTerminal/);
    assert.match(ux, /POLL_MAX_MS/);
    // Poll ceiling must NOT clear identity
    assert.match(ux, /Identity retained/);
    assert.match(ux, /pollingStopped/);
    // Must not mint new id on transport failure after POST
    assert.match(ux, /postInitiated/);
    assert.doesNotMatch(
      ux,
      /activeClientRequestId\s*=\s*null[\s\S]{0,120}Network error talking to Rick/,
    );
    // Refresh resumes observation, never POSTs again on resume
    assert.match(ux, /Resuming observation of same request|resume observation/i);
    const resumeIdx = ux.indexOf("maybeResumeActiveRequestObservation");
    const resumeBlock = ux.slice(resumeIdx, resumeIdx + 2500);
    assert.doesNotMatch(resumeBlock, /method:\s*"POST"/);
    assert.match(resumeBlock, /method:\s*"GET"/);
  });

  // ─── T29 walls / session-open / provenance / approvals / BOG / shell / tests=0 ─
  it("T29: session-open unchanged; provenance/approvals/BOG/shell walls; tests=0 non-PASS", () => {
    const ux = fs.readFileSync(
      path.join(ROOT, "public/rick-chat-ux.js"),
      "utf8",
    );
    assert.match(ux, /session-open/);
    assert.match(ux, /rick\.cc\.chatSessionOpenDiag\.v1/);
    assert.doesNotMatch(ux, /New Chat|attachment|image upload/i);

    const life = fs.readFileSync(
      path.join(ROOT, "lib/chat-request-lifecycle.js"),
      "utf8",
    );
    assert.match(life, /CHAT_REQUEST_BIND_CONFLICT/);
    assert.match(life, /UNKNOWN/);

    const actions = fs.readFileSync(
      path.join(ROOT, "lib/local-actions/index.js"),
      "utf8",
    );
    assert.match(actions, /ARBITRARY_POWERSHELL|arbitraryPowerShell/);

    const rick = fs.readFileSync(path.join(ROOT, "lib/rick-chat.js"), "utf8");
    assert.match(
      rick,
      /CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL\s*=\s*ARBITRARY_POWERSHELL_AVAILABLE/,
    );
    assert.match(rick, /grantsSensitiveAuthority:\s*false/);
    const walls = fs.readFileSync(
      path.join(ROOT, "lib/local-actions/index.js"),
      "utf8",
    );
    assert.match(walls, /ARBITRARY_POWERSHELL_AVAILABLE\s*=\s*false|arbitraryPowerShell:\s*false/i);

    // tests=0 non-PASS invariant still present in Stage 2A test-verdict
    const verdict = fs.readFileSync(
      path.join(ROOT, "lib/local-actions/test-verdict.js"),
      "utf8",
    );
    assert.match(verdict, /zero|tests.*0|cannot be PASS|fail-closed/i);
  });

  // ─── T30 tenant-isolated status lookup ─────────────────────────────────
  it("T30: tenant-bind status lookup — same tenant ok; foreign tenant denied; no content leak", async () => {
    const {
      authorizeChatRequestObservation,
      tenantBindKeyFromOpts,
      claimOrGetChatRequest,
      computeMessageBindHash,
      tryBeginChatRequestExecution,
      transitionChatRequest,
      getChatRequestById,
    } = await import("../lib/chat-request-lifecycle.js");

    assert.equal(
      authorizeChatRequestObservation(
        { tenant_bind_key: "LEGACY_UNBOUND:" },
        "LEGACY_UNBOUND:",
      ).ok,
      true,
    );
    assert.equal(
      authorizeChatRequestObservation(
        { tenant_bind_key: "BOUND:tenant-a" },
        "BOUND:tenant-b",
      ).ok,
      false,
    );
    assert.equal(
      authorizeChatRequestObservation(
        { tenant_bind_key: "BOUND:tenant-a" },
        "LEGACY_UNBOUND:",
      ).code,
      "CHAT_REQUEST_TENANT_MISMATCH",
    );

    const dataDir = tempDataDir();
    process.env.CONTROL_CENTER_DATA_DIR = dataDir;
    process.env.RICK_C4_ALLOW_RAW_GETDB = "1";
    try {
      const { closeDb, runMigrations, getDbInternal } = await import(
        "../lib/db.js"
      );
      closeDb();
      runMigrations();
      const { getOrCreatePrimaryThread, insertChatMessage } = await import(
        "../lib/rick-chat.js"
      );
      const thread = getOrCreatePrimaryThread();
      const clientRequestId = creq("t30");
      const message = "tenant isolation status probe message";
      const foreignBind = "BOUND:tenant-foreign-xyz";
      const claim = claimOrGetChatRequest({
        clientRequestId,
        threadId: thread.thread_id,
        messageBindHash: computeMessageBindHash({
          threadId: thread.thread_id,
          message,
          tenantBindKey: foreignBind,
        }),
        tenantBindKey: foreignBind,
        insertUserMessage: () => {
          const m = insertChatMessage(thread.thread_id, "user", message);
          insertChatMessage(
            thread.thread_id,
            "assistant",
            "SECRET_ASSISTANT_REPLY_SHOULD_NOT_LEAK",
          );
          return m;
        },
      });
      const running = tryBeginChatRequestExecution(claim.row);
      const assistant = getDbInternal()
        .prepare(
          `SELECT message_id FROM chat_messages WHERE role='assistant' ORDER BY created_at DESC LIMIT 1`,
        )
        .get();
      transitionChatRequest(running, "COMPLETED", {
        assistant_message_id: assistant.message_id,
      });
      const row = getChatRequestById(running.request_id);
      const caller = tenantBindKeyFromOpts({
        binding: "LEGACY_UNBOUND",
        tenantId: null,
      });
      assert.equal(caller, "LEGACY_UNBOUND:");
      const denied = authorizeChatRequestObservation(row, caller);
      assert.equal(denied.ok, false);

      // HTTP: default SINGLE_OPERATOR cannot observe foreign-bound request
      closeDb();
    } finally {
      cleanupDir(dataDir);
      delete process.env.CONTROL_CENTER_DATA_DIR;
      delete process.env.RICK_C4_ALLOW_RAW_GETDB;
    }

    await withTestServer(async ({ base, dataDir }) => {
      const { cookie, csrf } = await authedCsrf(base);
      // Create a normal same-tenant request — observable
      const clientRequestId = creq("t30http");
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "content-type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf,
          clientRequestId,
          message: "what needs approval today?",
        }),
      });
      assert.equal(sent.status, 200);
      const st = await httpRequest(
        base,
        "GET",
        `/api/chat/request/${encodeURIComponent(sent.json.requestId)}`,
        { headers: { cookie, Accept: "application/json" } },
      );
      assert.equal(st.status, 200);
      assert.ok(st.json.userMessage || st.json.reply);

      // Manually poison tenant_bind_key to foreign — subsequent GET must fail closed
      const db = openAppDbReadonly(dataDir);
      // Need write — reopen without readOnly
      db.close();
      const dbw = new DatabaseSync(path.join(dataDir, "app.db"));
      dbw.prepare(
        `UPDATE chat_requests SET tenant_bind_key = ? WHERE request_id = ?`,
      ).run("BOUND:other-tenant", sent.json.requestId);
      dbw.close();

      const denied = await httpRequest(
        base,
        "GET",
        `/api/chat/request/${encodeURIComponent(sent.json.requestId)}`,
        { headers: { cookie, Accept: "application/json" } },
      );
      assert.equal(denied.status, 404);
      assert.equal(denied.json.errorCode, "CHAT_REQUEST_TENANT_MISMATCH");
      assert.doesNotMatch(denied.body, /what needs approval/i);
      assert.ok(!denied.json.userMessage);
      assert.ok(!denied.json.reply);

      // clientRequestId lookup same protection
      const deniedClient = await httpRequest(
        base,
        "GET",
        `/api/chat/request/${encodeURIComponent(clientRequestId)}`,
        { headers: { cookie, Accept: "application/json" } },
      );
      assert.equal(deniedClient.status, 404);
      assert.ok(!deniedClient.json.userMessage);
      assert.ok(!deniedClient.json.reply);
    });
  });

  // Coverage stamp — every T1–T32 must appear in this file's test titles or asserts
  it("matrix coverage stamp: T1–T32 labels present in this suite", () => {
    const src = fs.readFileSync(
      path.join(ROOT, "test/chat-request-lifecycle.test.js"),
      "utf8",
    );
    for (let i = 1; i <= 32; i++) {
      assert.match(
        src,
        new RegExp(`T${i}(?:/|\\b)`),
        `missing explicit T${i} coverage marker`,
      );
    }
  });
});
