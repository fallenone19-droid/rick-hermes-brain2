/**
 * Roadmap #10 Slice-2 (first increment) — open archived USER threads read-only.
 * No memory / FTS / attachments / Search UI / active-pointer mutation.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "node:url";
import { closeDb, runMigrations } from "../lib/db.js";
import {
  LEGACY_PRIMARY_THREAD_ID,
  OPS_THREAD_ID,
  LEGACY_TENANT_BIND_KEY,
  THREAD_STATUS_ARCHIVED,
  CHAT_THREAD_NOT_FOUND,
  CHAT_THREAD_NOT_USER,
  CHAT_THREAD_TENANT_MISMATCH,
  CHAT_THREAD_WALLS,
  performNewChat,
  resolveActiveUserThread,
  listUserThreads,
  getActiveUserPointer,
  getChatThreadById,
  openUserThreadReadOnly,
  createUserThread,
} from "../lib/chat-threads.js";
import { insertChatMessage } from "../lib/rick-chat.js";
import { chatWithRickPageHtml } from "../lib/stage-a-pages.js";
import {
  withTestServer,
  httpRequest,
  login,
  extractCsrf,
  extractActiveThreadId,
} from "./helpers.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const UX_JS = fs.readFileSync(path.join(ROOT, "public/rick-chat-ux.js"), "utf8");
const STAGE_PAGES = fs.readFileSync(
  path.join(ROOT, "lib/stage-a-pages.js"),
  "utf8",
);
const SERVER_JS = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");

let DATA_DIR;

function setup() {
  DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r10-s2-"));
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

describe("Roadmap #10 Slice-2 archive open (lib)", () => {
  beforeEach(setup);
  afterEach(teardown);

  it("S2-01: openUserThreadReadOnly returns archived transcript without pointer move", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "seed before archive");
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "assistant", "seed reply");
    const beforePtr = getActiveUserPointer(LEGACY_TENANT_BIND_KEY)?.thread_id;
    const neu = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.equal(neu.noop, false);
    assert.equal(
      getChatThreadById(LEGACY_PRIMARY_THREAD_ID).status,
      THREAD_STATUS_ARCHIVED,
    );
    const activeId = resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id;
    assert.notEqual(activeId, LEGACY_PRIMARY_THREAD_ID);

    const opened = openUserThreadReadOnly(LEGACY_PRIMARY_THREAD_ID, {});
    assert.equal(opened.readOnly, true);
    assert.equal(opened.writable, false);
    assert.equal(opened.archivedBanner, true);
    assert.equal(opened.activePointerUnchanged, true);
    assert.equal(opened.thread.threadId, LEGACY_PRIMARY_THREAD_ID);
    assert.equal(opened.thread.status, THREAD_STATUS_ARCHIVED);
    assert.ok(opened.messages.length >= 2);
    assert.equal(
      opened.messages.some((m) => m.content === "seed before archive"),
      true,
    );
    assert.equal(CHAT_THREAD_WALLS.ARCHIVED_REACTIVATE, "OWNER_CONTINUE_ONLY");
    assert.equal(CHAT_THREAD_WALLS.MEMORY_EXTRACTION, "NO");

    const afterPtr = getActiveUserPointer(LEGACY_TENANT_BIND_KEY)?.thread_id;
    assert.equal(afterPtr, activeId);
    assert.notEqual(afterPtr, LEGACY_PRIMARY_THREAD_ID);
    assert.equal(beforePtr, LEGACY_PRIMARY_THREAD_ID);
  });

  it("S2-02: open active USER thread is read-only view; pointer unchanged", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "active msg");
    const ptrBefore = getActiveUserPointer(LEGACY_TENANT_BIND_KEY)?.thread_id;
    const opened = openUserThreadReadOnly(LEGACY_PRIMARY_THREAD_ID, {});
    assert.equal(opened.readOnly, true);
    assert.equal(opened.writable, false);
    assert.equal(opened.archivedBanner, false);
    assert.equal(opened.activePointerUnchanged, true);
    assert.equal(
      getActiveUserPointer(LEGACY_TENANT_BIND_KEY)?.thread_id,
      ptrBefore,
    );
  });

  it("S2-03: OPS thread rejected; missing id 404-class; tenant mismatch", () => {
    assert.throws(
      () => openUserThreadReadOnly(OPS_THREAD_ID, {}),
      (e) => e && e.code === CHAT_THREAD_NOT_USER,
    );
    assert.throws(
      () => openUserThreadReadOnly("cc_thr_does_not_exist", {}),
      (e) => e && e.code === CHAT_THREAD_NOT_FOUND,
    );
    const other = createUserThread("BOUND:other-tenant", { title: "other" });
    assert.throws(
      () => openUserThreadReadOnly(other.thread_id, {}),
      (e) => e && e.code === CHAT_THREAD_TENANT_MISMATCH,
    );
  });

  it("S2-04: Sessions rail marks openable items; no search/FTS/memory UI", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "listed");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    const sessions = listUserThreads(LEGACY_TENANT_BIND_KEY);
    const html = chatWithRickPageHtml({
      csrf: "test",
      activeThreadId: resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id,
      sessions,
      tenantIsolationMode: "LEGACY_SHARED_UNSCOPED",
    });
    assert.match(html, /data-rick-chat-open-thread="1"/);
    assert.match(html, /data-rick-chat-threads="\/api\/chat\/threads"/);
    assert.match(html, /data-rick-chat-view-banner="1"/);
    // Michael 2026-10-18: no per-chat "ARCHIVED · read-only" badge (developer wording); a finished chat is still marked not writable.
    assert.match(html, /data-writable="0"/);
    assert.doesNotMatch(html, /ARCHIVED · read-only/);
    assert.doesNotMatch(html, /FTS|full-text|memory retrieval|attachment upload/i);
    assert.doesNotMatch(STAGE_PAGES, /<input(?![^>]*id=["']chat-file-input["'])[^>]*type=["']file["']/i);
  });
});

describe("Roadmap #10 Slice-2 archive open (HTTP + UX wiring)", () => {
  it("S2-05: GET /api/chat/threads/:id opens archived; pointer unchanged", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const headers = { cookie };
      const page = await httpRequest(base, "GET", "/chat", { headers });
      assert.equal(page.status, 200);
      const csrf = extractCsrf(page.body);
      const expectedThreadId = extractActiveThreadId(page.body);
      assert.ok(expectedThreadId);

      const creq = `creq_${Date.now().toString(36)}_r10s2`;
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf,
          message: "slice2 archive seed",
          clientRequestId: creq,
          expectedThreadId,
        }),
      });
      assert.equal(sent.status, 200);
      // OLLAMA may be unavailable in CI — user message must still land so New Chat archives.
      assert.ok(sent.json?.chatRequest?.userMessageId || sent.json?.ok === true);

      const pageSeeded = await httpRequest(base, "GET", "/chat", { headers });
      const csrf2 = extractCsrf(pageSeeded.body);
      const expectedThreadId2 = extractActiveThreadId(pageSeeded.body);
      assert.equal(expectedThreadId2, expectedThreadId);

      const neu = await httpRequest(base, "POST", "/api/chat/new", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ csrf: csrf2, expectedThreadId: expectedThreadId2 }),
      });
      assert.equal(neu.status, 200);
      assert.equal(neu.json?.ok, true);
      assert.equal(neu.json?.noop, false);
      const archivedId = expectedThreadId;
      const newActive = neu.json?.createdThreadId || neu.json?.activeThreadId;
      assert.ok(newActive);
      assert.notEqual(newActive, archivedId);

      const opened = await httpRequest(
        base,
        "GET",
        `/api/chat/threads/${encodeURIComponent(archivedId)}`,
        { headers: { cookie, Accept: "application/json" } },
      );
      assert.equal(opened.status, 200);
      assert.equal(opened.json?.ok, true);
      assert.equal(opened.json?.readOnly, true);
      assert.equal(opened.json?.writable, false);
      assert.equal(opened.json?.archivedBanner, true);
      assert.equal(opened.json?.activePointerUnchanged, true);
      assert.equal(opened.json?.thread?.threadId, archivedId);
      assert.equal(opened.json?.thread?.status, "ARCHIVED");
      assert.equal(opened.json?.grantsSensitiveAuthority, false);
      assert.ok(
        (opened.json?.messages || []).some(
          (m) => m.content === "slice2 archive seed",
        ),
      );

      // Active write target unchanged after open.
      const page2 = await httpRequest(base, "GET", "/chat", { headers });
      assert.equal(extractActiveThreadId(page2.body), newActive);
    });
  });

  it("S2-06: GET rejects OPS / missing; UX wires open without pointer mutation APIs", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const headers = { cookie, Accept: "application/json" };
      const ops = await httpRequest(
        base,
        "GET",
        `/api/chat/threads/${encodeURIComponent(OPS_THREAD_ID)}`,
        { headers },
      );
      assert.equal(ops.status, 404);
      assert.equal(ops.json?.error, CHAT_THREAD_NOT_USER);
      assert.equal(ops.json?.readOnly, true);
      assert.equal(ops.json?.writable, false);

      const missing = await httpRequest(
        base,
        "GET",
        "/api/chat/threads/cc_thr_missing_slice2",
        { headers },
      );
      assert.equal(missing.status, 404);
      assert.equal(missing.json?.error, CHAT_THREAD_NOT_FOUND);
    });

    assert.match(SERVER_JS, /openUserThreadReadOnly/);
    assert.match(SERVER_JS, /\/api\/chat\/threads\//);
    assert.match(UX_JS, /data-rick-chat-open-thread|openThreadReadOnly/);
    assert.match(UX_JS, /\/api\/chat\/threads/);
    assert.match(UX_JS, /activePointerUnchanged/);
    assert.match(UX_JS, /data-viewing-thread-id/);
    // Must not call setActive / session-open / new as part of open path.
    assert.match(UX_JS, /Never mutates active pointer \/ expectedThreadId/);
    assert.match(UX_JS, /Do NOT mutate data-active-thread-id/);
    assert.match(UX_JS, /Search\/FTS\/memory stay out of scope/);
    assert.doesNotMatch(UX_JS, /fullTextSearch|memoryRetrieve|CREATE VIRTUAL TABLE/i);
    assert.doesNotMatch(UX_JS, /<input(?![^>]*id=["']chat-file-input["'])[^>]*type=["']file["']/i);
  });

  it("S2-07: walls unchanged — no reactivate / memory / BOG / Decision D", () => {
    assert.equal(CHAT_THREAD_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(CHAT_THREAD_WALLS.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
    assert.equal(CHAT_THREAD_WALLS.AUTHORITY_EXPANSION, "NO");
    assert.equal(CHAT_THREAD_WALLS.ARCHIVED_REACTIVATE, "OWNER_CONTINUE_ONLY");
    assert.equal(CHAT_THREAD_WALLS.MEMORY_EXTRACTION, "NO");
    assert.equal(CHAT_THREAD_WALLS.MEMORY_RETRIEVAL, "NO");
    assert.equal(CHAT_THREAD_WALLS.ATTACHMENTS, "SAFE_TYPES_OWNER_ONLY");
    assert.equal(CHAT_THREAD_WALLS.ROADMAP_ITEM_11, "NOT_STARTED");
    // Open path must not expose a reactivate/set-active helper name in UX.
    assert.doesNotMatch(UX_JS, /reactivateArchived|setActiveUserPointer/);
  });
});
