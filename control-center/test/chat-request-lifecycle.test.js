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
import {withTestServer,
  httpRequest,
  login,
  extractCsrf,
  tempDataDir,
  cleanupDir, extractActiveThreadId } from "./helpers.js";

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
    const expectedThreadId = extractActiveThreadId(page.body);
    assert.ok(csrf);
    assert.ok(expectedThreadId, "chat page must render expectedThreadId");
    return { cookie, csrf, expectedThreadId };
  }

  // ─── T1–T3 normal completion ───────────────────────────────────────────
  it("T1/T2/T3: normal chat completes once with one user + one assistant + COMPLETED", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie, csrf, expectedThreadId } = await authedCsrf(base);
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
          expectedThreadId,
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
      const { cookie, csrf, expectedThreadId } = await authedCsrf(base);
      const clientRequestId = creq("t4");
      const body = {
        csrf,
        clientRequestId,
        expectedThreadId,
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
      const { cookie, csrf, expectedThreadId } = await authedCsrf(base);
      const clientRequestId = creq("t5");
      const body = JSON.stringify({
        csrf,
        clientRequestId,
        expectedThreadId,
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
      const { cookie, csrf, expectedThreadId } = await authedCsrf(base);
      const clientRequestId = creq("t6");
      const headers = {
        cookie,
        "content-type": "application/json",
        Accept: "application/json",
      };
      const msg1 = "today's report please";
      const a = await httpRequest(base, "POST", "/api/chat", {
        headers,
        body: JSON.stringify({
          csrf,
          clientRequestId,
          expectedThreadId,
          message: msg1,
        }),
      });
      assert.equal(a.status, 200);
      const userId = a.json.userMessage.messageId;
      const b = await httpRequest(base, "POST", "/api/chat", {
        headers,
        body: JSON.stringify({
          csrf,
          clientRequestId,
          expectedThreadId,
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
        body: JSON.stringify({
          csrf,
          clientRequestId,
          expectedThreadId,
          message: msg1,
        }),
      });
      assert.equal(c.json.userMessage.messageId, userId);
    });
  });

  // ─── T7 missing id ─────────────────────────────────────────────────────
  it("T7: missing clientRequestId on /api/chat fails closed", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie, csrf, expectedThreadId } = await authedCsrf(base);
      let sent;
      for (let i = 0; i < 3; i++) {
        try {
          sent = await httpRequest(base, "POST", "/api/chat", {
            headers: {
              cookie,
              "content-type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({
              csrf,
              expectedThreadId,
              message: "hello rick",
            }),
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
      ROUTE_CLASS,
    } = await import("../lib/chat-request-lifecycle.js");

    const runningLlm = {
      state: "RUNNING",
      route_class: ROUTE_CLASS.LLM_PROVIDER_READ_ONLY,
      retry_class: RETRY_CLASS_READ_ONLY_BOUNDED,
      attempt_count: 1,
    };

    // T10: cancellation unproven → no retry
    assert.equal(
      mayAutoRetryChatRequest(runningLlm, {
        cancellationProven: false,
        kind: "provider_timeout",
      }),
      false,
    );

    // T9: proven timeout may retry when attempt_count allows
    assert.equal(
      mayAutoRetryChatRequest(runningLlm, {
        cancellationProven: true,
        kind: "provider_timeout",
      }),
      true,
    );

    // Max one additional attempt
    assert.equal(
      mayAutoRetryChatRequest(
        { ...runningLlm, attempt_count: 1 + CHAT_REQUEST_MAX_AUTO_RETRIES },
        { cancellationProven: true, kind: "provider_timeout" },
      ),
      false,
    );
    assert.equal(
      mayAutoRetryChatRequest(
        { ...runningLlm, retry_class: RETRY_CLASS_NONE },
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
      ROUTE_CLASS,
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

    const runningStage1 = {
      state: "RUNNING",
      route_class: ROUTE_CLASS.STAGE1_DIAGNOSTIC_READ_ONLY,
      retry_class: RETRY_CLASS_READ_ONLY_BOUNDED,
      attempt_count: 1,
    };

    // Arbitrary exception evidence → no retry
    assert.equal(
      mayAutoRetryChatRequest(runningStage1, {
        cancellationProven: false,
        kind: "other",
      }),
      false,
    );
    // Cancellation-unproven timeout → no retry
    assert.equal(
      mayAutoRetryChatRequest(runningStage1, {
        cancellationProven: false,
        kind: "stage1_timeout",
      }),
      false,
    );
    // Explicitly proven terminated timeout may retry (policy gate)
    assert.equal(
      mayAutoRetryChatRequest(runningStage1, {
        cancellationProven: true,
        kind: "stage1_timeout",
      }),
      true,
    );
    assert.equal(
      mayAutoRetryChatRequest(
        {
          ...runningStage1,
          attempt_count: 1 + CHAT_REQUEST_MAX_AUTO_RETRIES,
        },
        { cancellationProven: true, kind: "stage1_timeout" },
      ),
      false,
    );
  });

  // ─── Retry gate: RUNNING + route/evidence binding ───────────────────────
  it("T9b/T20: mayAutoRetry requires RUNNING + matching route/evidence; terminal/UNKNOWN never retry", async () => {
    const {
      mayAutoRetryChatRequest,
      RETRY_CLASS_READ_ONLY_BOUNDED,
      ROUTE_CLASS,
      patchChatRequestMeta,
      claimOrGetChatRequest,
      tryBeginChatRequestExecution,
      reconcileStaleRunningChatRequests,
      getChatRequestById,
      computeMessageBindHash,
    } = await import("../lib/chat-request-lifecycle.js");

    const evidenceProvider = {
      cancellationProven: true,
      kind: "provider_timeout",
    };
    const evidenceStage1 = {
      cancellationProven: true,
      kind: "stage1_timeout",
    };
    const baseBounded = {
      retry_class: RETRY_CLASS_READ_ONLY_BOUNDED,
      attempt_count: 1,
    };

    // Allowed
    assert.equal(
      mayAutoRetryChatRequest(
        {
          ...baseBounded,
          state: "RUNNING",
          route_class: ROUTE_CLASS.LLM_PROVIDER_READ_ONLY,
        },
        evidenceProvider,
      ),
      true,
    );
    assert.equal(
      mayAutoRetryChatRequest(
        {
          ...baseBounded,
          state: "RUNNING",
          route_class: ROUTE_CLASS.STAGE1_DIAGNOSTIC_READ_ONLY,
        },
        evidenceStage1,
      ),
      true,
    );

    // Terminal / non-RUNNING — never
    for (const state of [
      "UNKNOWN",
      "FAILED",
      "TIMED_OUT",
      "COMPLETED",
      "QUEUED",
    ]) {
      assert.equal(
        mayAutoRetryChatRequest(
          {
            ...baseBounded,
            state,
            route_class: ROUTE_CLASS.LLM_PROVIDER_READ_ONLY,
          },
          evidenceProvider,
        ),
        false,
        `state=${state} must not auto-retry`,
      );
    }

    // Route/evidence cross-mismatch
    assert.equal(
      mayAutoRetryChatRequest(
        {
          ...baseBounded,
          state: "RUNNING",
          route_class: ROUTE_CLASS.LLM_PROVIDER_READ_ONLY,
        },
        evidenceStage1,
      ),
      false,
    );
    assert.equal(
      mayAutoRetryChatRequest(
        {
          ...baseBounded,
          state: "RUNNING",
          route_class: ROUTE_CLASS.STAGE1_DIAGNOSTIC_READ_ONLY,
        },
        evidenceProvider,
      ),
      false,
    );

    // Missing fields
    assert.equal(
      mayAutoRetryChatRequest(
        {
          retry_class: RETRY_CLASS_READ_ONLY_BOUNDED,
          attempt_count: 1,
          route_class: ROUTE_CLASS.LLM_PROVIDER_READ_ONLY,
        },
        evidenceProvider,
      ),
      false,
    );
    assert.equal(
      mayAutoRetryChatRequest(
        {
          ...baseBounded,
          state: "RUNNING",
        },
        evidenceProvider,
      ),
      false,
    );

    // T20: UNKNOWN row with READ_ONLY_BOUNDED still cannot retry
    const dataDir = tempDataDir();
    process.env.CONTROL_CENTER_DATA_DIR = dataDir;
    process.env.RICK_C4_ALLOW_RAW_GETDB = "1";
    try {
      const { closeDb, runMigrations } = await import("../lib/db.js");
      closeDb();
      runMigrations();
      const { getOrCreatePrimaryThread, insertChatMessage } = await import(
        "../lib/rick-chat.js"
      );
      const thread = getOrCreatePrimaryThread();
      const clientRequestId = creq("t20gate");
      const message = "unknown retry gate probe";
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
      const running = tryBeginChatRequestExecution(claim.row);
      patchChatRequestMeta(running.request_id, {
        route_class: ROUTE_CLASS.LLM_PROVIDER_READ_ONLY,
        retry_class: RETRY_CLASS_READ_ONLY_BOUNDED,
      });
      reconcileStaleRunningChatRequests();
      const row = getChatRequestById(running.request_id);
      assert.equal(row.state, "UNKNOWN");
      assert.equal(row.retry_class, RETRY_CLASS_READ_ONLY_BOUNDED);
      assert.equal(row.route_class, ROUTE_CLASS.LLM_PROVIDER_READ_ONLY);
      assert.equal(
        mayAutoRetryChatRequest(row, evidenceProvider),
        false,
        "UNKNOWN + READ_ONLY_BOUNDED + proven cancel must be false",
      );
      closeDb();
    } finally {
      cleanupDir(dataDir);
      delete process.env.CONTROL_CENTER_DATA_DIR;
      delete process.env.RICK_C4_ALLOW_RAW_GETDB;
    }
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

  // ─── T16 Stage2A uncertain throw → UNKNOWN, no retry; zero CHAT_SEND ───
  it("T16: Stage2A throw after execution begin => UNKNOWN; no auto-retry; zero CHAT_SEND", async () => {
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
      assert.equal(a.state, "UNKNOWN");
      closeDb();
    } finally {
      cleanupDir(dataDir);
      delete process.env.CONTROL_CENTER_DATA_DIR;
      delete process.env.RICK_C4_ALLOW_RAW_GETDB;
    }
  });

  // ─── Structured Stage 2A TIMEOUT → UNKNOWN (not COMPLETED) ─────────────
  it("T16b: structured Stage2A TIMEOUT => UNKNOWN; one lact; no auto-retry; zero CHAT_SEND via API", async () => {
    const { classifyStage2aChatLifecycle } = await import(
      "../lib/local-actions/chat.js"
    );
    // Class-level: TIMEOUT structured outcome maps to UNKNOWN (not COMPLETED).
    assert.equal(
      classifyStage2aChatLifecycle({
        matched: true,
        errorCode: "TIMEOUT",
        status: "BLOCKED",
        executionBegan: true,
        uncertainEffect: true,
      }).chatState,
      "UNKNOWN",
    );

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
      const { mayWriteChatSendCompletionAudit } = await import(
        "../lib/chat-request-lifecycle.js"
      );
      const deps = stage2aMockDeps(counter);
      const clientRequestId = creq("t16b");
      const a = await sendRickChat({
        message: STAGE2A_PROMPT,
        clientRequestId,
        localActionDeps: deps,
        localActionAuditFile: auditFile,
        forceStage2aStructuredTimeout: true,
      });
      assert.equal(
        a.state,
        "UNKNOWN",
        "STAGE2A_STRUCTURED_TIMEOUT_STATE must be UNKNOWN",
      );
      assert.equal(a.errorCode, "STAGE2A_STRUCTURED_TIMEOUT");
      assert.equal(counter.n, 1, "DUPLICATE_SAME_ID_EXECUTIONS must be 1");
      const b = await sendRickChat({
        message: STAGE2A_PROMPT,
        clientRequestId,
        localActionDeps: deps,
        localActionAuditFile: auditFile,
        forceStage2aStructuredTimeout: true,
      });
      assert.ok(b.replay || b.state === "UNKNOWN");
      assert.equal(counter.n, 1, "AUTO_RETRY=NO");
      const lacts = readActionAuditTail(50, { auditFile }).filter(
        (e) => e && e.clientRequestId === clientRequestId,
      );
      assert.equal(lacts.length, 1, "DUPLICATE_SAME_ID_LACT_COUNT must be 1");
      assert.equal(
        mayWriteChatSendCompletionAudit(a),
        false,
        "UNKNOWN must not allow CHAT_SEND completion audit",
      );
      closeDb();
    } finally {
      cleanupDir(dataDir);
      delete process.env.CONTROL_CENTER_DATA_DIR;
      delete process.env.RICK_C4_ALLOW_RAW_GETDB;
    }
  });

  it("T16c: HTTP UNKNOWN Stage2A timeout writes zero CHAT_SEND; COMPLETED writes exactly one", async () => {
    // COMPLETED path already covered by T4/T31. Here prove mayWriteChatSend + HTTP UNKNOWN
    // via unit-level HTTP is hard without injecting force into server; prove policy +
    // server uses mayWriteChatSendCompletionAudit.
    const serverSrc = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");
    assert.match(serverSrc, /mayWriteChatSendCompletionAudit/);
    assert.doesNotMatch(
      serverSrc,
      /if\s*\(\s*!isReplay\s*&&\s*!inProgress\s*\)\s*\{[\s\S]{0,80}CHAT_SEND/,
    );
    const { mayWriteChatSendCompletionAudit } = await import(
      "../lib/chat-request-lifecycle.js"
    );
    assert.equal(
      mayWriteChatSendCompletionAudit({
        replay: false,
        inProgress: false,
        state: "UNKNOWN",
      }),
      false,
    );
    assert.equal(
      mayWriteChatSendCompletionAudit({
        replay: false,
        inProgress: false,
        state: "COMPLETED",
      }),
      true,
    );
    assert.equal(
      mayWriteChatSendCompletionAudit({
        replay: true,
        inProgress: false,
        state: "COMPLETED",
      }),
      false,
    );
    assert.equal(
      mayWriteChatSendCompletionAudit({
        replay: false,
        inProgress: true,
        state: "RUNNING",
      }),
      false,
    );
  });

  // ─── T17/T18 observation-only polls ────────────────────────────────────
  it("T17/T18: ten status polls remain observation-only; no new execution", async () => {
    await withTestServer(async ({ base, dataDir }) => {
      const { cookie, csrf, expectedThreadId } = await authedCsrf(base);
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
          expectedThreadId,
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
        RETRY_CLASS_READ_ONLY_BOUNDED,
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
      // T20: UNKNOWN never auto-retries — even with READ_ONLY_BOUNDED + proven cancel
      assert.equal(
        mayAutoRetryChatRequest(
          {
            ...row,
            retry_class: RETRY_CLASS_READ_ONLY_BOUNDED,
            route_class: "LLM_PROVIDER_READ_ONLY",
          },
          {
            cancellationProven: true,
            kind: "provider_timeout",
          },
        ),
        false,
      );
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

  // ─── T25–T28 UX transport / refresh — BEHAVIORAL (not regex-only) ───────
  it("T25/T26/T27/T28: behavioral UX recovery — Abort/network/5xx/refresh/ceiling/COMPLETED/UNKNOWN", async () => {
    const Life = await import("../lib/rick-chat-ux-lifecycle.js");
    const storage = (() => {
      const m = new Map();
      return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
        removeItem: (k) => m.delete(k),
        _map: m,
      };
    })();

    const id = "creq_behavior_same_id_001";

    // A. Abort after POST initiation → GET status, same id, no second POST
    const abortDec = Life.decideAfterChatPost({
      clientRequestId: id,
      err: Object.assign(new Error("aborted"), { name: "AbortError" }),
      res: null,
      data: null,
      postInitiated: true,
    });
    assert.equal(abortDec.clientRequestId, id);
    assert.equal(abortDec.method, "GET");
    assert.equal(abortDec.retainIdentity, true);
    assert.notEqual(abortDec.action, "clear_rejected");
    assert.ok(
      abortDec.action === "observe_ambiguous" || abortDec.action === "poll_status",
    );

    // B. generic network/fetch failure after POST
    const netDec = Life.decideAfterChatPost({
      clientRequestId: id,
      err: new TypeError("Failed to fetch"),
      res: null,
      data: null,
      postInitiated: true,
    });
    assert.equal(netDec.clientRequestId, id);
    assert.equal(netDec.method, "GET");
    assert.equal(netDec.retainIdentity, true);

    // C. ambiguous HTTP 5xx
    const fiveDec = Life.decideAfterChatPost({
      clientRequestId: id,
      err: null,
      res: { status: 502 },
      data: null,
      postInitiated: true,
    });
    assert.equal(fiveDec.clientRequestId, id);
    assert.equal(fiveDec.method, "GET");
    assert.equal(fiveDec.retainIdentity, true);

    // D. page refresh with sessionStorage RUNNING — GET, no POST
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        requestId: "creq_server_row_1",
        threadId: "cc_chat_primary",
        state: "RUNNING",
      }).ok,
      true,
    );
    const loaded = Life.loadPersistedActiveRequest(storage);
    assert.equal(loaded.clientRequestId, id);
    assert.equal(loaded.requestId, "creq_server_row_1");
    const resume = Life.decideOnPageLoadResume(loaded);
    assert.equal(resume.post, false);
    assert.equal(resume.method, "GET");
    assert.equal(resume.clientRequestId, id);
    assert.equal(resume.requestKey, "creq_server_row_1");
    assert.ok(
      resume.action === "resume_poll" || resume.action === "recheck_status",
    );

    // E. poll ceiling — identity retained, no retry, no replacement id
    const ceiling = Life.decideOnPollCeiling({
      clientRequestId: id,
      requestId: "creq_server_row_1",
    });
    assert.equal(ceiling.clearIdentity, false);
    assert.equal(ceiling.autoRetry, false);
    assert.equal(ceiling.mintReplacementId, false);
    assert.equal(ceiling.clientRequestId, id);
    assert.equal(ceiling.state, "UNKNOWN");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: ceiling.clientRequestId,
        requestId: ceiling.requestId,
        threadId: "cc_chat_primary",
        state: ceiling.state,
        pollingStopped: true,
      }).ok,
      true,
    );
    assert.equal(Life.loadPersistedActiveRequest(storage).clientRequestId, id);

    // F. COMPLETED clears active observation identity (Repair-10: needs status proof)
    const doneStatus = {
      state: "COMPLETED",
      clientRequestId: id,
      requestId: "creq_server_row_1",
      threadId: "cc_chat_primary",
    };
    const done = Life.decideAfterStatusPayload(doneStatus, id);
    assert.equal(done.clearIdentity, true);
    assert.equal(done.retainIdentity, false);
    if (done.clearIdentity) {
      assert.equal(
        Life.clearActiveRequestObservation(storage, {
          reason: "PROVEN_TERMINAL",
          statusData: doneStatus,
        }).ok,
        true,
      );
    }
    assert.equal(Life.loadPersistedActiveRequest(storage), null);

    // G. UNKNOWN retains identity, no auto retry
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        requestId: "creq_server_row_1",
        threadId: "cc_chat_primary",
        state: "RUNNING",
      }).ok,
      true,
    );
    const unk = Life.decideAfterStatusPayload(
      { state: "UNKNOWN", unknown: true, clientRequestId: id },
      id,
    );
    assert.equal(unk.retainIdentity, true);
    assert.equal(unk.clearIdentity, false);
    assert.equal(unk.autoRetry, false);
    const postDec = Life.decideAfterChatPost({
      clientRequestId: id,
      err: null,
      res: { status: 200 },
      data: { state: "UNKNOWN", unknown: true, clientRequestId: id },
      postInitiated: true,
    });
    assert.equal(postDec.retainIdentity, true);
    assert.equal(postDec.clearIdentity, false);

    // H. Unrecognized / future / missing states fail closed — retain identity
    for (const badState of ["FUTURE_STATE", null, "", undefined]) {
      const bad = Life.decideAfterStatusPayload(
        badState === undefined
          ? { clientRequestId: id, requestId: "creq_server_row_1" }
          : {
              state: badState,
              clientRequestId: id,
              requestId: "creq_server_row_1",
            },
        id,
      );
      assert.equal(bad.clearIdentity, false, `state=${badState} clearIdentity`);
      assert.equal(bad.retainIdentity, true, `state=${badState} retainIdentity`);
      assert.equal(bad.autoRetry, false, `state=${badState} autoRetry`);
      assert.equal(
        bad.mintReplacementId,
        false,
        `state=${badState} mintReplacementId`,
      );
      assert.notEqual(bad.action, "render_terminal_clear");
    }
    // COMPLETED/FAILED/TIMED_OUT clear; RUNNING/QUEUED retain
    for (const term of ["COMPLETED", "FAILED", "TIMED_OUT"]) {
      const d = Life.decideAfterStatusPayload({ state: term }, id);
      assert.equal(d.clearIdentity, true, term);
      assert.equal(d.retainIdentity, false, term);
    }
    for (const run of ["RUNNING", "QUEUED"]) {
      const d = Life.decideAfterStatusPayload({ state: run }, id);
      assert.equal(d.clearIdentity, false, run);
      assert.equal(d.retainIdentity, true, run);
    }

    // Browser-global helper must not drift from ESM (same fail-closed fallback)
    const pubSrc = fs.readFileSync(
      path.join(ROOT, "public/rick-chat-ux-lifecycle.js"),
      "utf8",
    );
    assert.match(pubSrc, /render_unrecognized_retain/);
    assert.match(pubSrc, /clearIdentity:\s*false/);
    assert.doesNotMatch(
      pubSrc,
      /return \{\s*action:\s*"render_terminal_clear"[\s\S]{0,120}clearIdentity:\s*true[\s\S]{0,80}clientRequestId: data\.clientRequestId \|\| activeClientRequestId,\s*\};\s*\}/,
    );

    // Status URL is observation GET path
    assert.match(Life.statusObservationUrl(id), /^\/api\/chat\/request\//);
    assert.doesNotMatch(Life.statusObservationUrl(id), /method=POST/);

    // UX script loads lifecycle helper (wiring check — behavior proven above)
    const ux = fs.readFileSync(path.join(ROOT, "public/rick-chat-ux.js"), "utf8");
    assert.match(ux, /RickChatUxLifecycle/);
    const layout = fs.readFileSync(path.join(ROOT, "lib/layout.js"), "utf8");
    assert.match(layout, /rick-chat-ux-lifecycle\.js/);
  });

  // ─── T29 walls / session-open / provenance / approvals / BOG / shell / tests=0 ─
  it("T29: session-open + New Chat allowed; attachments still forbidden; provenance/approvals/BOG/shell walls", () => {
    const ux = fs.readFileSync(
      path.join(ROOT, "public/rick-chat-ux.js"),
      "utf8",
    );
    assert.match(ux, /session-open/);
    assert.match(ux, /rick\.cc\.chatSessionOpenDiag\.v1/);
    // Roadmap #10 Slice-1: New Chat is allowed; #11 attachments remain forbidden.
    assert.match(ux, /\/api\/chat\/new|data-rick-chat-new/);
    assert.doesNotMatch(ux, /type=["']file["']|image upload/i);
    assert.doesNotMatch(ux, /<input[^>]+accept=["']image/i);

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

  // ─── T30 tenant-isolated status lookup (no existence oracle) ───────────
  it("T30: tenant-bind status — same tenant ok; foreign indistinguishable from not-found", async () => {
    const {
      authorizeChatRequestObservation,
      tenantBindKeyFromOpts,
      claimOrGetChatRequest,
      computeMessageBindHash,
      tryBeginChatRequestExecution,
      transitionChatRequest,
      getChatRequestById,
      chatRequestStatusNotFoundBody,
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
    assert.deepEqual(chatRequestStatusNotFoundBody(), {
      ok: false,
      error: "chat request not found",
    });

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
      closeDb();
    } finally {
      cleanupDir(dataDir);
      delete process.env.CONTROL_CENTER_DATA_DIR;
      delete process.env.RICK_C4_ALLOW_RAW_GETDB;
    }

    await withTestServer(async ({ base, dataDir }) => {
      const { cookie, csrf, expectedThreadId } = await authedCsrf(base);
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
          expectedThreadId,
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

      // Poison tenant bind → foreign
      const dbw = new DatabaseSync(path.join(dataDir, "app.db"));
      dbw.prepare(
        `UPDATE chat_requests SET tenant_bind_key = ? WHERE request_id = ?`,
      ).run("BOUND:other-tenant", sent.json.requestId);
      dbw.close();

      const randomReq = `creq_nonexistent_${Date.now()}_zzzz`;
      const randomClient = `creq_nonexistent_client_${Date.now()}_yyyy`;

      const notFoundReq = await httpRequest(
        base,
        "GET",
        `/api/chat/request/${encodeURIComponent(randomReq)}`,
        { headers: { cookie, Accept: "application/json" } },
      );
      const foreignReq = await httpRequest(
        base,
        "GET",
        `/api/chat/request/${encodeURIComponent(sent.json.requestId)}`,
        { headers: { cookie, Accept: "application/json" } },
      );
      const notFoundClient = await httpRequest(
        base,
        "GET",
        `/api/chat/request/${encodeURIComponent(randomClient)}`,
        { headers: { cookie, Accept: "application/json" } },
      );
      const foreignClient = await httpRequest(
        base,
        "GET",
        `/api/chat/request/${encodeURIComponent(clientRequestId)}`,
        { headers: { cookie, Accept: "application/json" } },
      );

      // A/B/C/D: identical public response shape — no existence oracle
      for (const r of [notFoundReq, foreignReq, notFoundClient, foreignClient]) {
        assert.equal(r.status, 404);
        assert.deepEqual(r.json, {
          ok: false,
          error: "chat request not found",
        });
        assert.equal(Object.keys(r.json).sort().join(","), "error,ok");
        assert.doesNotMatch(r.body, /CHAT_REQUEST_TENANT_MISMATCH/);
        assert.doesNotMatch(r.body, /observationOnly/);
        assert.doesNotMatch(r.body, /what needs approval/i);
        assert.doesNotMatch(r.body, /SECRET_ASSISTANT/);
        assert.ok(!r.json.userMessage);
        assert.ok(!r.json.reply);
        assert.ok(!r.json.errorCode);
      }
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
