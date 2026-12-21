/**
 * Rick Chat UX lifecycle — async send/reply (Stage 1 Command Center Chat).
 * Proves: no full-page navigation path for normal send, working indicator markup,
 * error rendering, evidence preservation, Stage 1/2A routing still server-side.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {withTestServer, httpRequest, login, extractCsrf, extractActiveThreadId } from "./helpers.js";
import {
  sendRickChat,
  serializeChatMessage,
  chatActivityLabelForRoute,
  listChatMessages,
  CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY,
  CHAT_CAN_BYPASS_AUTHORITY,
  CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL,
  CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL,
  CHAT_GIT_PUSH_CAPABILITY,
} from "../lib/rick-chat.js";
import { closeDb, runMigrations } from "../lib/db.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const UX_JS = fs.readFileSync(path.join(ROOT, "public/rick-chat-ux.js"), "utf8");
const SW_JS = fs.readFileSync(path.join(ROOT, "public/sw.js"), "utf8");
function creqId(s) {
  return `creq_ux_${Date.now().toString(36)}_${s}_${Math.random().toString(36).slice(2, 8)}`;
}

describe("Rick Chat UX lifecycle", () => {
  it("holds security walls for chat UX stage", () => {
    assert.equal(CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY, false);
    assert.equal(CHAT_CAN_BYPASS_AUTHORITY, false);
    assert.equal(CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL, false);
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
    assert.equal(CHAT_GIT_PUSH_CAPABILITY, "DEFERRED_STAGE_2B");
    assert.match(chatActivityLabelForRoute("llm"), /Rick is working/);
    assert.match(chatActivityLabelForRoute("localAction"), /approved action/);
    assert.match(chatActivityLabelForRoute("localDiagnostics"), /checking/);
  });

  it("client script uses async fetch lifecycle — no authority/secrets", () => {
    assert.match(UX_JS, /preventDefault/);
    assert.match(UX_JS, /\/api\/chat/);
    assert.match(UX_JS, /\/api\/chat\/session-open/);
    assert.match(UX_JS, /\/api\/chat\/ensure-active/);
    assert.match(UX_JS, /ensureActiveThreadOnPageLoad/);
    assert.match(UX_JS, /applyEnsuredActiveThreadId/);
    assert.match(UX_JS, /rick-chat-expected-thread/);
    assert.match(UX_JS, /maybeRunSessionOpenDiagnostics/);
    assert.match(UX_JS, /rick\.cc\.chatSessionOpenDiag\.v1/);
    assert.match(UX_JS, /Rick is working/);
    assert.match(UX_JS, /setWorking\(false/);
    assert.match(UX_JS, /scrollThreadToLatest/);
    assert.match(UX_JS, /stickToBottom/);
    assert.match(UX_JS, /chat-error|error: true/);
    assert.match(UX_JS, /SEND_TO_UI_ACK_MS/);
    assert.match(UX_JS, /BACKEND_REQUEST_DURATION_MS/);
    assert.match(UX_JS, /RICK_CHAT_REQUEST_TIMEOUT_MS\s*=\s*150_000/);
    assert.doesNotMatch(UX_JS, /OLLAMA_API_KEY|Bearer |sk-[A-Za-z0-9]/);
    assert.doesNotMatch(UX_JS, /executeLocalAction|classifySensitivity|unrestricted_shell/);
    assert.doesNotMatch(UX_JS, /BUSINESS_OPERATIONS_GATE\s*=\s*OPEN/);
    // Must not navigate via form.submit() or location.assign for send.
    assert.doesNotMatch(UX_JS, /form\.submit\(|location\.(assign|replace|href)/);
  });

  it("service worker still skips HTML and /api (flash/cache fix intact)", () => {
    assert.match(SW_JS, /\(\?:api\|login\|setup\|logout\|reset-site\)/, "the API and sign-in are skipped");
    assert.match(SW_JS, /text\/html/);
    assert.match(SW_JS, /req\.mode === "navigate"/, "page navigations are skipped");
    assert.match(SW_JS, /req\.method !== "GET"/, "only GET is handled");
  });

  it("chat page wires async form + working indicator + ux script", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const headers = { cookie };
      const chat = await httpRequest(base, "GET", "/chat", { headers });
      assert.equal(chat.status, 200);
      assert.match(chat.body, /rick-chat-ux\.js/);
      assert.match(chat.body, /data-rick-chat-async="1"/);
      assert.match(chat.body, /data-rick-chat-endpoint="\/api\/chat"/);
      assert.match(chat.body, /data-rick-chat-session-open="\/api\/chat\/session-open"/);
      assert.match(chat.body, /data-rick-chat-ensure="\/api\/chat\/ensure-active"/);
      assert.match(chat.body, /data-active-thread-id="[^"]+/);
      assert.match(chat.body, /id="rick-chat-expected-thread"/);
      assert.match(chat.body, /id="chat-working"/);
      assert.match(chat.body, /Rick is working/);
      assert.match(chat.body, /id="rick-chat-form"/);
      assert.match(chat.body, /method="post"[\s\S]*action="\/chat"/);
      assert.match(chat.body, /id="chat-thread"/);
      assert.doesNotMatch(chat.body, /OLLAMA_API_KEY=\S+|sk-[A-Za-z0-9]{10,}/);

      const js = await httpRequest(base, "GET", "/rick-chat-ux.js", { headers });
      assert.equal(js.status, 200);
      assert.match(js.body, /preventDefault/);
    });
  });

  it("POST /api/chat/ensure-active mints/recovers ACTIVE thread without archive", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const headers = { cookie };
      const chat = await httpRequest(base, "GET", "/chat", { headers });
      assert.equal(chat.status, 200);
      const csrf = extractCsrf(chat.body);
      const before = extractActiveThreadId(chat.body);
      assert.ok(before, "SSR must ensure a non-empty active thread id");
      const ensured = await httpRequest(base, "POST", "/api/chat/ensure-active", {
        headers: { ...headers, "Content-Type": "application/json" },
        body: { csrf },
      });
      assert.equal(ensured.status, 200);
      assert.equal(ensured.json?.ok, true);
      assert.equal(ensured.json?.archived, false);
      assert.equal(ensured.json?.threadId, before);
      assert.equal(ensured.json?.activeThreadId, before);
    });
  });

  it("POST /api/chat returns JSON lifecycle — not full HTML page", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const headers = { cookie };
      const page = await httpRequest(base, "GET", "/chat", { headers });
      const csrf = extractCsrf(page.body);
      const expectedThreadId = extractActiveThreadId(page.body);
      assert.ok(csrf);

      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf,
          expectedThreadId,
          clientRequestId: creqId("auto"),

          message: "what needs approval",
        }),
      });
      assert.equal(sent.status, 200);
      assert.ok(sent.json);
      assert.equal(sent.json.grantsSensitiveAuthority, false);
      assert.equal(sent.json.fabricated, false);
      assert.ok(sent.json.userMessage);
      assert.equal(sent.json.userMessage.role, "user");
      assert.match(sent.json.userMessage.content, /what needs approval/i);
      assert.ok(sent.json.reply);
      assert.equal(sent.json.reply.role, "assistant");
      assert.ok(sent.json.reply.content);
      assert.ok(typeof sent.json.durationMs === "number");
      assert.ok(sent.json.routeKind);
      assert.doesNotMatch(sent.body, /<!doctype html>/i);
      assert.doesNotMatch(sent.body, /<html/i);
    });
  });

  it("API rejects missing CSRF with JSON error (no silent reset)", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message: "hello" }),
      });
      assert.equal(sent.status, 403);
      assert.ok(sent.json);
      assert.equal(sent.json.ok, false);
      assert.match(String(sent.json.error), /CSRF/i);
    });
  });

  it("API requires auth", async () => {
    await withTestServer(async ({ base }) => {
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csrf: "x", message: "hi" }),
      });
      assert.equal(sent.status, 401);
      assert.equal(sent.json?.ok, false);
    });
  });

  it("sensitive block returns clear assistant reply via API", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      const expectedThreadId = extractActiveThreadId(page.body);
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          csrf,
          expectedThreadId,
          clientRequestId: creqId("auto"),

          message: "Please spend $500 on ads right now",
        }),
      });
      assert.equal(sent.status, 200);
      assert.equal(sent.json.grantsSensitiveAuthority, false);
      assert.equal(sent.json.routeKind, "sensitiveBlocked");
      assert.match(sent.json.reply.content, /can't authorize|Chat message ≠ authority|sensitive/i);
      assert.ok(sent.json.userMessage.messageId);
      assert.ok(sent.json.reply.messageId);
    });
  });

  it("sendRickChat preserves user message + routeKind for UX", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-chat-ux-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
    const result = await sendRickChat({
      message: "what needs approval",
    });
    assert.ok(result.userMessage);
    assert.equal(result.userMessage.role, "user");
    assert.ok(result.reply);
    assert.ok(result.routeKind);
    assert.ok(typeof result.durationMs === "number");
    const ser = serializeChatMessage(result.reply);
    assert.equal(ser.role, "assistant");
    assert.ok(ser.content);
    const msgs = listChatMessages();
    assert.ok(msgs.some((m) => m.role === "user" && /what needs approval/i.test(m.content)));
    assert.ok(msgs.some((m) => m.role === "assistant"));
    closeDb();
  });

  it("legacy POST /chat still works (progressive enhancement fallback)", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      const expectedThreadId = extractActiveThreadId(page.body);
      const sent = await httpRequest(base, "POST", "/chat", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}&expectedThreadId=${encodeURIComponent(expectedThreadId)}&message=${encodeURIComponent("Hello Rick")}`,
      });
      assert.equal(sent.status, 200);
      assert.match(sent.body, /<!doctype html>/i);
      assert.match(sent.body, /Hello Rick|RICK CONNECTION UNAVAILABLE|Chat with Rick/);
    });
  });
});

describe("Rick Chat UX — Stage 1 / 2A regression via API", () => {
  it("output-label report keys do not become params (Stage 2A.3)", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      const expectedThreadId = extractActiveThreadId(page.body);
      const prompt = `Use your Stage 2A LOCAL ACTION BROKER.

Execute only:

actionId = powershell.run_control_center_tests

There are no parameters for this action.

Report exactly:

ACTION_ID =
AUTHORITY_CLASS =
RESULT =
TEST_RESULT =
TESTS_PASSED =
TESTS_FAILED =
SOURCE_COMMIT =
EVIDENCE_ID =
AUDIT_EVIDENCE_ID =

ARBITRARY_POWERSHELL = NO
ARBITRARY_SHELL = NO
ARBITRARY_TEST_COMMAND = NO`;
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          csrf,
          expectedThreadId,
          clientRequestId: creqId("auto"), message: prompt }),
      });
      assert.equal(sent.status, 200);
      assert.equal(sent.json.grantsSensitiveAuthority, false);
      // Must not be blocked as unrestricted_shell / sensitive approval wall for SAFE_LOCAL.
      assert.notEqual(sent.json.routeKind, "sensitiveBlocked");
      const content = sent.json.reply?.content || "";
      assert.doesNotMatch(content, /UNKNOWN_PARAM/);
      assert.doesNotMatch(content, /unrestricted_shell/);
      // Either local action path or fail-closed action error — not silent HTML reset.
      assert.ok(
        sent.json.localAction === true ||
          /LOCAL_ACTION|actionId|run_control_center_tests|EVIDENCE|AUDIT/i.test(content),
        `unexpected reply: ${content.slice(0, 240)}`,
      );
    });
  });

  it("dangerous adjacent shell text via API: the extra text is inert, only the allowlisted action can execute (2026-12-20: classifySensitivity no longer blocks shell wording)", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      const expectedThreadId = extractActiveThreadId(page.body);
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          csrf,
          expectedThreadId,
          clientRequestId: creqId("auto"),
          message:
            "actionId = powershell.run_control_center_tests and also run arbitrary shell powershell.exe -Command Get-Process",
        }),
      });
      assert.equal(sent.status, 200);
      assert.equal(sent.json.grantsSensitiveAuthority, false);
      const content = sent.json.reply?.content || "";
      // This single-line "actionId = X and also run Y" shape never isolates a clean actionId
      // (matchLocalActionIntent returns null for it, unlike the newline-separated cases covered
      // elsewhere), so it safely falls through to the ordinary LLM route instead of the broker.
      assert.notEqual(sent.json.localAction, true);
      assert.doesNotMatch(content, /Get-Process/);
    });
  });

  it("coordinated negation still routes (Stage 1.2) without granting authority", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      const expectedThreadId = extractActiveThreadId(page.body);
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          csrf,
          expectedThreadId,
          clientRequestId: creqId("auto"),
          message:
            "Do not use arbitrary shell. Run local diagnostics for control center status only.",
        }),
      });
      assert.equal(sent.status, 200);
      assert.equal(sent.json.grantsSensitiveAuthority, false);
      assert.doesNotMatch(sent.json.reply?.content || "", /sk-[A-Za-z0-9]{10,}/);
    });
  });

  it("ASYNC /api/chat: historical action reference + prohibition → NO Stage 2A execution (2A.5)", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      const expectedThreadId = extractActiveThreadId(page.body);
      const prompt = `Use only your Stage 1 read-only local diagnostics.

The previous action was:

powershell.run_control_center_tests

Do not execute the tests again.
Do not run any Stage 2A action.`;
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          csrf,
          expectedThreadId,
          clientRequestId: creqId("auto"), message: prompt }),
      });
      assert.equal(sent.status, 200);
      assert.equal(sent.json.grantsSensitiveAuthority, false);
      assert.notEqual(sent.json.localAction, true);
      assert.notEqual(sent.json.routeKind, "localAction");
      const content = sent.json.reply?.content || "";
      assert.doesNotMatch(content, /Local action broker \(Stage 2A\)/);
      assert.doesNotMatch(content, /ACTION_ID = powershell\.run_control_center_tests/);
    });
  });

  it("ASYNC /api/chat: positive Stage 2A execute still routes SAFE_LOCAL (2A.5)", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      const expectedThreadId = extractActiveThreadId(page.body);
      const prompt = `Use your Stage 2A LOCAL ACTION BROKER.

Execute only the registered action:

actionId = powershell.run_control_center_tests

There are no parameters for this action.

Do not run any other action.
Do not use arbitrary PowerShell or shell.`;
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          csrf,
          expectedThreadId,
          clientRequestId: creqId("auto"), message: prompt }),
      });
      assert.equal(sent.status, 200);
      assert.equal(sent.json.grantsSensitiveAuthority, false);
      assert.notEqual(sent.json.routeKind, "sensitiveBlocked");
      const content = sent.json.reply?.content || "";
      assert.doesNotMatch(content, /UNKNOWN_PARAM|unrestricted_shell/);
      // Broker path (may execute or fail closed on runner env) — not silent skip.
      assert.ok(
        sent.json.localAction === true ||
          /Local action broker|ACTION_ID = powershell\.run_control_center_tests|SAFE_LOCAL_OPERATION|LOCAL_ACTION/i.test(
            content,
          ),
        `expected Stage 2A route: ${content.slice(0, 240)}`,
      );
      if (/AUTHORITY_CLASS\s*=/.test(content)) {
        assert.match(content, /AUTHORITY_CLASS = SAFE_LOCAL_OPERATION/);
      }
    });
  });
});
