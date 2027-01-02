/**
 * Roadmap #10 Slice-1 Repair-2 — NEW_CHAT_INFLIGHT_OBSERVER_IDENTITY_BREAK
 *
 * Behavioral client/UX tests (not source-regex-only). Exercises the real
 * New Chat client state machine helpers used by public/rick-chat-ux.js:
 * decideNewChatClientGate, applyNewChatSuccessToClientStorage,
 * detached observation resume/UI, active-send vs detached separation.
 *
 * Also keeps Repair-1 backend race + authority walls green.
 */
import { describe, it, beforeEach, afterEach, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";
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
  listUserThreads,
} from "../lib/chat-threads.js";
import {
  insertChatMessage,
  sendRickChat,
  listChatMessages,
  CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY,
  CHAT_CAN_BYPASS_AUTHORITY,
  CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL,
  CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL,
} from "../lib/rick-chat.js";
import {
  claimOrGetChatRequest,
  computeMessageBindHash,
  tryBeginChatRequestExecution,
  transitionChatRequest,
  mintClientRequestId,
} from "../lib/chat-request-lifecycle.js";
import * as Life from "../lib/rick-chat-ux-lifecycle.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const UX_JS = fs.readFileSync(path.join(ROOT, "public/rick-chat-ux.js"), "utf8");
const LIFE_PUB = fs.readFileSync(
  path.join(ROOT, "public/rick-chat-ux-lifecycle.js"),
  "utf8",
);

function creq(tag) {
  return `creq_r2_${Date.now().toString(36)}_${tag}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Minimal sessionStorage stand-in for lifecycle helpers. */
function memoryStorage() {
  const map = new Map();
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

/**
 * Real New Chat client behavior harness — mirrors public/rick-chat-ux.js
 * runNewChat + detached resume + active send minting (same Life helpers).
 */
function createNewChatUxHarness({ fetchImpl, storage, activeThreadId }) {
  const state = {
    inFlight: false,
    newChatInFlight: false,
    activeClientRequestId: null,
    activeRequestId: null,
    activeState: null,
    activeThreadId: activeThreadId || LEGACY_PRIMARY_THREAD_ID,
    suppressActiveObservation: false,
    bubbles: [], // { threadId, role, content, clientRequestId }
    notices: [],
    fetchLog: [],
    abortSignalsUsed: [],
    serverCancelCalls: [],
    reloadCount: 0,
    newChatHttpCalls: 0,
  };

  function persistActive() {
    if (!state.activeClientRequestId) {
      Life.clearActiveRequestObservation(storage, {
        reason: "NO_DETACH_NEEDED_AFTER_NEW_CHAT",
      });
      return;
    }
    Life.persistActiveRequest(storage, { threadId: "thr_a", clientRequestId: state.activeClientRequestId,
      requestId: state.activeRequestId,
      state: state.activeState,
    });
  }

  function beginActiveSend(message) {
    assert.equal(state.inFlight, false, "send blocked while inFlight");
    const rb = creq("send");
    state.inFlight = true;
    state.activeClientRequestId = rb;
    state.activeRequestId = null;
    state.activeState = "QUEUED";
    persistActive();
    state.bubbles.push({
      threadId: state.activeThreadId,
      role: "user",
      content: message,
      clientRequestId: rb,
    });
    return rb;
  }

  function applyStatusToActive(data) {
    if (state.suppressActiveObservation) return { skipped: true };
    if (
      data.clientRequestId &&
      state.activeClientRequestId &&
      !Life.statusBelongsToActiveSend(
        data.clientRequestId,
        state.activeClientRequestId,
      )
    ) {
      return { skipped: true, reason: "cross_identity" };
    }
    const decision = Life.decideAfterStatusPayload(
      data,
      state.activeClientRequestId,
    );
    if (data.clientRequestId) state.activeClientRequestId = data.clientRequestId;
    if (data.requestId) state.activeRequestId = data.requestId;
    state.activeState = data.state || state.activeState;
    if (decision.clearIdentity) {
      state.activeClientRequestId = null;
      state.activeRequestId = null;
      state.activeState = null;
      Life.clearActiveRequestObservation(storage, { reason: "PROVEN_TERMINAL" });
    } else {
      persistActive();
    }
    if (
      decision.action === "render_terminal_clear" ||
      decision.action === "render_unknown"
    ) {
      state.bubbles.push({
        threadId: state.activeThreadId,
        role: "assistant",
        content: (data.reply && data.reply.content) || data.state,
        clientRequestId: data.clientRequestId,
      });
    }
    return { decision };
  }

  function applyStatusToDetached(obs, data) {
    const ui = Life.decideDetachedObservationUi({
      observation: obs,
      activeThreadId: state.activeThreadId,
      statusData: data,
    });
    assert.equal(
      ui.appendBubbleToActive,
      false,
      "detached RA must never append bubble to active thread",
    );
    assert.equal(
      ui.mutateActiveSendIdentity,
      false,
      "detached RA must never mutate active send identity",
    );
    assert.equal(ui.clearActiveSendIdentity, false);
    assert.equal(ui.changeActivePointer, false);
    if (ui.clearDetached) {
      // Repair-8: terminalize via proven status, then exact terminal remove.
      Life.applyVerifiedStatusObservation(storage, {
        observation: obs,
        statusData: data,
      });
    } else if (ui.retainDetached) {
      Life.upsertDetachedObservation(storage, {
        ...obs,
        state: ui.state || data.state || obs.state,
        requestId: data.requestId || obs.requestId,
      });
    }
    if (ui.showDetachedStatusNotice) {
      state.notices.push({
        clientRequestId: obs.clientRequestId,
        threadId: obs.threadId,
        state: ui.state || data.state,
      });
    }
    // Explicit contamination check: never push RA content into B bubbles.
    if (data.reply && data.reply.content) {
      const contaminated = state.bubbles.some(
        (b) =>
          b.threadId === state.activeThreadId &&
          b.clientRequestId === obs.clientRequestId &&
          b.role === "assistant",
      );
      assert.equal(contaminated, false);
    }
    return ui;
  }

  async function runNewChat(csrf) {
    const gate = Life.decideNewChatClientGate({
      newChatInFlight: state.newChatInFlight,
      chatInFlight: state.inFlight,
    });
    // Mirror production: inFlight must NOT cause silent return.
    if (!gate.allow) {
      return { blocked: true, reason: gate.reason };
    }
    state.newChatInFlight = true;
    try {
      const res = await fetchImpl(Life ? "/api/chat/new" : "/api/chat/new", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ csrf }),
      });
      state.fetchLog.push({ url: "/api/chat/new", method: "POST" });
      state.newChatHttpCalls += 1;
      const data = res.json ? await res.json() : res;
      if (!res.ok || !data || data.ok === false) {
        return { ok: false, data };
      }
      if (data.noop) {
        return { ok: true, noop: true, data };
      }

      const activeSnapshot = state.activeClientRequestId
        ? {
            clientRequestId: state.activeClientRequestId,
            requestId: state.activeRequestId,
            threadId: state.activeThreadId || "thr_a",
            state: state.activeState || "RUNNING",
          }
        : Life.loadPersistedActiveRequest(storage);

      state.suppressActiveObservation = true;
      // Production does NOT abort/cancel RA server execution.
      const applied = Life.applyNewChatSuccessToClientStorage(storage, {
        active: activeSnapshot,
        archivedThreadId: data.archivedThreadId,
        createdThreadId: data.createdThreadId || data.threadId,
      });
      state.activeClientRequestId = null;
      state.activeRequestId = null;
      state.activeState = null;
      state.activeThreadId = data.createdThreadId || data.threadId;
      state.reloadCount += 1;
      // Simulate reload recovery of detached observations.
      recoverAfterReload();
      return { ok: true, noop: false, data, applied };
    } finally {
      state.newChatInFlight = false;
    }
  }

  function recoverAfterReload() {
    // Active send identity should be empty after New Chat.
    const active = Life.loadPersistedActiveRequest(storage);
    if (active && active.clientRequestId) {
      state.activeClientRequestId = active.clientRequestId;
      state.activeRequestId = active.requestId || null;
      state.activeState = active.state || null;
    } else {
      state.activeClientRequestId = null;
      state.activeRequestId = null;
      state.activeState = null;
    }
    const detached = Life.loadDetachedObservations(storage);
    const plan = Life.decideDetachedPageLoadResume(detached);
    assert.notEqual(plan.post, true);
    state._detachedResume = plan;
    return plan;
  }

  return {
    state,
    beginActiveSend,
    applyStatusToActive,
    applyStatusToDetached,
    runNewChat,
    recoverAfterReload,
    persistActive,
  };
}

describe("Roadmap #10 Slice-1 Repair-2 New Chat UX observer identity", () => {
  it("production UX wires Repair-2 contract (gate/detach/no inFlight block)", () => {
    // Defect class must be gone from real client.
    assert.doesNotMatch(
      UX_JS,
      /if\s*\(\s*newChatInFlight\s*\|\|\s*inFlight\s*\)\s*return/,
    );
    assert.match(UX_JS, /decideNewChatClientGate/);
    assert.match(UX_JS, /applyNewChatHttpOutcome/);
    assert.match(
      UX_JS,
      /DETACHED_OBS_STORAGE_KEY|detachedObsStorageKey|chatDetachedObservations/,
    );
    assert.match(UX_JS, /pollDetachedUntilSettled|decideDetachedObservationUi/);
    assert.match(UX_JS, /suppressActiveObservation/);
    assert.match(UX_JS, /setNewChatButtonsDisabled/);
    // New Chat must not couple to setBusy (Send path).
    assert.match(
      UX_JS,
      /Do NOT setBusy\(true\)|do NOT setBusy|must NOT disable New Chat/i,
    );
    // Must not clear identity without detach on success path.
    assert.match(UX_JS, /applyNewChatHttpOutcome|ACTIVE_TO_DETACHED_TRANSFER/);
    assert.doesNotMatch(
      UX_JS,
      /Clear active request observation — do not reuse clientRequestId across threads/,
    );
    // No cancel API / no attachment controls.
    assert.doesNotMatch(UX_JS, /\/api\/chat\/cancel|abort\(.*newChat|cancelChatRequest/i);
    assert.doesNotMatch(UX_JS, /<input(?![^>]*id=["']chat-file-input["'])[^>]*type=["']file["']|image upload/i);
    assert.match(LIFE_PUB, /DETACHED_OBS_STORAGE_KEY/);
    assert.match(LIFE_PUB, /decideNewChatClientGate/);
    assert.match(LIFE_PUB, /decideDetachedObservationUi/);
  });

  it("U1–U11/U14–U17: real client New Chat while RUNNING preserves RA; B gets fresh RB", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r10-r2-ux-"));
    process.env.CONTROL_CENTER_DATA_DIR = dataDir;
    process.env.OLLAMA_API_KEY = "test-key-not-real";
    closeDb();
    runMigrations();
    try {
      const storage = memoryStorage();
      const threadA = LEGACY_PRIMARY_THREAD_ID;

      // U1 — begin real Item #6 request RA on active thread A (RUNNING).
      const raId = creq("ra_run");
      const runningMsg = "Repair2 forced RUNNING for New Chat UX";
      const claim = claimOrGetChatRequest({
        clientRequestId: raId,
        threadId: threadA,
        messageBindHash: computeMessageBindHash({
          threadId: threadA,
          message: runningMsg,
          tenantBindKey: LEGACY_TENANT_BIND_KEY,
        }),
        tenantBindKey: LEGACY_TENANT_BIND_KEY,
        insertUserMessage: () => insertChatMessage(threadA, "user", runningMsg),
      });
      const running = tryBeginChatRequestExecution(claim.row);
      assert.equal(running.state, "RUNNING");
      const raRequestId = running.request_id;

      // Real client New Chat path: harness calls same Life helpers as rick-chat-ux.js
      // and invokes performNewChat (server /api/chat/new body) — not a silent no-op.
      const harness = createNewChatUxHarness({
        storage,
        activeThreadId: threadA,
        fetchImpl: async (url) => {
          assert.equal(url, "/api/chat/new");
          const r = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
          return {
            ok: true,
            status: 200,
            async json() {
              return {
                ok: true,
                noop: !!r.noop,
                threadId: r.threadId,
                archivedThreadId: r.archivedThreadId,
                createdThreadId: r.createdThreadId,
                sessions: listUserThreads(LEGACY_TENANT_BIND_KEY),
              };
            },
          };
        },
      });

      // Client transport inFlight=true (Send busy) — New Chat must still proceed.
      harness.state.inFlight = true;
      harness.state.activeClientRequestId = raId;
      harness.state.activeRequestId = raRequestId;
      harness.state.activeState = "RUNNING";
      harness.persistActive();

      // U2/U3 — trigger REAL New Chat client behavior while inFlight.
      const gate = Life.decideNewChatClientGate({
        newChatInFlight: false,
        chatInFlight: true,
      });
      assert.equal(gate.allow, true);
      assert.equal(gate.ignoreChatInFlight, true);

      const result = await harness.runNewChat("csrf-test");
      assert.equal(result.blocked, undefined);
      assert.equal(result.ok, true);
      assert.equal(result.noop, false);
      assert.equal(harness.state.newChatHttpCalls, 1, "U3: /api/chat/new called");
      assert.ok(
        harness.state.fetchLog.some((f) => f.url === "/api/chat/new"),
        "U3: New Chat HTTP recorded",
      );

      // U4 — A archived, B active
      assert.equal(getChatThreadById(threadA).status, THREAD_STATUS_ARCHIVED);
      const active = resolveActiveUserThread(LEGACY_TENANT_BIND_KEY);
      assert.notEqual(active.thread_id, threadA);
      assert.equal(active.status, THREAD_STATUS_ACTIVE);
      assert.equal(harness.state.activeThreadId, active.thread_id);

      // U5 — RA remains stored/observable after New Chat
      const detached = Life.loadDetachedObservations(storage);
      assert.ok(detached.some((d) => d.clientRequestId === raId));
      const raObs = Life.getDetachedObservation(storage, raId);
      assert.ok(raObs);
      assert.equal(raObs.threadId, threadA);
      assert.equal(Life.loadPersistedActiveRequest(storage), null);

      // U6 — page reload restores observation of RA
      const reloadPlan = harness.recoverAfterReload();
      assert.equal(reloadPlan.action, "resume_detached");
      assert.ok(
        reloadPlan.items.some(
          (i) => i.clientRequestId === raId && i.post === false,
        ),
      );
      assert.equal(harness.state.activeClientRequestId, null);

      // U7 — RA still durably associated with A on server
      const row = getDbInternal()
        .prepare(
          `SELECT thread_id, client_request_id, state FROM chat_requests WHERE client_request_id = ?`,
        )
        .get(raId);
      assert.equal(row.thread_id, threadA);
      assert.equal(row.state, "RUNNING");

      // U8 — RA completion must NOT append bubble into B
      const completePayload = {
        state: "COMPLETED",
        clientRequestId: raId,
        requestId: raRequestId,
        threadId: threadA,
        reply: { content: "RA_ASSISTANT_ON_A_ONLY", messageId: "msg_ra_a" },
      };
      const bubblesBefore = harness.state.bubbles.length;
      const ui = harness.applyStatusToDetached(raObs, completePayload);
      assert.equal(ui.clearDetached, true);
      assert.equal(ui.appendBubbleToActive, false);
      assert.equal(harness.state.bubbles.length, bubblesBefore);
      assert.equal(Life.getDetachedObservation(storage, raId), null);

      // U9/U10 — new send on B mints fresh RB ≠ RA
      harness.state.inFlight = false;
      const rb = harness.beginActiveSend("hello on thread B");
      assert.ok(rb);
      assert.notEqual(rb, raId);
      assert.equal(harness.state.activeClientRequestId, rb);
      assert.equal(Life.loadPersistedActiveRequest(storage).clientRequestId, rb);

      // U11 — status updates for RA cannot clear or mutate RB
      const skipped = harness.applyStatusToActive({
        state: "COMPLETED",
        clientRequestId: raId,
        reply: { content: "should-not-touch-rb" },
      });
      assert.equal(skipped.skipped, true);
      assert.equal(harness.state.activeClientRequestId, rb);
      assert.equal(Life.loadPersistedActiveRequest(storage).clientRequestId, rb);

      // U14 — terminal RA clears only RA detached (RB untouched)
      assert.equal(Life.getDetachedObservation(storage, raId), null);
      assert.equal(harness.state.activeClientRequestId, rb);

      // U15 — New Chat did not cancel RA server execution
      assert.equal(harness.state.serverCancelCalls.length, 0);
      assert.doesNotMatch(JSON.stringify(harness.state.fetchLog), /cancel/i);
      assert.equal(
        getDbInternal()
          .prepare(`SELECT state FROM chat_requests WHERE client_request_id = ?`)
          .get(raId).state,
        "RUNNING",
        "U15: server RA still RUNNING after New Chat",
      );

      // U16 — rapid double New Chat blocked by newChatInFlight
      harness.state.newChatInFlight = true;
      const blocked = await harness.runNewChat("csrf-test");
      assert.equal(blocked.blocked, true);
      assert.equal(blocked.reason, "new_chat_in_flight");
      harness.state.newChatInFlight = false;

      // U17 — repeated switches cannot overwrite a different still-pending detached
      const ra2 = creq("ra2");
      Life.upsertDetachedObservation(storage, {
        clientRequestId: ra2,
        requestId: null,
        threadId: threadA,
        state: "RUNNING",
      });
      const raOnB = creq("ra_on_b");
      insertChatMessage(active.thread_id, "user", "seed B before second new chat");
      harness.state.inFlight = true;
      harness.state.activeClientRequestId = raOnB;
      harness.state.activeRequestId = null;
      harness.state.activeState = "RUNNING";
      harness.state.activeThreadId = active.thread_id;
      harness.persistActive();
      const second = await harness.runNewChat("csrf-test");
      assert.equal(second.ok, true);
      const after = Life.loadDetachedObservations(storage);
      const kept = Life.getDetachedObservation(storage, ra2);
      assert.ok(kept, "U17: prior pending detached RA2 retained");
      assert.equal(kept.threadId, threadA);
      assert.equal(kept.state, "RUNNING");
      const detachedB = Life.getDetachedObservation(storage, raOnB);
      assert.ok(detachedB, "U17: RA-on-B also detached");
      assert.equal(detachedB.threadId, active.thread_id);
      assert.ok(after.length >= 2);
    } finally {
      closeDb();
      fs.rmSync(dataDir, { recursive: true, force: true });
      delete process.env.CONTROL_CENTER_DATA_DIR;
      delete process.env.OLLAMA_API_KEY;
    }
  });

  it("U12/U13: UNKNOWN and unrecognized RA remain tracked after New Chat + reload", () => {
    const storage = memoryStorage();
    const ra = creq("unk");
    Life.persistActiveRequest(storage, { threadId: "thr_a", clientRequestId: ra,
      requestId: "req_unk",
      state: "UNKNOWN",
      pollingStopped: true,
    });
    const applied = Life.applyNewChatSuccessToClientStorage(storage, {
      active: Life.loadPersistedActiveRequest(storage),
      archivedThreadId: "cc_thr_archived_a",
      createdThreadId: "cc_thr_new_b",
    });
    assert.ok(applied.detached);
    assert.equal(applied.detached.clientRequestId, ra);
    assert.equal(Life.loadPersistedActiveRequest(storage), null);
    // Reload
    const plan = Life.decideDetachedPageLoadResume(
      Life.loadDetachedObservations(storage),
    );
    assert.equal(plan.action, "resume_detached");
    assert.equal(plan.items[0].clientRequestId, ra);
    assert.equal(plan.items[0].post, false);
    assert.equal(plan.items[0].action, "recheck_status");

    // Unrecognized / future state fail-closed retain
    const future = creq("future");
    Life.upsertDetachedObservation(storage, {
      clientRequestId: future,
      threadId: "cc_thr_archived_a",
      state: "FUTURE_STATE_X",
    });
    const ui = Life.decideDetachedObservationUi({
      observation: Life.getDetachedObservation(storage, future),
      activeThreadId: "cc_thr_new_b",
      statusData: { state: "FUTURE_STATE_X", clientRequestId: future },
    });
    assert.equal(ui.retainDetached, true);
    assert.equal(ui.clearDetached, false);
    assert.equal(ui.appendBubbleToActive, false);
    assert.equal(ui.autoRetry, false);
    // null state
    const uiNull = Life.decideDetachedObservationUi({
      observation: Life.getDetachedObservation(storage, future),
      activeThreadId: "cc_thr_new_b",
      statusData: { state: null, clientRequestId: future },
    });
    assert.equal(uiNull.retainDetached, true);
    assert.equal(uiNull.clearDetached, false);
  });

  it("U16 gate: chatInFlight alone never blocks; only newChatInFlight blocks", () => {
    assert.deepEqual(
      Life.decideNewChatClientGate({ newChatInFlight: false, chatInFlight: true })
        .allow,
      true,
    );
    assert.equal(
      Life.decideNewChatClientGate({ newChatInFlight: true, chatInFlight: false })
        .allow,
      false,
    );
  });

  it("U17 keyed collection: two pending detached ids coexist", () => {
    const storage = memoryStorage();
    const a = creq("d1");
    const b = creq("d2");
    Life.upsertDetachedObservation(storage, {
      clientRequestId: a,
      threadId: "thr_a",
      state: "RUNNING",
    });
    Life.upsertDetachedObservation(storage, {
      clientRequestId: b,
      threadId: "thr_b",
      state: "UNKNOWN",
    });
    const list = Life.loadDetachedObservations(storage);
    assert.equal(list.length, 2);
    assert.ok(list.some((x) => x.clientRequestId === a));
    assert.ok(list.some((x) => x.clientRequestId === b));
    // Updating a does not drop b
    Life.upsertDetachedObservation(storage, {
      clientRequestId: a,
      threadId: "thr_a",
      state: "RUNNING",
      requestId: "req_a",
    });
    assert.equal(Life.loadDetachedObservations(storage).length, 2);
    assert.equal(Life.getDetachedObservation(storage, b).state, "UNKNOWN");
  });

  it("U8/U10 hard wall: detached COMPLETED never appends to B; RB ≠ RA", () => {
    const storage = memoryStorage();
    const ra = creq("wall_ra");
    const rb = creq("wall_rb");
    Life.upsertDetachedObservation(storage, {
      clientRequestId: ra,
      threadId: "thread_A",
      state: "RUNNING",
    });
    Life.persistActiveRequest(storage, { threadId: "thr_a", clientRequestId: rb,
      state: "RUNNING",
    });
    assert.notEqual(ra, rb);
    const ui = Life.decideDetachedObservationUi({
      observation: Life.getDetachedObservation(storage, ra),
      activeThreadId: "thread_B",
      statusData: {
        state: "COMPLETED",
        clientRequestId: ra,
        threadId: "thread_A",
        reply: { content: "SECRET_A_REPLY" },
      },
    });
    assert.equal(ui.appendBubbleToActive, false);
    assert.equal(ui.mutateActiveSendIdentity, false);
    assert.equal(ui.clearDetached, true);
    // Active RB unchanged by helper
    assert.equal(Life.loadPersistedActiveRequest(storage).clientRequestId, rb);
    const cleared = Life.applyVerifiedStatusObservation(storage, {
      observation: Life.getDetachedObservation(storage, ra),
      statusData: {
        state: "COMPLETED",
        clientRequestId: ra,
        threadId: "thread_A",
        reply: { content: "SECRET_A_REPLY" },
      },
    });
    assert.equal(cleared.ok, true);
    assert.equal(cleared.removed, true);
    assert.equal(Life.loadPersistedActiveRequest(storage).clientRequestId, rb);
  });
});

describe("Roadmap #10 Slice-1 Repair-2 regressions (U18–U24)", () => {
  let DATA_DIR;
  let origFetch;
  before(() => {
    origFetch = globalThis.fetch;
  });
  after(() => {
    globalThis.fetch = origFetch;
  });
  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r10-r2-"));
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

  it("U18: Repair-1 real backend race still PASS (completion on A; send on B)", async () => {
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

    const creqId = mintClientRequestId();
    const result = await sendRickChat({
      message:
        "Ordinary chat only. Do not run diagnostics or local actions. Reply briefly.",
      clientRequestId: creqId,
      tenantOpts: {},
    });
    assert.equal(result.ok, true);
    assert.equal(result.state, "COMPLETED");
    const req = getDbInternal()
      .prepare(
        `SELECT thread_id, state, assistant_message_id FROM chat_requests WHERE client_request_id = ?`,
      )
      .get(creqId);
    assert.equal(req.thread_id, LEGACY_PRIMARY_THREAD_ID);
    assert.equal(req.state, "COMPLETED");
    const asst = getDbInternal()
      .prepare(`SELECT thread_id, content FROM chat_messages WHERE message_id = ?`)
      .get(req.assistant_message_id);
    assert.equal(asst.thread_id, LEGACY_PRIMARY_THREAD_ID);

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
    const r2 = await sendRickChat({
      message: "follow-up on new chat please",
      clientRequestId: mintClientRequestId(),
      tenantOpts: {},
    });
    assert.equal(r2.userMessage.thread_id, active.thread_id);
  });

  it("U22: no image-upload controls in the chat script; the only file input on the page is the Attach button's", async () => {
    assert.doesNotMatch(UX_JS, /<input(?![^>]*id=["']chat-file-input["'])[^>]*type=["']file["']|image upload/i);
    assert.doesNotMatch(UX_JS, /<input[^>]+accept=["']image/i);
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", {
        headers: { cookie },
      });
      assert.doesNotMatch(page.body, /<input(?![^>]*id=["']chat-file-input["'])[^>]*type=["']file["']|image upload/i);
      assert.doesNotMatch(page.body, /<input[^>]+accept=["']image/i);
    });
  });

  it("U23: authority walls unchanged", () => {
    assert.equal(CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY, false);
    assert.equal(CHAT_CAN_BYPASS_AUTHORITY, false);
    assert.equal(CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL, false);
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
    assert.equal(CHAT_THREAD_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(CHAT_THREAD_WALLS.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
    assert.equal(CHAT_THREAD_WALLS.AUTHORITY_EXPANSION, "NO");
    assert.equal(CHAT_THREAD_WALLS.ROADMAP_ITEM_11, "NOT_STARTED");
    assert.equal(CHAT_THREAD_WALLS.ATTACHMENTS, "SAFE_TYPES_OWNER_ONLY");
    assert.equal(CHAT_THREAD_WALLS.ARCHIVED_REACTIVATE, "OWNER_CONTINUE_ONLY");
  });

  it("U19 smoke: Item #6 UNKNOWN retain + no blind retry decision intact", () => {
    const id = creq("u19");
    const unk = Life.decideAfterStatusPayload(
      { state: "UNKNOWN", unknown: true, clientRequestId: id },
      id,
    );
    assert.equal(unk.retainIdentity, true);
    assert.equal(unk.clearIdentity, false);
    assert.equal(unk.autoRetry, false);
    assert.equal(unk.mintReplacementId, false);
    const resume = Life.decideOnPageLoadResume({
      clientRequestId: id,
      state: "UNKNOWN",
      pollingStopped: true,
    });
    assert.equal(resume.post, false);
    assert.equal(resume.action, "recheck_status");
  });
});
