/**
 * Roadmap #10 Slice-1 Repair-9 — whole-subsystem pre-merge adversarial closure.
 *
 * MINIMUM matrices: D01–D13, A01–A10, X01–X06, L01–L05, S01–S08, T01–T10.
 * Executes ACTUAL generated public/rick-chat-ux-lifecycle.js (+ UX where needed).
 * PARITY != CORRECTNESS. Declarative matrix alone is NOT proof.
 * MERGED=NO. No R4–R9 override chain. No Slice-2 / #11.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import * as Lib from "../lib/rick-chat-ux-lifecycle.js";
import {
  loadPublicRickChatLifecycle,
  memoryStorage,
} from "./helpers-public-ux-vm.js";
import { closeDb, runMigrations, getDbInternal } from "../lib/db.js";
import {
  LEGACY_TENANT_BIND_KEY,
  THREAD_KIND_USER,
  THREAD_KIND_OPS,
  THREAD_STATUS_ACTIVE,
  THREAD_STATUS_ARCHIVED,
  CHAT_THREAD_ARCHIVED_READONLY,
  OPS_THREAD_ID,
  performNewChat,
  resolveActiveUserThread,
  resolveOrCreateOpsThread,
  getActiveUserPointer,
  getChatThreadById,
  archiveUserThread,
  createUserThread,
  setActiveUserPointer,
  CHAT_THREAD_WALLS,
} from "../lib/chat-threads.js";
import { serializeChatRequestStatus } from "../lib/chat-request-lifecycle.js";
import { insertChatMessage } from "../lib/rick-chat.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");
const GENERATOR = path.join(
  ROOT,
  "scripts/generate-rick-chat-ux-lifecycle-browser.mjs",
);

function creq(tag) {
  return (`creq_r9_${tag}_abcdefghijklmnop`).slice(0, 24);
}

function reqId(tag) {
  return (`creq_srv_${tag}_abcdefghij`).slice(0, 20);
}

function thr(tag) {
  return `cc_thr_${tag}_r9`;
}

function loadBrowserLife(storage, activeThreadId = "thr_a") {
  return loadPublicRickChatLifecycle({
    loadUx: false,
    storage: storage || memoryStorage(),
    activeThreadId,
  });
}

function quotaFailStorage(inner) {
  return {
    getItem: (k) => inner.getItem(k),
    setItem() {
      throw new Error("QuotaExceededError");
    },
    removeItem: (k) => inner.removeItem(k),
    _map: inner._map,
  };
}

function unavailableStorage() {
  return {
    getItem() {
      throw new Error("SecurityError");
    },
    setItem() {
      throw new Error("SecurityError");
    },
    removeItem() {
      throw new Error("SecurityError");
    },
  };
}

function seedDetachedRunning(Life, storage, id, threadId = "thr_a", requestId = null) {
  assert.equal(
    Life.persistDetachedObservations(storage, [
      {
        clientRequestId: id,
        threadId,
        state: "RUNNING",
        staged: false,
        stagingToken: null,
        requestId,
        pollingStopped: false,
        updatedAt: null,
      },
    ]).ok,
    true,
  );
}

function stageJournal(Life, storage, id, threadId = "thr_a") {
  assert.equal(
    Life.persistActiveRequest(storage, {
      clientRequestId: id,
      threadId,
      state: "RUNNING",
      requestId: null,
      pollingStopped: false,
    }).ok,
    true,
  );
  const st = Life.stageDetachedObservationBeforeNewChat(storage, {
    active: Life.loadPersistedActiveRequest(storage),
    displayedThreadId: threadId,
  });
  assert.equal(st.ok, true, st.reason || st.code);
  return st;
}

function countAudits(action) {
  return getDbInternal()
    .prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action = ?")
    .get(action).n;
}

function forceInsertActiveUser(threadId, bind = LEGACY_TENANT_BIND_KEY) {
  const now = new Date().toISOString();
  getDbInternal()
    .prepare(
      `INSERT INTO chat_threads
       (thread_id, status, thread_kind, title, tenant_bind_key, created_at, updated_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?)`,
    )
    .run(
      threadId,
      THREAD_STATUS_ACTIVE,
      THREAD_KIND_USER,
      bind,
      now,
      now,
    );
}

// ---------------------------------------------------------------------------
// Detached mutation D01–D13 (actual generated browser Life)
// ---------------------------------------------------------------------------
describe("Repair-9 D01–D13 detached mutation (generated browser)", () => {
  it("D01: persist([]) with RUNNING neighbor — live identity MUST NOT disappear", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("d01");
    seedDetachedRunning(Life, storage, id);
    const raw = storage.getItem(Life.DETACHED_OBS_STORAGE_KEY);
    const p = Life.persistDetachedObservations(storage, []);
    assert.equal(p.ok, false);
    assert.equal(p.preserved, true);
    assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
    assert.ok(Life.getDetachedObservation(storage, id));
  });

  it("D02: persist([]) with staged journal — journal MUST NOT disappear", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("d02");
    const st = stageJournal(Life, storage, id);
    const raw = storage.getItem(Life.DETACHED_OBS_STORAGE_KEY);
    const p = Life.persistDetachedObservations(storage, []);
    assert.equal(p.ok, false);
    assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
    const obs = Life.getDetachedObservation(storage, id);
    assert.equal(obs.staged, true);
    assert.equal(obs.stagingToken, st.stagingToken);
  });

  it("D03: commit success with null token → FAIL", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("d03");
    stageJournal(Life, storage, id);
    const c = Life.commitStagedDetachedOnNewChatSuccess(storage, {
      active: { clientRequestId: id, threadId: "thr_a", state: "RUNNING" },
      archivedThreadId: "thr_a",
      stagingToken: null,
      createdThreadId: "thr_b",
    });
    assert.equal(c.ok, false);
    assert.ok(Life.getDetachedObservation(storage, id)?.staged);
  });

  it("D04: commit success with wrong token → FAIL", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("d04");
    stageJournal(Life, storage, id);
    const c = Life.commitStagedDetachedOnNewChatSuccess(storage, {
      active: { clientRequestId: id, threadId: "thr_a", state: "RUNNING" },
      archivedThreadId: "thr_a",
      stagingToken: "stg_wrong_token_xxxx",
      createdThreadId: "thr_b",
    });
    assert.equal(c.ok, false);
    assert.ok(Life.getDetachedObservation(storage, id)?.staged);
  });

  it("D05: commit success with exact token/id/thread → PASS", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("d05");
    const st = stageJournal(Life, storage, id);
    // Repair-10: commit requires transitionAuth from applyNewChatHttpOutcome.
    const c = Life.applyNewChatHttpOutcome(storage, {
      res: { status: 200, ok: true },
      data: {
        ok: true,
        archivedThreadId: "thr_a",
        createdThreadId: "thr_b",
      },
      clientRequestId: id,
      stagingToken: st.stagingToken,
      active: { clientRequestId: id, threadId: "thr_a", state: "RUNNING" },
    });
    assert.equal(c.ok, true);
    assert.equal(c.outcome, Life.NEW_CHAT_OUTCOME_CONFIRMED_SUCCESS);
    const obs = Life.getDetachedObservation(storage, id);
    assert.equal(obs.staged, false);
    assert.equal(obs.threadId, "thr_a");
  });

  it("D06: fake definiteRejection boolean cannot delete stage", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("d06");
    const st = stageJournal(Life, storage, id);
    // Even if a caller passes definiteRejection, it must be ignored.
    const r = Life.reconcileStagedDetachedOnNewChatFailure(storage, {
      clientRequestId: id,
      stagingToken: st.stagingToken,
      definiteRejection: true,
    });
    assert.equal(r.removed, false);
    assert.ok(Life.getDetachedObservation(storage, id)?.staged);
  });

  it("D07: classified DEFINITE_REJECTION exact journal → legal rollback", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("d07");
    const st = stageJournal(Life, storage, id);
    const r = Life.applyNewChatHttpOutcome(storage, {
      res: { status: 409, ok: false },
      data: { errorCode: "CHAT_STALE_THREAD", retriable: false },
      clientRequestId: id,
      stagingToken: st.stagingToken,
      active: { clientRequestId: id, threadId: "thr_a", state: "RUNNING" },
    });
    assert.equal(r.outcome, Life.NEW_CHAT_OUTCOME_DEFINITE_REJECTION);
    assert.equal(r.removed, true);
    assert.equal(Life.getDetachedObservation(storage, id), null);
  });

  it("D08: UNKNOWN → journal retained", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("d08");
    const st = stageJournal(Life, storage, id);
    const r = Life.applyNewChatHttpOutcome(storage, {
      err: new Error("network"),
      clientRequestId: id,
      stagingToken: st.stagingToken,
      active: { clientRequestId: id, threadId: "thr_a", state: "RUNNING" },
    });
    assert.equal(r.outcome, Life.NEW_CHAT_OUTCOME_UNKNOWN);
    assert.equal(r.retained, true);
    assert.ok(Life.getDetachedObservation(storage, id)?.staged);
  });

  it("D09: fake caller terminal against stored RUNNING cannot delete", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("d09");
    seedDetachedRunning(Life, storage, id);
    const c = Life.clearDetachedAfterProvenTerminalStatus(storage, {
      clientRequestId: id,
      threadId: "thr_a",
      state: "COMPLETED",
    });
    assert.equal(c.ok, false);
    assert.equal(c.removed, false);
    assert.ok(Life.getDetachedObservation(storage, id));
    // With synthetic statusData claiming COMPLETED but no proof of match identity
    // still requires exact clientRequestId in statusData — wrong/missing fails.
    const c2 = Life.clearDetachedAfterProvenTerminalStatus(storage, {
      clientRequestId: id,
      threadId: "thr_a",
      state: "COMPLETED",
      statusData: { state: "COMPLETED" }, // missing clientRequestId
    });
    assert.equal(c2.ok, false);
    assert.ok(Life.getDetachedObservation(storage, id));
  });

  it("D10: requestId null → A PASS", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("d10");
    seedDetachedRunning(Life, storage, id, "thr_a", null);
    const up = Life.upsertDetachedObservation(storage, {
      clientRequestId: id,
      threadId: "thr_a",
      state: "RUNNING",
      requestId: reqId("a"),
    });
    assert.equal(up.ok, true);
    assert.equal(Life.getDetachedObservation(storage, id).requestId, reqId("a"));
  });

  it("D11: requestId A → A PASS", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("d11");
    const a = reqId("a");
    seedDetachedRunning(Life, storage, id, "thr_a", a);
    const up = Life.upsertDetachedObservation(storage, {
      clientRequestId: id,
      threadId: "thr_a",
      state: "RUNNING",
      requestId: a,
    });
    assert.equal(up.ok, true);
    assert.equal(Life.getDetachedObservation(storage, id).requestId, a);
  });

  it("D12: requestId A → B FAIL", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("d12");
    const a = reqId("a");
    seedDetachedRunning(Life, storage, id, "thr_a", a);
    const up = Life.upsertDetachedObservation(storage, {
      clientRequestId: id,
      threadId: "thr_a",
      state: "RUNNING",
      requestId: reqId("b"),
    });
    assert.equal(up.ok, false);
    assert.equal(up.reason, "request_id_rebind_conflict");
    assert.equal(Life.getDetachedObservation(storage, id).requestId, a);
  });

  it("D13: requestId A → null preserve A", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("d13");
    const a = reqId("a");
    seedDetachedRunning(Life, storage, id, "thr_a", a);
    const up = Life.upsertDetachedObservation(storage, {
      clientRequestId: id,
      threadId: "thr_a",
      state: "RUNNING",
      requestId: null,
    });
    assert.equal(up.ok, true);
    assert.equal(Life.getDetachedObservation(storage, id).requestId, a);
  });
});

// ---------------------------------------------------------------------------
// ACTIVE storage A01–A10
// ---------------------------------------------------------------------------
describe("Repair-9 A01–A10 ACTIVE store strict (generated browser)", () => {
  it("A01: malformed JSON → MALFORMED not EMPTY", () => {
    const { Life, storage } = loadBrowserLife();
    storage.setItem(Life.ACTIVE_REQ_STORAGE_KEY, "{bad");
    const s = Life.loadActiveRequestStrict(storage);
    assert.equal(s.health, Life.ACTIVE_HEALTH_MALFORMED);
    assert.notEqual(s.health, Life.ACTIVE_HEALTH_EMPTY);
  });

  it("A02: wrong root type → MALFORMED", () => {
    const { Life, storage } = loadBrowserLife();
    storage.setItem(Life.ACTIVE_REQ_STORAGE_KEY, "[]");
    const s = Life.loadActiveRequestStrict(storage);
    assert.equal(s.health, Life.ACTIVE_HEALTH_MALFORMED);
  });

  it("A03: invalid clientRequestId → MALFORMED", () => {
    const { Life, storage } = loadBrowserLife();
    storage.setItem(
      Life.ACTIVE_REQ_STORAGE_KEY,
      JSON.stringify({
        clientRequestId: "bad",
        threadId: "thr_a",
        state: "RUNNING",
      }),
    );
    const s = Life.loadActiveRequestStrict(storage);
    assert.equal(s.health, Life.ACTIVE_HEALTH_MALFORMED);
  });

  it("A04: missing thread provenance → integrity failure", () => {
    const { Life, storage } = loadBrowserLife();
    const p = Life.persistActiveRequest(storage, {
      clientRequestId: creq("a04"),
      state: "RUNNING",
    });
    assert.equal(p.ok, false);
    const s = Life.loadActiveRequestStrict(storage);
    assert.equal(s.health, Life.ACTIVE_HEALTH_EMPTY);
  });

  it("A05: invalid requestId → integrity failure", () => {
    const { Life, storage } = loadBrowserLife();
    const p = Life.persistActiveRequest(storage, {
      clientRequestId: creq("a05"),
      threadId: "thr_a",
      requestId: { toString: () => "req_x" },
      state: "RUNNING",
    });
    assert.equal(p.ok, false);
  });

  it("A06: generic {} cannot clear live identity", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("a06");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        threadId: "thr_a",
        state: "RUNNING",
      }).ok,
      true,
    );
    const raw = storage.getItem(Life.ACTIVE_REQ_STORAGE_KEY);
    const p = Life.persistActiveRequest(storage, {});
    assert.equal(p.ok, false);
    assert.equal(p.preserved, true);
    assert.equal(storage.getItem(Life.ACTIVE_REQ_STORAGE_KEY), raw);
  });

  it("A07: generic null cannot clear live identity", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("a07");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        threadId: "thr_a",
        state: "RUNNING",
      }).ok,
      true,
    );
    const raw = storage.getItem(Life.ACTIVE_REQ_STORAGE_KEY);
    const p = Life.persistActiveRequest(storage, null);
    assert.equal(p.ok, false);
    assert.equal(storage.getItem(Life.ACTIVE_REQ_STORAGE_KEY), raw);
  });

  it("A08: quota/write failure surfaced", () => {
    const { Life } = loadBrowserLife();
    const inner = memoryStorage();
    const storage = quotaFailStorage(inner);
    const p = Life.persistActiveRequest(storage, {
      clientRequestId: creq("a08"),
      threadId: "thr_a",
      state: "RUNNING",
    });
    assert.equal(p.ok, false);
    assert.ok(
      p.reason === "quota" || p.code === Life.CHAT_ACTIVE_OBS_STORAGE_FAILED,
    );
  });

  it("A09: storage unavailable surfaced", () => {
    const { Life } = loadBrowserLife();
    const s = Life.loadActiveRequestStrict(unavailableStorage());
    assert.equal(s.health, Life.ACTIVE_HEALTH_UNAVAILABLE);
    assert.equal(s.ok, false);
  });

  it("A10: legal active clear requires named transition reason", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("a10");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        threadId: "thr_a",
        state: "RUNNING",
      }).ok,
      true,
    );
    const bad = Life.clearActiveRequestObservation(storage, {});
    assert.equal(bad.ok, false);
    assert.ok(storage.getItem(Life.ACTIVE_REQ_STORAGE_KEY));
    // Repair-10: bare PROVEN_TERMINAL without statusData fails; named transfer clears.
    const bare = Life.clearActiveRequestObservation(storage, {
      reason: "PROVEN_TERMINAL",
    });
    assert.equal(bare.ok, false);
    const ok = Life.clearActiveRequestObservation(storage, {
      reason: "ACTIVE_TO_DETACHED_TRANSFER",
    });
    assert.equal(ok.ok, true);
    assert.equal(storage.getItem(Life.ACTIVE_REQ_STORAGE_KEY), null);
  });
});

// ---------------------------------------------------------------------------
// Cross-tab X01–X06
// ---------------------------------------------------------------------------
describe("Repair-9 X01–X06 cross-tab ACTIVE→DETACHED recovery", () => {
  it("X01: Tab1 RA/A + Tab2 A→B + Tab1 reload → RA detached A before active clears", () => {
    const tab1 = memoryStorage();
    const tab2 = memoryStorage();
    const id = creq("x01");
    const threadA = "thr_a_x01";
    const threadB = "thr_b_x01";

    // Tab1 ACTIVE RA/A
    const life1 = loadBrowserLife(tab1, threadA).Life;
    assert.equal(
      life1.persistActiveRequest(tab1, {
        clientRequestId: id,
        threadId: threadA,
        state: "RUNNING",
        requestId: reqId("x01"),
      }).ok,
      true,
    );

    // Tab2 New Chat staging + commit (shared server would archive A→B)
    const life2 = loadBrowserLife(tab2, threadA).Life;
    // Tab2 does not have RA — empty ACTIVE, New Chat with no detach needed.
    // Simulate server already moved to B; Tab1 reload sees B.
    const gate = life1.decideActiveResumeOnPageLoad({
      storage: tab1,
      currentActiveThreadId: threadB,
    });
    assert.equal(gate.action, "suppress_cross_thread");
    const promoted = life1.promoteCrossThreadActiveToDetached(tab1, {
      persisted: life1.loadPersistedActiveRequest(tab1),
      currentActiveThreadId: threadB,
    });
    assert.equal(promoted.ok, true);
    assert.equal(promoted.promoted, true);
    assert.equal(promoted.activeCleared, true);
    const det = life1.getDetachedObservation(tab1, id);
    assert.ok(det);
    assert.equal(det.threadId, threadA);
    assert.equal(det.clientRequestId, id);
    assert.equal(det.requestId, reqId("x01"));
    assert.equal(det.state, "RUNNING");
    assert.equal(
      life1.loadActiveRequestStrict(tab1).health,
      life1.ACTIVE_HEALTH_EMPTY,
    );
    void life2;
  });

  it("X02: detached store full during X01 → RA retained; no B contamination", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("x02");
    const threadA = "thr_a";
    const threadB = "thr_b";
    // Fill detached to capacity
    const fill = [];
    for (let i = 0; i < Life.DETACHED_OBS_MAX; i++) {
      fill.push({
        clientRequestId: creq(`f${i}`),
        threadId: "thr_fill",
        state: "RUNNING",
        staged: false,
        stagingToken: null,
        requestId: null,
        pollingStopped: false,
        updatedAt: null,
      });
    }
    assert.equal(Life.persistDetachedObservations(storage, fill).ok, true);
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        threadId: threadA,
        state: "RUNNING",
      }).ok,
      true,
    );
    const rawActive = storage.getItem(Life.ACTIVE_REQ_STORAGE_KEY);
    const promoted = Life.promoteCrossThreadActiveToDetached(storage, {
      persisted: Life.loadPersistedActiveRequest(storage),
      currentActiveThreadId: threadB,
    });
    assert.equal(promoted.ok, false);
    assert.equal(promoted.retainActive, true);
    assert.equal(storage.getItem(Life.ACTIVE_REQ_STORAGE_KEY), rawActive);
    assert.equal(Life.getDetachedObservation(storage, id), null);
  });

  it("X03: detached store corrupt during X01 → RA retained; fail closed", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("x03");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        threadId: "thr_a",
        state: "RUNNING",
      }).ok,
      true,
    );
    storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, "{bad");
    const rawActive = storage.getItem(Life.ACTIVE_REQ_STORAGE_KEY);
    const promoted = Life.promoteCrossThreadActiveToDetached(storage, {
      persisted: Life.loadPersistedActiveRequest(storage),
      currentActiveThreadId: "thr_b",
    });
    assert.equal(promoted.ok, false);
    assert.equal(promoted.retainActive, true);
    assert.equal(storage.getItem(Life.ACTIVE_REQ_STORAGE_KEY), rawActive);
    assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), "{bad");
  });

  it("X04: storage unavailable during X01 → RA identity retained; fail closed", () => {
    const { Life } = loadBrowserLife();
    const storage = unavailableStorage();
    const promoted = Life.promoteCrossThreadActiveToDetached(storage, {
      persisted: {
        clientRequestId: creq("x04"),
        threadId: "thr_a",
        state: "RUNNING",
      },
      currentActiveThreadId: "thr_b",
    });
    assert.equal(promoted.ok, false);
    assert.equal(promoted.retainActive, true);
  });

  it("X05: after successful X01, B Send mints RB != RA", () => {
    const { Life, storage } = loadBrowserLife(memoryStorage(), "thr_b");
    const ra = creq("x05a");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: ra,
        threadId: "thr_a",
        state: "RUNNING",
      }).ok,
      true,
    );
    assert.equal(
      Life.promoteCrossThreadActiveToDetached(storage, {
        persisted: Life.loadPersistedActiveRequest(storage),
        currentActiveThreadId: "thr_b",
      }).ok,
      true,
    );
    const rb = creq("x05b");
    assert.notEqual(rb, ra);
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: rb,
        threadId: "thr_b",
        state: "QUEUED",
      }).ok,
      true,
    );
    assert.equal(Life.loadPersistedActiveRequest(storage).clientRequestId, rb);
    assert.equal(Life.getDetachedObservation(storage, ra).threadId, "thr_a");
  });

  it("X06: RA terminal status never renders bubble into B (UI decision)", () => {
    const { Life, storage } = loadBrowserLife();
    const ra = creq("x06");
    seedDetachedRunning(Life, storage, ra, "thr_a");
    const ui = Life.decideDetachedObservationUi({
      observation: Life.getDetachedObservation(storage, ra),
      statusData: {
        clientRequestId: ra,
        requestId: reqId("x06"),
        threadId: "thr_a",
        state: "COMPLETED",
        reply: { content: "secret-from-A" },
      },
      activeThreadId: "thr_b",
    });
    assert.equal(ui.appendBubbleToActive, false);
    const applied = Life.applyVerifiedStatusObservation(storage, {
      observation: Life.getDetachedObservation(storage, ra),
      statusData: {
        clientRequestId: ra,
        requestId: reqId("x06"),
        threadId: "thr_a",
        state: "COMPLETED",
      },
    });
    assert.equal(applied.ok, true);
    const left = Life.getDetachedObservation(storage, ra);
    if (left) assert.equal(left.threadId, "thr_a");
  });
});

// ---------------------------------------------------------------------------
// Lifecycle dependency L01–L05
// ---------------------------------------------------------------------------
describe("Repair-9 L01–L05 lifecycle capability fail-closed", () => {
  function bootUxWithLife(lifeFactory) {
    const storage = memoryStorage();
    storage.setItem("rick.cc.chatSessionOpenDiag.v1", "1");
    let newChatFetch = 0;
    let chatFetch = 0;
    const listeners = { formSubmit: null, newChatClick: null };
    function el(extra) {
      return {
        hidden: false,
        disabled: false,
        value: "",
        textContent: "",
        className: "",
        style: {},
        children: [],
        attributes: Object.create(null),
        getAttribute(name) {
          return Object.prototype.hasOwnProperty.call(this.attributes, name)
            ? this.attributes[name]
            : null;
        },
        setAttribute(name, value) {
          this.attributes[name] = String(value);
        },
        removeAttribute(name) {
          delete this.attributes[name];
        },
        appendChild(c) {
          this.children.push(c);
          return c;
        },
        querySelectorAll() {
          return [];
        },
        querySelector() {
          return null;
        },
        addEventListener() {},
        focus() {},
        scrollTop: 0,
        scrollHeight: 100,
        clientHeight: 100,
        ...extra,
      };
    }
    const form = el({
      id: "rick-chat-form",
      attributes: {
        "data-rick-chat-async": "1",
        "data-rick-chat-endpoint": "/api/chat",
        "data-rick-chat-new": "/api/chat/new",
        "data-rick-chat-session-open": "/api/chat/session-open",
        "data-rick-chat-obs-scope": "legacy",
        "data-active-thread-id": "thr_b",
      },
      addEventListener(type, fn) {
        if (type === "submit") listeners.formSubmit = fn;
      },
    });
    const thread = el({
      id: "chat-thread",
      getAttribute(name) {
        if (name === "data-active-thread-id") return "thr_b";
        return null;
      },
    });
    const newChatBtn = {
      addEventListener(type, fn) {
        if (type === "click") listeners.newChatClick = fn;
      },
      click() {
        if (listeners.newChatClick)
          listeners.newChatClick({ preventDefault() {} });
      },
    };
    const document = {
      getElementById(id) {
        return (
          {
            "rick-chat-form": form,
            "chat-thread": thread,
            "chat-input": el({ id: "chat-input", value: "hi" }),
            "rick-chat-csrf": el({ id: "rick-chat-csrf", value: "csrf" }),
            "chat-send-btn": el({ id: "chat-send-btn" }),
            "chat-working": el({ id: "chat-working", hidden: true }),
            "chat-working-text": el({ id: "chat-working-text" }),
            "chat-composer-status": el({
              id: "chat-composer-status",
              hidden: true,
            }),
          }[id] || null
        );
      },
      querySelector() {
        return thread;
      },
      querySelectorAll(sel) {
        if (sel === "[data-rick-chat-new]" || sel === "button[data-rick-chat-new]") return [newChatBtn];
        return [];
      },
      createElement() {
        return el({});
      },
    };
    const root = {
      sessionStorage: storage,
      document,
      console,
      performance: { now: () => Date.now() },
      AbortController: class {
        constructor() {
          this.signal = {};
        }
        abort() {}
      },
      setTimeout,
      clearTimeout,
      fetch(url) {
        if (String(url).includes("/api/chat/new")) {
          newChatFetch += 1;
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              archivedThreadId: "thr_a",
              createdThreadId: "thr_c",
            }),
          });
        }
        if (String(url).includes("/api/chat")) {
          chatFetch += 1;
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({ ok: true }),
          });
        }
        return Promise.reject(new Error("unexpected"));
      },
      window: null,
      globalThis: null,
    };
    root.window = root;
    root.globalThis = root;
    root.window.location = { reload() {}, href: "/chat" };
    const ctx = vm.createContext(root);
    lifeFactory(ctx, root);
    vm.runInContext(
      fs.readFileSync(path.join(PUBLIC, "rick-chat-ux.js"), "utf8"),
      ctx,
    );
    return {
      form,
      listeners,
      newChatBtn,
      get newChatFetch() {
        return newChatFetch;
      },
      get chatFetch() {
        return chatFetch;
      },
      asyncAttr: form.getAttribute("data-rick-chat-async"),
    };
  }

  it("L01: Life undefined → no unsafe async New Chat; async disabled", () => {
    const h = bootUxWithLife(() => {
      /* leave RickChatUxLifecycle undefined */
    });
    assert.equal(h.asyncAttr, null);
    assert.equal(h.listeners.newChatClick, null);
    assert.equal(h.listeners.formSubmit, null);
    h.newChatBtn.click();
    assert.equal(h.newChatFetch, 0);
  });

  it("L02: Life={} → no unsafe async New Chat", () => {
    const h = bootUxWithLife((ctx, root) => {
      root.RickChatUxLifecycle = {};
    });
    assert.equal(h.asyncAttr, null);
    assert.equal(h.listeners.newChatClick, null);
    h.newChatBtn.click();
    assert.equal(h.newChatFetch, 0);
  });

  it("L03: wrong API version → fail closed", () => {
    const h = bootUxWithLife((ctx) => {
      vm.runInContext(
        fs.readFileSync(path.join(PUBLIC, "rick-chat-ux-lifecycle.js"), "utf8"),
        ctx,
      );
      ctx.RickChatUxLifecycle.RICK_CHAT_LIFECYCLE_API_VERSION = 8;
    });
    assert.equal(h.asyncAttr, null);
    assert.equal(h.listeners.newChatClick, null);
    h.newChatBtn.click();
    assert.equal(h.newChatFetch, 0);
  });

  it("L04: required method missing → fail closed", () => {
    const h = bootUxWithLife((ctx) => {
      vm.runInContext(
        fs.readFileSync(path.join(PUBLIC, "rick-chat-ux-lifecycle.js"), "utf8"),
        ctx,
      );
      ctx.RickChatUxLifecycle.applyNewChatHttpOutcome = undefined;
    });
    assert.equal(h.asyncAttr, null);
    h.newChatBtn.click();
    assert.equal(h.newChatFetch, 0);
  });

  it("L05: lifecycle script exception → no unsafe mutation", () => {
    const h = bootUxWithLife((ctx) => {
      try {
        vm.runInContext("throw new Error('lifecycle boom');", ctx);
      } catch {
        /* script failed before exposing global */
      }
    });
    assert.equal(h.asyncAttr, null);
    assert.equal(h.listeners.newChatClick, null);
    h.newChatBtn.click();
    assert.equal(h.newChatFetch, 0);
  });
});

// ---------------------------------------------------------------------------
// Status identity S01–S08
// ---------------------------------------------------------------------------
describe("Repair-9 S01–S08 status identity binding", () => {
  it("S01: correct client id / null→known request id accepted", () => {
    const { Life } = loadBrowserLife();
    const id = creq("s01");
    const v = Life.verifyStatusObservationIdentity(
      { clientRequestId: id, requestId: null, threadId: "thr_a" },
      {
        clientRequestId: id,
        requestId: reqId("s01"),
        threadId: "thr_a",
        state: "RUNNING",
      },
    );
    assert.equal(v.ok, true);
    assert.equal(v.bindRequestId, reqId("s01"));
  });

  it("S02: missing clientRequestId → fail closed", () => {
    const { Life } = loadBrowserLife();
    const v = Life.verifyStatusObservationIdentity(
      { clientRequestId: creq("s02"), requestId: null, threadId: "thr_a" },
      { requestId: reqId("s02"), state: "RUNNING" },
    );
    assert.equal(v.ok, false);
    assert.equal(v.reason, "missing_client_request_id");
  });

  it("S03: wrong clientRequestId → fail closed", () => {
    const { Life } = loadBrowserLife();
    const v = Life.verifyStatusObservationIdentity(
      { clientRequestId: creq("s03a"), requestId: null, threadId: "thr_a" },
      {
        clientRequestId: creq("s03b"),
        requestId: reqId("s03"),
        state: "RUNNING",
      },
    );
    assert.equal(v.ok, false);
  });

  it("S04: known requestId A, response B → fail closed", () => {
    const { Life } = loadBrowserLife();
    const id = creq("s04");
    const v = Life.verifyStatusObservationIdentity(
      { clientRequestId: id, requestId: reqId("a"), threadId: "thr_a" },
      {
        clientRequestId: id,
        requestId: reqId("b"),
        threadId: "thr_a",
        state: "RUNNING",
      },
    );
    assert.equal(v.ok, false);
    assert.equal(v.reason, "request_id_mismatch");
  });

  it("S05: active status mismatch cannot clear RB", () => {
    const { Life, storage } = loadBrowserLife();
    const rb = creq("s05");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: rb,
        threadId: "thr_b",
        state: "RUNNING",
        requestId: reqId("rb"),
      }).ok,
      true,
    );
    const v = Life.verifyStatusObservationIdentity(
      {
        clientRequestId: rb,
        requestId: reqId("rb"),
        threadId: "thr_b",
      },
      {
        clientRequestId: creq("other"),
        requestId: reqId("rb"),
        state: "COMPLETED",
      },
    );
    assert.equal(v.ok, false);
    assert.ok(Life.loadPersistedActiveRequest(storage));
  });

  it("S06: detached status mismatch cannot rebind RA", () => {
    const { Life, storage } = loadBrowserLife();
    const ra = creq("s06");
    seedDetachedRunning(Life, storage, ra, "thr_a", reqId("ra"));
    const applied = Life.applyVerifiedStatusObservation(storage, {
      observation: Life.getDetachedObservation(storage, ra),
      statusData: {
        clientRequestId: ra,
        requestId: reqId("other"),
        threadId: "thr_a",
        state: "RUNNING",
      },
    });
    assert.equal(applied.ok, false);
    assert.equal(Life.getDetachedObservation(storage, ra).requestId, reqId("ra"));
  });

  it("S07: malformed terminal payload cannot delete observation", () => {
    const { Life, storage } = loadBrowserLife();
    const ra = creq("s07");
    seedDetachedRunning(Life, storage, ra);
    const applied = Life.applyVerifiedStatusObservation(storage, {
      observation: Life.getDetachedObservation(storage, ra),
      statusData: { state: "COMPLETED" },
    });
    assert.equal(applied.ok, false);
    assert.equal(applied.removed, false);
    assert.ok(Life.getDetachedObservation(storage, ra));
  });

  it("S08: server successful GET status always emits required identity", () => {
    const row = {
      request_id: reqId("s08"),
      client_request_id: creq("s08"),
      thread_id: "thr_a",
      state: "RUNNING",
      route_kind: null,
      route_class: null,
      retry_class: null,
      attempt_count: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      terminal_at: null,
      last_error_code: null,
      last_error: null,
      user_message_id: null,
      assistant_message_id: null,
      lact_request_id: null,
    };
    const body = serializeChatRequestStatus(row);
    assert.equal(typeof body.clientRequestId, "string");
    assert.equal(typeof body.requestId, "string");
    assert.equal(typeof body.threadId, "string");
    assert.equal(typeof body.state, "string");
    const { Life } = loadBrowserLife();
    const v = Life.verifyStatusObservationIdentity(
      {
        clientRequestId: body.clientRequestId,
        requestId: null,
        threadId: body.threadId,
      },
      body,
    );
    assert.equal(v.ok, true);
  });
});

// ---------------------------------------------------------------------------
// Server thread recovery T01–T10
// ---------------------------------------------------------------------------
describe("Repair-9 T01–T10 server thread recovery / mutator surface", () => {
  let DATA_DIR;
  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r9-t-"));
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    delete process.env.OLLAMA_API_KEY;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  });

  it("T01: valid pointer + one ACTIVE USER → no mutation", () => {
    const active = resolveActiveUserThread();
    const auditsBefore = countAudits("CHAT_THREAD_ARCHIVED");
    const again = resolveActiveUserThread();
    assert.equal(again.thread_id, active.thread_id);
    assert.equal(countAudits("CHAT_THREAD_ARCHIVED"), auditsBefore);
  });

  it("T02: valid pointer + second stray ACTIVE → audited explicit recovery", () => {
    const active = resolveActiveUserThread();
    const strayId = thr("stray");
    forceInsertActiveUser(strayId);
    const auditsBefore = countAudits("CHAT_THREAD_ARCHIVED");
    const again = resolveActiveUserThread();
    assert.equal(again.thread_id, active.thread_id);
    assert.ok(countAudits("CHAT_THREAD_ARCHIVED") > auditsBefore);
    const stray = getChatThreadById(strayId);
    assert.equal(stray.status, THREAD_STATUS_ARCHIVED);
  });

  it("T03: stale pointer to ARCHIVED → deterministic recovery + evidence", () => {
    const active = resolveActiveUserThread();
    archiveUserThread(active.thread_id, "TEST_STALE", LEGACY_TENANT_BIND_KEY);
    // setActiveUserPointer refuses ARCHIVED — force pointer stale via SQL
    getDbInternal()
      .prepare(
        `UPDATE chat_active_pointers SET thread_id = ? WHERE tenant_bind_key = ?`,
      )
      .run(active.thread_id, LEGACY_TENANT_BIND_KEY);
    const auditsBefore = countAudits("CHAT_ACTIVE_SET");
    const recovered = resolveActiveUserThread();
    assert.notEqual(recovered.thread_id, active.thread_id);
    assert.equal(recovered.status, THREAD_STATUS_ACTIVE);
    assert.ok(countAudits("CHAT_ACTIVE_SET") >= auditsBefore);
  });

  it("T04: pointer to OPS → recover without OPS becoming USER target", () => {
    const ops = resolveOrCreateOpsThread();
    getDbInternal()
      .prepare(
        `UPDATE chat_active_pointers SET thread_id = ? WHERE tenant_bind_key = ?`,
      )
      .run(ops.thread_id, LEGACY_TENANT_BIND_KEY);
    const recovered = resolveActiveUserThread();
    assert.notEqual(recovered.thread_id, OPS_THREAD_ID);
    assert.notEqual(recovered.thread_id, ops.thread_id);
    assert.equal(recovered.thread_kind, THREAD_KIND_USER);
    assert.equal(getChatThreadById(ops.thread_id).thread_kind, THREAD_KIND_OPS);
  });

  it("T05: missing pointer + one valid ACTIVE → deterministic recovery + evidence", () => {
    resolveActiveUserThread();
    getDbInternal()
      .prepare(`DELETE FROM chat_active_pointers WHERE tenant_bind_key = ?`)
      .run(LEGACY_TENANT_BIND_KEY);
    const auditsBefore = countAudits("CHAT_ACTIVE_SET");
    const recovered = resolveActiveUserThread();
    assert.equal(recovered.status, THREAD_STATUS_ACTIVE);
    assert.equal(recovered.thread_kind, THREAD_KIND_USER);
    assert.ok(getActiveUserPointer(LEGACY_TENANT_BIND_KEY)?.thread_id);
    assert.ok(countAudits("CHAT_ACTIVE_SET") > auditsBefore);
  });

  it("T06: missing pointer + multiple ACTIVES → no silent unaudited archival", () => {
    resolveActiveUserThread();
    forceInsertActiveUser(thr("m1"));
    forceInsertActiveUser(thr("m2"));
    getDbInternal()
      .prepare(`DELETE FROM chat_active_pointers WHERE tenant_bind_key = ?`)
      .run(LEGACY_TENANT_BIND_KEY);
    const auditsBefore = countAudits("CHAT_THREAD_ARCHIVED");
    const recovered = resolveActiveUserThread();
    assert.equal(recovered.status, THREAD_STATUS_ACTIVE);
    // Strays healed with CHAT_THREAD_ARCHIVED evidence (OPTION A)
    assert.ok(countAudits("CHAT_THREAD_ARCHIVED") > auditsBefore);
    const actives = getDbInternal()
      .prepare(
        `SELECT COUNT(*) AS n FROM chat_threads
         WHERE tenant_bind_key = ? AND thread_kind = ? AND status = ?`,
      )
      .get(
        LEGACY_TENANT_BIND_KEY,
        THREAD_KIND_USER,
        THREAD_STATUS_ACTIVE,
      ).n;
    assert.equal(actives, 1);
  });

  it("T07: exported mutator cannot reactivate ARCHIVED", () => {
    const active = resolveActiveUserThread();
    const archived = archiveUserThread(
      active.thread_id,
      "TEST",
      LEGACY_TENANT_BIND_KEY,
    );
    assert.equal(archived.status, THREAD_STATUS_ARCHIVED);
    assert.throws(
      () => setActiveUserPointer(LEGACY_TENANT_BIND_KEY, archived.thread_id),
      (e) => e.code === CHAT_THREAD_ARCHIVED_READONLY,
    );
  });

  it("T08: createUserThread alone can mint ACTIVE but performNewChat keeps one pointer", () => {
    const before = resolveActiveUserThread();
    insertChatMessage(before.thread_id, "user", "seed-for-new-chat");
    // Documented risk: createUserThread mints ACTIVE — callers must txn+pointer.
    // performNewChat remains the safe public path.
    const result = performNewChat({
      userFacingNewChat: true,
      expectedThreadId: before.thread_id,
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
    });
    assert.equal(result.noop, false);
    assert.ok(result.createdThreadId);
    const ptr = getActiveUserPointer(LEGACY_TENANT_BIND_KEY);
    assert.equal(ptr.thread_id, result.createdThreadId);
    const actives = getDbInternal()
      .prepare(
        `SELECT COUNT(*) AS n FROM chat_threads
         WHERE tenant_bind_key = ? AND thread_kind = ? AND status = ?`,
      )
      .get(
        LEGACY_TENANT_BIND_KEY,
        THREAD_KIND_USER,
        THREAD_STATUS_ACTIVE,
      ).n;
    assert.equal(actives, 1);
  });

  it("T09: restart after recovery → same pointer/invariants", () => {
    const a = resolveActiveUserThread();
    forceInsertActiveUser(thr("r9"));
    resolveActiveUserThread();
    closeDb();
    runMigrations();
    const b = resolveActiveUserThread();
    assert.equal(b.status, THREAD_STATUS_ACTIVE);
    assert.equal(b.thread_kind, THREAD_KIND_USER);
    const actives = getDbInternal()
      .prepare(
        `SELECT COUNT(*) AS n FROM chat_threads
         WHERE tenant_bind_key = ? AND thread_kind = ? AND status = ?`,
      )
      .get(
        LEGACY_TENANT_BIND_KEY,
        THREAD_KIND_USER,
        THREAD_STATUS_ACTIVE,
      ).n;
    assert.equal(actives, 1);
    void a;
  });

  it("T10: migration restart → one authoritative USER active; OPS isolated", () => {
    const user = resolveActiveUserThread();
    const ops = resolveOrCreateOpsThread();
    closeDb();
    runMigrations();
    const user2 = resolveActiveUserThread();
    const ops2 = resolveOrCreateOpsThread();
    assert.equal(user2.thread_kind, THREAD_KIND_USER);
    assert.equal(ops2.thread_kind, THREAD_KIND_OPS);
    assert.notEqual(user2.thread_id, ops2.thread_id);
    assert.equal(getActiveUserPointer(LEGACY_TENANT_BIND_KEY).thread_id, user2.thread_id);
    void user;
    void ops;
  });
});

// ---------------------------------------------------------------------------
// Actual UX behavioral: capability + cross-tab page load
// ---------------------------------------------------------------------------
describe("Repair-9 actual public UX behavioral", () => {
  it("UX page-load cross-tab promote uses generated Life (no RA on B)", async () => {
    const storage = memoryStorage();
    const ra = creq("ux1");
    // Pre-seed ACTIVE RA/A before UX boot with current thread B
    const pre = loadBrowserLife(storage, "thr_a");
    assert.equal(
      pre.Life.persistActiveRequest(storage, {
        clientRequestId: ra,
        threadId: "thr_a",
        state: "RUNNING",
        requestId: reqId("ux1"),
      }).ok,
      true,
    );
    const h = loadPublicRickChatLifecycle({
      storage,
      activeThreadId: "thr_b",
      loadUx: true,
      fetchImpl: async (url) => {
        if (String(url).includes("/api/chat/request/")) {
          // Terminal so detached poll clears and does not pin the process open.
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              clientRequestId: ra,
              requestId: reqId("ux1"),
              threadId: "thr_a",
              state: "COMPLETED",
              reply: { content: "from-thread-A-only" },
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      },
    });
    // Allow microtasks for resume + first detached poll
    await new Promise((r) => setTimeout(r, 50));
    const active = h.Life.loadActiveRequestStrict(storage);
    assert.equal(active.health, h.Life.ACTIVE_HEALTH_EMPTY);
    // No bubble from A into B
    assert.equal(
      h.bubbles.filter((b) => /from-thread-A-only/.test(b.textContent || ""))
        .length,
      0,
    );
    // Detached either still on A or cleared after terminal — never rebound to B
    const det = h.Life.getDetachedObservation(storage, ra);
    if (det) assert.equal(det.threadId, "thr_a");
  });

  it("assertLifecycleCapabilities rejects partial Life", () => {
    const { Life } = loadBrowserLife();
    assert.equal(Life.assertLifecycleCapabilities(null).ok, false);
    assert.equal(Life.assertLifecycleCapabilities({}).ok, false);
    assert.equal(
      Life.assertLifecycleCapabilities({
        ...Life,
        RICK_CHAT_LIFECYCLE_API_VERSION: 1,
      }).ok,
      false,
    );
    assert.equal(Life.assertLifecycleCapabilities(Life).ok, true);
    assert.equal(Life.RICK_CHAT_LIFECYCLE_API_VERSION, 12);
  });
});

// ---------------------------------------------------------------------------
// Freshness + architecture walls + Node/browser independence
// ---------------------------------------------------------------------------
describe("Repair-9 freshness / walls / independence", () => {
  it("GENERATED_BROWSER_CURRENT=PASS", () => {
    const r = spawnSync(process.execPath, [GENERATOR, "--check"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });

  it("no R4–R10 override scripts", () => {
    const layout = fs.readFileSync(path.join(ROOT, "lib/layout.js"), "utf8");
    assert.match(layout, /rick-chat-ux-lifecycle\.js/);
    assert.doesNotMatch(layout, /rick-chat-ux-lifecycle-r(?:[4-9]|10)\.js/);
    for (const n of [4, 5, 6, 7, 8, 9, 10]) {
      assert.equal(
        fs.existsSync(path.join(PUBLIC, `rick-chat-ux-lifecycle-r${n}.js`)),
        false,
      );
    }
  });

  it("Node and browser independently refuse persist([]) over RUNNING", () => {
    const id = creq("par");
    const nodeStore = memoryStorage();
    seedDetachedRunning(Lib, nodeStore, id);
    assert.equal(Lib.persistDetachedObservations(nodeStore, []).ok, false);
    const { Life, storage } = loadBrowserLife();
    seedDetachedRunning(Life, storage, id);
    assert.equal(Life.persistDetachedObservations(storage, []).ok, false);
  });

  it("authority walls unchanged", () => {
    assert.equal(CHAT_THREAD_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(CHAT_THREAD_WALLS.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
  });

  it("private allowClearStagedJournal not on browser global", () => {
    const { Life } = loadBrowserLife();
    assert.equal(typeof Life.persistDetachedObservationsInternal, "undefined");
  });

  it("POST-01: non-empty persist cannot drop staged journal", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("p01");
    stageJournal(Life, storage, id);
    const raw = storage.getItem(Life.DETACHED_OBS_STORAGE_KEY);
    const p = Life.persistDetachedObservations(storage, [
      {
        clientRequestId: creq("other"),
        threadId: "thr_x",
        state: "COMPLETED",
        staged: false,
        stagingToken: null,
        requestId: null,
        pollingStopped: true,
        updatedAt: null,
      },
    ]);
    assert.equal(p.ok, false);
    assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
  });

  it("POST-02: non-empty persist cannot drop RUNNING neighbor", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("p02");
    seedDetachedRunning(Life, storage, id);
    const raw = storage.getItem(Life.DETACHED_OBS_STORAGE_KEY);
    const p = Life.persistDetachedObservations(storage, [
      {
        clientRequestId: creq("term"),
        threadId: "thr_x",
        state: "COMPLETED",
        staged: false,
        stagingToken: null,
        requestId: null,
        pollingStopped: true,
        updatedAt: null,
      },
    ]);
    assert.equal(p.ok, false);
    assert.equal(p.reason, "refuse_drop_nonterminal");
    assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
  });

  it("POST-03: applyNewChatSuccess without archivedThreadId retains ACTIVE", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("p03");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        threadId: "thr_a",
        state: "RUNNING",
      }).ok,
      true,
    );
    const applied = Life.applyNewChatSuccessToClientStorage(storage, {
      active: Life.loadPersistedActiveRequest(storage),
      archivedThreadId: null,
      createdThreadId: "thr_b",
    });
    assert.equal(applied.ok, false);
    assert.equal(applied.retainActive, true);
    assert.equal(Life.loadPersistedActiveRequest(storage).clientRequestId, id);
  });

  it("POST-04: bare clearPersistedActiveRequest requires reason", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("p04");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        threadId: "thr_a",
        state: "RUNNING",
      }).ok,
      true,
    );
    const bad = Life.clearPersistedActiveRequest(storage);
    assert.equal(bad.ok, false);
    assert.ok(Life.loadPersistedActiveRequest(storage));
    const bare = Life.clearPersistedActiveRequest(storage, {
      reason: "PROVEN_TERMINAL",
    });
    assert.equal(bare.ok, false);
    const ok = Life.clearPersistedActiveRequest(storage, {
      reason: "ACTIVE_TO_DETACHED_TRANSFER",
    });
    assert.equal(ok.ok, true);
  });
});
