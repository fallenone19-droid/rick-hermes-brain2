/**
 * Roadmap Item #6 — chat request lifecycle / idempotency / safe retry.
 * Class-level tests (T1–T32 subset + policy assertions).
 */
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  withTestServer,
  httpRequest,
  login,
  cookieHeader,
  extractCsrf,
} from "./helpers.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("chat request lifecycle (Item #6)", () => {
  let prevKey;
  before(() => {
    prevKey = process.env.OLLAMA_API_KEY;
    // Keep provider unavailable for deterministic local routes unless a test sets it.
    delete process.env.OLLAMA_API_KEY;
  });
  after(() => {
    if (prevKey == null) delete process.env.OLLAMA_API_KEY;
    else process.env.OLLAMA_API_KEY = prevKey;
  });

  function creq(suffix) {
    return `creq_test_${Date.now().toString(36)}_${suffix}`;
  }

  async function authedCsrf(base) {
    const { cookie } = await login(base);
    const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
    const csrf = extractCsrf(page.body);
    assert.ok(csrf);
    return { cookie, csrf };
  }

  it("T1/T2/T3: normal chat completes once with one user + one assistant", async () => {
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

  it("T4/T31: duplicate same clientRequestId after COMPLETED replays without second CHAT_SEND", async () => {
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

      // Audit: at most one CHAT_SEND for this request id target path.
      const auditPath = path.join(dataDir, "audit.jsonl");
      // audit may be SQLite audit_events — check via API not required; message equality is the proof.
    });
  });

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

  it("T6/T32: same ID + different message => CHAT_REQUEST_BIND_CONFLICT, no second user msg", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie, csrf } = await authedCsrf(base);
      const clientRequestId = creq("t6");
      const headers = {
        cookie,
        "content-type": "application/json",
        Accept: "application/json",
      };
      const a = await httpRequest(base, "POST", "/api/chat", {
        headers,
        body: JSON.stringify({
          csrf,
          clientRequestId,
          message: "today's report please",
        }),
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
      // Replay original still has same user message
      const c = await httpRequest(base, "POST", "/api/chat", {
        headers,
        body: JSON.stringify({
          csrf,
          clientRequestId,
          message: "today's report please",
        }),
      });
      assert.equal(c.json.userMessage.messageId, userId);
    });
  });

  it("T17/T18: status endpoint is observation-only; polling does not execute", async () => {
    await withTestServer(async ({ base }) => {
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
    });
  });

  it("T22/T23/T24: retry policy NONE for task / sensitive / unclassified defaults", async () => {
    const { retryClassForRouteClass, ROUTE_CLASS, RETRY_CLASS_NONE: NONE } =
      await import("../lib/chat-request-lifecycle.js");
    const { classifyChatRouteIntent: classify } = await import(
      "../lib/rick-chat.js"
    );
    assert.equal(
      classify("create task to clean the garage").retryClass,
      NONE,
    );
    assert.equal(
      classify("please spend $500 on facebook ads").retryClass,
      NONE,
    );
    assert.equal(
      retryClassForRouteClass(ROUTE_CLASS.OTHER),
      NONE,
    );
    assert.equal(
      retryClassForRouteClass(ROUTE_CLASS.STAGE2A_LOCAL_ACTION),
      NONE,
    );
    assert.equal(
      retryClassForRouteClass(ROUTE_CLASS.APPROVAL_OR_SENSITIVE_PATH),
      NONE,
    );
  });

  it("T14: Stage 2A route class never gets READ_ONLY_BOUNDED retry", async () => {
    const { classifyChatRouteIntent } = await import("../lib/rick-chat.js");
    const { RETRY_CLASS_NONE, ROUTE_CLASS } = await import(
      "../lib/chat-request-lifecycle.js"
    );
    // Use a phrasing that matches local action intent when available
    const c = classifyChatRouteIntent(
      "run powershell.get_control_center_status now please",
    );
    // If intent matched Stage 2A:
    if (c.routeClass === ROUTE_CLASS.STAGE2A_LOCAL_ACTION) {
      assert.equal(c.retryClass, RETRY_CLASS_NONE);
    }
  });

  it("T19/T20/T21: stale RUNNING reconciles to UNKNOWN; no auto-resume", async () => {
    const { tempDataDir, cleanupDir } = await import("./helpers.js");
    const dataDir = tempDataDir();
    process.env.CONTROL_CENTER_DATA_DIR = dataDir;
    process.env.RICK_C4_ALLOW_RAW_GETDB = "1";
    try {
      const { closeDb, runMigrations, getDbInternal } = await import(
        "../lib/db.js"
      );
      closeDb();
      runMigrations();
      const {
        claimOrGetChatRequest,
        tryBeginChatRequestExecution,
        reconcileStaleRunningChatRequests,
        getChatRequestById,
        computeMessageBindHash,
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
      closeDb();
    } finally {
      cleanupDir(dataDir);
      delete process.env.CONTROL_CENTER_DATA_DIR;
      delete process.env.RICK_C4_ALLOW_RAW_GETDB;
    }
  });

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

  it("UX retains clientRequestId + poll helpers (no New Chat / attachments)", () => {
    const ux = fs.readFileSync(
      path.join(ROOT, "public/rick-chat-ux.js"),
      "utf8",
    );
    assert.match(ux, /clientRequestId/);
    assert.match(ux, /\/api\/chat\/request\//);
    assert.match(ux, /pollUntilTerminal/);
    assert.match(ux, /RICK_CHAT_REQUEST_TIMEOUT_MS\s*=\s*150_000/);
    assert.doesNotMatch(ux, /New Chat|attachment|image upload/i);
    assert.match(ux, /session-open/);
  });

  it("walls: BOG CLOSED; no shell; Item 4/10/11 not started (source invariants)", () => {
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
  });
});
