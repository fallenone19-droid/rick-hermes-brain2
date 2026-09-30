/**
 * Roadmap #10 Slice-1 Repair-4 — whole-class concurrency closure.
 * L1–L8 legacy path, N1–N10 stale-tab New Chat, S1–S10 staging TOCTOU.
 * Does not undo Repairs 1–3. MERGED=NO.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  withTestServer,
  httpRequest,
  login,
  extractCsrf,
  extractActiveThreadId,
} from "./helpers.js";
import { closeDb, runMigrations, getDbInternal } from "../lib/db.js";
import {
  LEGACY_PRIMARY_THREAD_ID,
  LEGACY_TENANT_BIND_KEY,
  THREAD_STATUS_ARCHIVED,
  THREAD_STATUS_ACTIVE,
  CHAT_THREAD_WALLS,
  performNewChat,
  resolveActiveUserThread,
  getChatThreadById,
  countThreadMessages,
  CHAT_STALE_THREAD,
  CHAT_EXPECTED_THREAD_REQUIRED,
} from "../lib/chat-threads.js";
import {
  insertChatMessage,
  sendRickChat,
  setRickChatPreClaimHookForTests,
  CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY,
  CHAT_CAN_BYPASS_AUTHORITY,
  CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL,
  CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL,
} from "../lib/rick-chat.js";
import {
  getChatRequestByClientId,
  mintClientRequestId,
  claimOrGetChatRequest,
  computeMessageBindHash,
  tryBeginChatRequestExecution,
} from "../lib/chat-request-lifecycle.js";
import * as Life from "../lib/rick-chat-ux-lifecycle.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function creq(tag) {
  return `creq_r4_${Date.now().toString(36)}_${tag}_${Math.random().toString(36).slice(2, 8)}`;
}

function memoryStorage(initial) {
  const map = new Map(initial || []);
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(String(k), String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

describe("Repair-4 L1–L8 legacy POST /chat expectedThreadId", () => {
  let DATA_DIR;
  let origFetch;
  let providerCalls;

  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r10-r4l-"));
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    process.env.OLLAMA_API_KEY = "test-key-not-real";
    closeDb();
    runMigrations();
    setRickChatPreClaimHookForTests(null);
    origFetch = globalThis.fetch;
    providerCalls = 0;
    globalThis.fetch = async () => {
      providerCalls += 1;
      return {
        ok: true,
        status: 200,
        async text() {
          return "";
        },
        async json() {
          return { choices: [{ message: { content: "LEGACY_OK" } }] };
        },
      };
    };
  });
  afterEach(() => {
    setRickChatPreClaimHookForTests(null);
    globalThis.fetch = origFetch;
    closeDb();
    if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
    delete process.env.OLLAMA_API_KEY;
  });

  it("L1–L5: legacy-style userFacing send paused pre-claim; ACTIVE→B; stale fail; nothing on B", async () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "seed L1");
    const ra = creq("l1");
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    let hit = false;
    setRickChatPreClaimHookForTests(async () => {
      hit = true;
      await gate;
    });

    const sendPromise = sendRickChat({
      message: "L1 legacy-style delayed send",
      clientRequestId: ra,
      expectedThreadId: LEGACY_PRIMARY_THREAD_ID,
      userFacingSend: true,
      requireExpectedThreadId: true,
      tenantOpts: {},
    });
    for (let i = 0; i < 50 && !hit; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(hit, true);

    const neu = performNewChat({
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      expectedThreadId: LEGACY_PRIMARY_THREAD_ID,
      requireExpectedThreadId: true,
    });
    assert.equal(neu.noop, false);
    const threadB = neu.createdThreadId;
    const beforeB = countThreadMessages(threadB);
    const providersBefore = providerCalls;

    release();
    await assert.rejects(
      () => sendPromise,
      (e) => e && e.code === CHAT_STALE_THREAD,
    );
    assert.equal(getChatRequestByClientId(ra), undefined);
    assert.equal(countThreadMessages(threadB), beforeB);
    assert.equal(providerCalls, providersBefore);
  });

  it("L6: honest legacy POST while expected A == ACTIVE A succeeds", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      const expectedThreadId = extractActiveThreadId(page.body);
      assert.ok(expectedThreadId);
      assert.match(page.body, /name="expectedThreadId"/);
      const sent = await httpRequest(base, "POST", "/chat", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}&expectedThreadId=${encodeURIComponent(expectedThreadId)}&message=${encodeURIComponent("Hello via legacy form")}`,
      });
      assert.equal(sent.status, 200);
      assert.match(sent.body, /<!doctype html>/i);
      assert.doesNotMatch(sent.body, /CHAT_STALE_THREAD|CHAT_EXPECTED_THREAD_REQUIRED/);
    });
  });

  it("L7: forged expectedThreadId cannot select a thread", async () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "seed L7");
    const neu = performNewChat({
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      expectedThreadId: LEGACY_PRIMARY_THREAD_ID,
      requireExpectedThreadId: true,
    });
    await assert.rejects(
      () =>
        sendRickChat({
          message: "forge legacy expected to archived A",
          clientRequestId: creq("l7"),
          expectedThreadId: LEGACY_PRIMARY_THREAD_ID,
          threadId: LEGACY_PRIMARY_THREAD_ID,
          userFacingSend: true,
          tenantOpts: {},
        }),
      (e) => e && e.code === CHAT_STALE_THREAD,
    );
    assert.equal(
      resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id,
      neu.createdThreadId,
    );
  });

  it("L8: missing expectedThreadId fails closed on user-facing multi-thread send", async () => {
    await assert.rejects(
      () =>
        sendRickChat({
          message: "omit expected",
          clientRequestId: creq("l8"),
          userFacingSend: true,
          requireExpectedThreadId: true,
          tenantOpts: {},
        }),
      (e) => e && e.code === CHAT_EXPECTED_THREAD_REQUIRED,
    );
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf,
          message: "no expectedThreadId",
          clientRequestId: creq("l8http"),
        }),
      });
      assert.equal(sent.status, 400);
      assert.equal(sent.json.errorCode, CHAT_EXPECTED_THREAD_REQUIRED);
    });
  });
});

describe("Repair-4 N1–N10 New Chat expectedThreadId stale-tab guard", () => {
  let DATA_DIR;
  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r10-r4n-"));
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  });

  it("N1–N7: stale tab expectedThreadId=A after A→B → conflict; B stays ACTIVE; no C", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "tab shared A");
    // Tab1 New Chat A→B
    const t1 = performNewChat({
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      expectedThreadId: LEGACY_PRIMARY_THREAD_ID,
      requireExpectedThreadId: true,
    });
    assert.equal(t1.noop, false);
    const threadB = t1.createdThreadId;
    insertChatMessage(threadB, "user", "visible content on B");
    assert.equal(getChatThreadById(threadB).status, THREAD_STATUS_ACTIVE);

    // Tab2 stale still displays A
    let err = null;
    try {
      performNewChat({
        tenantBindKey: LEGACY_TENANT_BIND_KEY,
        expectedThreadId: LEGACY_PRIMARY_THREAD_ID,
        requireExpectedThreadId: true,
      });
    } catch (e) {
      err = e;
    }
    assert.ok(err);
    assert.equal(err.code, CHAT_STALE_THREAD);
    assert.equal(getChatThreadById(threadB).status, THREAD_STATUS_ACTIVE);
    assert.equal(
      resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id,
      threadB,
    );
    // No third thread created as new active
    const listed = getDbInternal()
      .prepare(`SELECT COUNT(*) AS n FROM chat_threads WHERE thread_kind='USER' AND status='ACTIVE'`)
      .get();
    assert.equal(listed.n, 1);
  });

  it("N8: matching expectedThreadId=B succeeds", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "n8 seed");
    const t1 = performNewChat({
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      expectedThreadId: LEGACY_PRIMARY_THREAD_ID,
      requireExpectedThreadId: true,
    });
    insertChatMessage(t1.createdThreadId, "user", "B content");
    const t2 = performNewChat({
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      expectedThreadId: t1.createdThreadId,
      requireExpectedThreadId: true,
    });
    assert.equal(t2.noop, false);
    assert.equal(getChatThreadById(t1.createdThreadId).status, THREAD_STATUS_ARCHIVED);
  });

  it("N9: forged expected id cannot select archive target", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "n9");
    const t1 = performNewChat({
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      expectedThreadId: LEGACY_PRIMARY_THREAD_ID,
      requireExpectedThreadId: true,
      threadId: "cc_thr_forged",
    });
    assert.equal(t1.archivedThreadId, LEGACY_PRIMARY_THREAD_ID);
    assert.notEqual(t1.archivedThreadId, "cc_thr_forged");
  });

  it("N10: coordination id + expected thread must both be consistent", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "n10");
    const ra = creq("n10");
    const claim = claimOrGetChatRequest({
      clientRequestId: ra,
      threadId: LEGACY_PRIMARY_THREAD_ID,
      messageBindHash: computeMessageBindHash({
        threadId: LEGACY_PRIMARY_THREAD_ID,
        message: "n10",
        tenantBindKey: LEGACY_TENANT_BIND_KEY,
      }),
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      insertUserMessage: () =>
        insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "n10msg"),
    });
    tryBeginChatRequestExecution(claim.row);

    // First create B without coord
    const t1 = performNewChat({
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      expectedThreadId: LEGACY_PRIMARY_THREAD_ID,
      requireExpectedThreadId: true,
      coordinatingClientRequestId: ra,
    });
    assert.equal(t1.archivedThreadId, LEGACY_PRIMARY_THREAD_ID);

    // Now ACTIVE=B, coordinating RA still bound to A + expected=B → STALE on coord mismatch
    insertChatMessage(t1.createdThreadId, "user", "bseed");
    assert.throws(
      () =>
        performNewChat({
          tenantBindKey: LEGACY_TENANT_BIND_KEY,
          expectedThreadId: t1.createdThreadId,
          requireExpectedThreadId: true,
          coordinatingClientRequestId: ra,
        }),
      (e) => e && e.code === CHAT_STALE_THREAD,
    );
  });

  it("HTTP /api/chat/new requires expectedThreadId", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      const missing = await httpRequest(base, "POST", "/api/chat/new", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ csrf }),
      });
      assert.equal(missing.status, 400);
      assert.equal(missing.json.errorCode, CHAT_EXPECTED_THREAD_REQUIRED);
    });
  });
});

describe("Repair-4 S1–S10 detached staging TOCTOU", () => {
  it("S1: probe-ok / full-write-fail → stage fails; no server mutation implied", () => {
    const storage = {
      _m: new Map(),
      getItem(k) {
        return this._m.has(k) ? this._m.get(k) : null;
      },
      setItem(k, v) {
        if (String(k).endsWith(".probe") || String(v).length < 24) {
          this._m.set(k, String(v));
          return;
        }
        throw new Error("quota");
      },
      removeItem(k) {
        this._m.delete(k);
      },
    };
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: creq("s1"), state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    assert.equal(st.ok, false);
    assert.equal(st.code, Life.CHAT_DETACHED_OBS_STORAGE_FAILED);
  });

  it("S2: actual detached candidate read-after-write verified before mutation", () => {
    const storage = memoryStorage();
    const ra = creq("s2");
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: ra, state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    assert.equal(st.ok, true);
    assert.equal(st.staged.clientRequestId, ra);
    assert.equal(st.staged.threadId, "thr_a");
    assert.equal(st.staged.staged, true);
    assert.ok(st.stagingToken);
    const found = Life.getDetachedObservation(storage, ra);
    assert.equal(found.stagingToken, st.stagingToken);
  });

  it("S3: malformed detached JSON + active nonterminal → fail closed; raw preserved", () => {
    const storage = memoryStorage();
    storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, "{not-json");
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: creq("s3"), state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    assert.equal(st.ok, false);
    assert.equal(st.code, Life.CHAT_DETACHED_OBS_MALFORMED);
    assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), "{not-json");
  });

  it("S4: invalid pending-suspect entry → fail closed (not silently filtered)", () => {
    const storage = memoryStorage();
    storage.setItem(
      Life.DETACHED_OBS_STORAGE_KEY,
      JSON.stringify([{ state: "RUNNING", requestId: "req_x" }]),
    );
    const health = Life.loadDetachedObservationsStrict(storage);
    assert.equal(health.ok, false);
    assert.equal(health.reason, "corrupt_pending_suspect");
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: creq("s4"), state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    assert.equal(st.ok, false);
  });

  it("S5: staged + NOT_ACCEPTED_YET reconcile; active identity remains; no duplicate", () => {
    const storage = memoryStorage();
    const ra = creq("s5");
    Life.persistActiveRequest(storage, { threadId: "thr_a", clientRequestId: ra,
      state: "RUNNING",
    });
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: ra, state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    assert.equal(st.ok, true);
    // Repair-5: only DEFINITE_REJECTION may roll back the staged journal.
    const recon = Life.applyNewChatHttpOutcome(storage, {
      res: { status: 409, ok: false },
      data: { errorCode: "CHAT_REQUEST_NOT_ACCEPTED_YET", retriable: true },
      clientRequestId: ra,
      stagingToken: st.stagingToken,
      active: { clientRequestId: ra, threadId: "thr_a", state: "RUNNING" },
    });
    assert.equal(recon.ok, true);
    assert.equal(recon.removed, true);
    assert.equal(Life.getDetachedObservation(storage, ra), null);
    assert.equal(Life.loadPersistedActiveRequest(storage).clientRequestId, ra);
    // Retry stage does not leak duplicates
    const st2 = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: ra, state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    assert.equal(st2.ok, true);
    assert.equal(
      Life.loadDetachedObservations(storage).filter((o) => o.clientRequestId === ra)
        .length,
      1,
    );
  });

  it("S6: staged + STALE_THREAD reconcile keeps active safe", () => {
    const storage = memoryStorage();
    const ra = creq("s6");
    Life.persistActiveRequest(storage, { threadId: "thr_a", clientRequestId: ra, state: "RUNNING" });
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: ra, state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    Life.applyNewChatHttpOutcome(storage, {
      res: { status: 409, ok: false },
      data: { errorCode: "CHAT_STALE_THREAD", retriable: false },
      clientRequestId: ra,
      stagingToken: st.stagingToken,
      active: { clientRequestId: ra, threadId: "thr_a", state: "RUNNING" },
    });
    assert.equal(Life.loadPersistedActiveRequest(storage).clientRequestId, ra);
    assert.equal(Life.getDetachedObservation(storage, ra), null);
  });

  it("S7/S9: staged + success → one detached RA on A; active cleared; reload plan", () => {
    const storage = memoryStorage();
    const ra = creq("s7");
    Life.persistActiveRequest(storage, { threadId: "thr_a", clientRequestId: ra, state: "RUNNING" });
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: ra, state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    const commit = Life.applyNewChatHttpOutcome(storage, {
      res: { status: 200, ok: true },
      data: { ok: true, archivedThreadId: "thr_a", createdThreadId: "thr_b" },
      clientRequestId: ra,
      stagingToken: st.stagingToken,
      active: { clientRequestId: ra, state: "RUNNING", threadId: "thr_a" },
    });
    assert.equal(commit.ok, true);
    assert.equal(Life.loadPersistedActiveRequest(storage), null);
    const det = Life.getDetachedObservation(storage, ra);
    assert.ok(det);
    assert.equal(det.threadId, "thr_a");
    assert.equal(det.staged, false);
    assert.equal(
      Life.loadDetachedObservations(storage).filter((o) => o.clientRequestId === ra)
        .length,
      1,
    );
    const plan = Life.decideDetachedPageLoadResume(
      Life.loadDetachedObservations(storage),
    );
    assert.equal(plan.action, "resume_detached");
    assert.ok(plan.items.some((i) => i.clientRequestId === ra && i.post === false));
  });

  it("S8: capacity <= 16 nonterminal after staging/reconciliation", () => {
    const storage = memoryStorage();
    for (let i = 0; i < 15; i++) {
      assert.equal(
        Life.upsertDetachedObservation(storage, {
          clientRequestId: creq("s8_" + i),
          threadId: "t",
          state: "RUNNING",
        }).ok,
        true,
      );
    }
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: creq("s8active"), state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    assert.equal(st.ok, true);
    assert.ok(
      Life.countNonterminalDetached(Life.loadDetachedObservations(storage)) <=
        Life.DETACHED_OBS_MAX,
    );
    const blocked = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: creq("s8more"), state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    assert.equal(blocked.ok, false);
  });

  it("S10: no path leaves server-changed + identity lost (staging fails first)", () => {
    const storage = memoryStorage();
    storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, "null");
    const active = {
      clientRequestId: creq("s10"),
      threadId: "thr_a",
      state: "RUNNING",
    };
    assert.equal(Life.persistActiveRequest(storage, active).ok, true);
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active,
      displayedThreadId: "thr_a",
    });
    assert.equal(st.ok, false);
    // Active identity still present — caller must not call /api/chat/new
    assert.equal(Life.loadPersistedActiveRequest(storage).clientRequestId, active.clientRequestId);
  });

  it("authority walls + UX wiring unchanged", () => {
    assert.equal(CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY, false);
    assert.equal(CHAT_CAN_BYPASS_AUTHORITY, false);
    assert.equal(CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL, false);
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
    assert.equal(CHAT_THREAD_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(CHAT_THREAD_WALLS.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
    const ux = fs.readFileSync(path.join(ROOT, "public/rick-chat-ux.js"), "utf8");
    assert.match(ux, /stageDetachedObservationBeforeNewChat/);
    assert.match(ux, /expectedThreadId:\s*displayedThreadId/);
    assert.match(ux, /applyNewChatHttpOutcome/);
    assert.match(ux, /transitionAuth|CONFIRMED_SUCCESS/);
    const layout = fs.readFileSync(path.join(ROOT, "lib/layout.js"), "utf8");
    // Repair-6: single canonical lifecycle — no R4/R5 override chain.
    assert.match(layout, /rick-chat-ux-lifecycle\.js/);
    assert.doesNotMatch(layout, /rick-chat-ux-lifecycle-r[456]\.js/);
    const pages = fs.readFileSync(path.join(ROOT, "lib/stage-a-pages.js"), "utf8");
    assert.match(pages, /name="expectedThreadId"/);
  });
});
