/**
 * Conversations sidebar: archive, delete to trash (30 days), restore, purge; own chats only, never the open chat.
 * Real database for the rules, real server for the routes and the page.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb, runMigrations, getDbInternal } from "../lib/db.js";
import {
  LEGACY_TENANT_BIND_KEY,
  performNewChat,
  resolveActiveUserThread,
  CHAT_THREAD_NOT_FOUND,
  CHAT_THREAD_TENANT_MISMATCH,
} from "../lib/chat-threads.js";
import { insertChatMessage } from "../lib/rick-chat.js";
import {
  applyShelfAction,
  listThreadsForView,
  shelfCounts,
  purgeExpiredTrash,
  CHAT_THREAD_ACTIVE_PROTECTED,
} from "../lib/chat-thread-shelf.js";
import { withTestServer, httpRequest, login, extractCsrf, extractActiveThreadId } from "./helpers.js";

describe("chat thread shelf (real database)", () => {
  let dir;
  const BIND = LEGACY_TENANT_BIND_KEY;

  /** An old finished chat and the open one. */
  function twoChats() {
    const first = resolveActiveUserThread(BIND).thread_id;
    insertChatMessage(first, "user", "first chat message");
    const r = performNewChat({ expectedThreadId: first, requireExpectedThreadId: true, userFacingNewChat: true, tenantOpts: {}, auditOpts: {} });
    return { finished: first, open: r.threadId };
  }

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-shelf-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("archive hides a finished chat from Chats and shows it in Archived; unarchive brings it back", () => {
    const { finished, open } = twoChats();
    assert.deepEqual(listThreadsForView(BIND, "chats").map((t) => t.threadId).sort(), [finished, open].sort());
    assert.equal(applyShelfAction("archive", finished, BIND).changed, true);
    assert.deepEqual(listThreadsForView(BIND, "chats").map((t) => t.threadId), [open]);
    assert.deepEqual(listThreadsForView(BIND, "archived").map((t) => t.threadId), [finished]);
    assert.equal(applyShelfAction("archive", finished, BIND).changed, false, "again is a no-op");
    applyShelfAction("unarchive", finished, BIND);
    assert.equal(listThreadsForView(BIND, "archived").length, 0);
  });

  it("delete goes to Trash with its messages intact; restore puts it back", () => {
    const { finished } = twoChats();
    applyShelfAction("delete", finished, BIND);
    assert.deepEqual(listThreadsForView(BIND, "trash").map((t) => t.threadId), [finished]);
    assert.equal(listThreadsForView(BIND, "chats").some((t) => t.threadId === finished), false);
    const msgs = getDbInternal().prepare("SELECT COUNT(*) c FROM chat_messages WHERE thread_id = ?").get(finished).c;
    assert.ok(msgs >= 1, "messages are still there in the trash");
    assert.deepEqual(shelfCounts(BIND).trash, 1);
    applyShelfAction("restore", finished, BIND);
    assert.equal(listThreadsForView(BIND, "trash").length, 0);
    assert.ok(listThreadsForView(BIND, "chats").some((t) => t.threadId === finished));
  });

  it("the open chat can never be archived or deleted", () => {
    const { open } = twoChats();
    for (const a of ["archive", "delete"]) {
      assert.throws(() => applyShelfAction(a, open, BIND), (e) => e.code === CHAT_THREAD_ACTIVE_PROTECTED);
    }
    assert.ok(listThreadsForView(BIND, "chats").some((t) => t.threadId === open));
  });

  it("another tenant cannot move my chat; an unknown id and a bad action are refused", () => {
    const { finished } = twoChats();
    assert.throws(() => applyShelfAction("delete", finished, "TENANT:someone-else"), (e) => e.code === CHAT_THREAD_TENANT_MISMATCH);
    assert.throws(() => applyShelfAction("delete", "cc_nope", BIND), (e) => e.code === CHAT_THREAD_NOT_FOUND);
    assert.throws(() => applyShelfAction("purge", finished, BIND), (e) => e.code === "CHAT_SHELF_ACTION_INVALID");
    assert.equal(listThreadsForView(BIND, "trash").length, 0);
  });

  it("search matches title and first words", () => {
    const { finished } = twoChats();
    assert.equal(listThreadsForView(BIND, "chats", "FIRST CHAT").some((t) => t.threadId === finished), true);
    assert.equal(listThreadsForView(BIND, "chats", "zzz-no-match").length, 0);
  });

  it("purge removes only chats trashed more than 30 days ago, with their messages", () => {
    const { finished, open } = twoChats();
    applyShelfAction("delete", finished, BIND, {}, new Date(Date.now() - 31 * 86_400_000));
    assert.deepEqual(purgeExpiredTrash(), [finished]);
    assert.equal(getDbInternal().prepare("SELECT COUNT(*) c FROM chat_messages WHERE thread_id = ?").get(finished).c, 0);
    assert.equal(getDbInternal().prepare("SELECT COUNT(*) c FROM chat_threads WHERE thread_id = ?").get(finished).c, 0);
    assert.equal(getDbInternal().prepare("SELECT COUNT(*) c FROM chat_threads WHERE thread_id = ?").get(open).c, 1, "the open chat is untouched");
  });

  it("a chat trashed 29 days ago stays", () => {
    const { finished } = twoChats();
    applyShelfAction("delete", finished, BIND, {}, new Date(Date.now() - 29 * 86_400_000));
    assert.deepEqual(purgeExpiredTrash(), []);
    assert.equal(listThreadsForView(BIND, "trash").length, 1);
  });
});

describe("chat sidebar over HTTP", () => {
  it("routes need sign-in and CSRF; finished chats move, the open one is refused; the page shows the lists", async () => {
    await withTestServer(async ({ base }) => {
      const anon = await httpRequest(base, "POST", "/api/chat/threads/x/delete", { headers: { "Content-Type": "application/json" }, body: "{}" });
      assert.equal(anon.status, 401);

      const { cookie } = await login(base);
      const headers = { cookie, "Content-Type": "application/json", Accept: "application/json" };
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      const first = extractActiveThreadId(page.body);

      const noCsrf = await httpRequest(base, "POST", `/api/chat/threads/${first}/delete`, { headers, body: "{}" });
      assert.equal(noCsrf.status, 403);

      const open1 = await httpRequest(base, "POST", `/api/chat/threads/${first}/delete`, { headers, body: JSON.stringify({ csrf }) });
      assert.equal(open1.status, 409);
      assert.equal(open1.json.error, CHAT_THREAD_ACTIVE_PROTECTED);

      // A chat with a message in it; New Chat then finishes it (an empty chat is just reused).
      const said = await httpRequest(base, "POST", "/api/chat", { headers, body: JSON.stringify({ csrf, expectedThreadId: first, clientRequestId: `creq_shelf_${Date.now().toString(36)}`, message: "what needs approval" }) });
      assert.equal(said.status, 200);
      const made = await httpRequest(base, "POST", "/api/chat/new", { headers, body: JSON.stringify({ csrf, expectedThreadId: first }) });
      assert.equal(made.status, 200);
      const del = await httpRequest(base, "POST", `/api/chat/threads/${first}/delete`, { headers, body: JSON.stringify({ csrf }) });
      assert.equal(del.status, 200);
      assert.equal(del.json.counts.trash, 1);

      const trash = await httpRequest(base, "GET", "/chat?view=trash", { headers: { cookie } });
      assert.match(trash.body, new RegExp(`data-thread-id="${first}"`));
      assert.match(trash.body, /data-thread-action="restore"/);
      const chats = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      assert.doesNotMatch(chats.body, new RegExp(`data-thread-id="${first}"`));
      assert.match(chats.body, /Trash <span class="chat-view-count">1<\/span>/);

      const back = await httpRequest(base, "POST", `/api/chat/threads/${first}/restore`, { headers, body: JSON.stringify({ csrf }) });
      assert.equal(back.status, 200);
      const arch = await httpRequest(base, "POST", `/api/chat/threads/${first}/archive`, { headers, body: JSON.stringify({ csrf }) });
      assert.equal(arch.json.counts.archived, 1);
      const unknown = await httpRequest(base, "POST", `/api/chat/threads/cc_missing/delete`, { headers, body: JSON.stringify({ csrf }) });
      assert.equal(unknown.status, 404);
    });
  });
});

describe("sidebar button script (client)", () => {
  const SRC = fs.readFileSync(new URL("../public/rick-chat-sidebar.js", import.meta.url), "utf8");

  /** Run the script against a tiny fake page; returns what it did for one click. */
  async function click({ action, confirmAnswer = true, status = 200, body = { ok: true } }) {
    const listeners = {};
    const calls = { fetch: null, alerts: [], reloaded: 0, confirms: 0, stopped: 0 };
    const btn = {
      disabled: false,
      getAttribute: (k) => (k === "data-thread-action" ? action : null),
      closest(sel) {
        return sel === "[data-thread-action]" ? btn : { getAttribute: () => "cc_thr_1" };
      },
    };
    const ctx = {
      document: {
        getElementById: () => ({ value: "csrf-token" }),
        addEventListener: (type, fn) => (listeners[type] = fn),
      },
      window: {
        confirm: () => ((calls.confirms += 1), confirmAnswer),
        alert: (m) => calls.alerts.push(m),
        location: { reload: () => (calls.reloaded += 1) },
      },
      fetch: async (url, init) => {
        calls.fetch = { url, init };
        return { ok: status < 300, status, json: async () => body };
      },
      encodeURIComponent,
      JSON,
    };
    (await import("node:vm")).runInNewContext(SRC, ctx);
    listeners.click({ target: btn, stopPropagation: () => (calls.stopped += 1), preventDefault() {} });
    await new Promise((r) => setTimeout(r, 20));
    return calls;
  }

  it("delete asks first and does nothing when the answer is no", async () => {
    const c = await click({ action: "delete", confirmAnswer: false });
    assert.equal(c.confirms, 1);
    assert.equal(c.fetch, null);
  });

  it("archive posts to the thread's own route with the page's csrf and reloads on success; the row is not opened", async () => {
    const c = await click({ action: "archive" });
    assert.equal(c.fetch.url, "/api/chat/threads/cc_thr_1/archive");
    assert.equal(JSON.parse(c.fetch.init.body).csrf, "csrf-token");
    assert.equal(c.reloaded, 1);
    assert.equal(c.stopped, 1);
  });

  it("a refusal for the open chat is explained and nothing reloads", async () => {
    const c = await click({ action: "archive", status: 409, body: { ok: false, error: CHAT_THREAD_ACTIVE_PROTECTED } });
    assert.equal(c.reloaded, 0);
    assert.match(c.alerts[0], /New Chat first/);
  });
});
