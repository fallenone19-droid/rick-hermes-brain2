/**
 * Roadmap #10 Slice-1 Repair-10 — adversarial mutation-authority suite (PR #374).
 *
 * MINIMUM matrices: M01–M10, H01–H06, L01..Ln, T01–T10, B01–B07, I01–I03.
 * Executes ACTUAL generated public/rick-chat-ux-lifecycle.js (+ UX where needed).
 * Node Lib for Node-only writers; browser Life where exported.
 * PARITY != CORRECTNESS. MERGED=NO. No R4–R10 override chain. No Slice-2 / #11.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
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
  CHAT_THREAD_TENANT_MISMATCH,
  CHAT_THREAD_STATUS_INVALID,
  CHAT_THREAD_CREATE_CONTEXT_REQUIRED,
  CHAT_IDENTITY_TYPE_INVALID,
  OPS_THREAD_ID,
  performNewChat,
  resolveActiveUserThread,
  resolveOrCreateOpsThread,
  getActiveUserPointer,
  getChatThreadById,
  archiveUserThread,
  createUserThread,
  setActiveUserPointer,
  assertThreadWritable,
  opsThreadIdForBind,
  requireStringIdentity,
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

const BROWSER_FORBIDDEN = [
  "persistDetachedObservations",
  "upsertDetachedObservation",
  "removeDetachedObservation",
  "commitStagedDetachedOnNewChatSuccess",
  "reconcileStagedDetachedOnNewChatFailure",
  "applyNewChatSuccessToClientStorage",
  "clearPersistedActiveRequest",
];

function creq(tag) {
  return (`creq_r10_${tag}_abcdefghijklmnop`).slice(0, 24);
}

function reqId(tag) {
  return (`creq_srv_${tag}_abcdefghij`).slice(0, 20);
}

function thr(tag) {
  return `cc_thr_${tag}_r10`;
}

function loadBrowserLife(storage, activeThreadId = "thr_a") {
  return loadPublicRickChatLifecycle({
    loadUx: false,
    storage: storage || memoryStorage(),
    activeThreadId,
    // Assert real browser allowlist — no Node-only writer attachment.
    attachNodeWriters: false,
  });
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

function seedDetachedRunning(storage, id, threadId = "thr_a", requestId = null) {
  assert.equal(
    Lib.persistDetachedObservations(storage, [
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

function forceStatus(threadId, status) {
  getDbInternal()
    .prepare(`UPDATE chat_threads SET status = ? WHERE thread_id = ?`)
    .run(status, threadId);
}

function requiredLifecycleMethods(Life) {
  // Derive from assertLifecycleCapabilities required list by probing each
  // browser export that is a function and used by the capability gate.
  const names = [];
  const apiVersion = Life.RICK_CHAT_LIFECYCLE_API_VERSION;
  for (const name of Life.RICK_CHAT_LIFECYCLE_BROWSER_EXPORTS) {
    if (typeof Life[name] === "function") {
      // Only methods the capability gate requires (UX-used).
      const clone = { ...Life };
      delete clone[name];
      clone.RICK_CHAT_LIFECYCLE_API_VERSION = apiVersion;
      const probe = Life.assertLifecycleCapabilities(clone);
      if (!probe.ok && probe.reason === "missing_method" && probe.method === name) {
        names.push(name);
      }
    }
  }
  return names;
}

function bootUxWithLife(lifeFactory) {
  const storage = memoryStorage();
  storage.setItem("rick.cc.chatSessionOpenDiag.v1", "1");
  let newChatFetch = 0;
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
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      });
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
    asyncAttr: form.getAttribute("data-rick-chat-async"),
  };
}

// ---------------------------------------------------------------------------
// M01–M10 mutation authority
// ---------------------------------------------------------------------------
describe("Repair-10 M01–M10 mutation authority", () => {
  it("M01: persist cannot rebind retained live identity (Node Lib)", () => {
    const storage = memoryStorage();
    const id = creq("m01");
    seedDetachedRunning(storage, id, "thr_a", reqId("a"));
    const raw = storage.getItem(Lib.DETACHED_OBS_STORAGE_KEY);
    const p = Lib.persistDetachedObservations(storage, [
      {
        clientRequestId: id,
        threadId: "thr_b",
        state: "COMPLETED",
        staged: false,
        stagingToken: null,
        requestId: reqId("b"),
        pollingStopped: true,
        updatedAt: null,
      },
    ]);
    assert.equal(p.ok, false);
    assert.match(p.reason, /refuse_rebind_|refuse_terminalize_/);
    assert.equal(storage.getItem(Lib.DETACHED_OBS_STORAGE_KEY), raw);
  });

  it("M02: upsert cannot fake terminal without verified-status path (Node Lib)", () => {
    const storage = memoryStorage();
    const id = creq("m02");
    seedDetachedRunning(storage, id);
    const up = Lib.upsertDetachedObservation(storage, {
      clientRequestId: id,
      threadId: "thr_a",
      state: "COMPLETED",
    });
    assert.equal(up.ok, false);
    assert.equal(up.reason, "terminalize_requires_verified_status");
    assert.equal(Lib.getDetachedObservation(storage, id).state, "RUNNING");
  });

  it("M03: upsert cannot introduce staged journal outside stage API (Node Lib)", () => {
    const storage = memoryStorage();
    const id = creq("m03");
    const up = Lib.upsertDetachedObservation(storage, {
      clientRequestId: id,
      threadId: "thr_a",
      state: "RUNNING",
      staged: true,
      stagingToken: "stg_m03_token_xxxx",
    });
    assert.equal(up.ok, false);
    assert.equal(up.reason, "stage_journal_requires_stage_api");
    assert.equal(Lib.getDetachedObservation(storage, id), null);
  });

  it("M04: removeDetachedObservation refuses RUNNING (Node Lib)", () => {
    const storage = memoryStorage();
    const id = creq("m04");
    seedDetachedRunning(storage, id);
    const rem = Lib.removeDetachedObservation(storage, id);
    assert.equal(rem.ok, false);
    assert.ok(Lib.getDetachedObservation(storage, id));
  });

  it("M05: browser Life does not export raw mutation writers", () => {
    const { Life } = loadBrowserLife();
    for (const name of BROWSER_FORBIDDEN) {
      assert.equal(
        typeof Life[name],
        "undefined",
        `browser must not export ${name}`,
      );
    }
    assert.equal(Life.RICK_CHAT_LIFECYCLE_API_VERSION, 12);
  });

  it("M06: clearActiveRequestObservation PROVEN_TERMINAL without statusData fails", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("m06");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        threadId: "thr_a",
        state: "RUNNING",
      }).ok,
      true,
    );
    const bad = Life.clearActiveRequestObservation(storage, {
      reason: "PROVEN_TERMINAL",
    });
    assert.equal(bad.ok, false);
    assert.equal(bad.reason, "status_data_required");
    assert.equal(Life.loadPersistedActiveRequest(storage).clientRequestId, id);
  });

  it("M07: clearActiveRequestObservation PROVEN_TERMINAL with matching statusData may succeed", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("m07");
    const rid = reqId("m07");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        threadId: "thr_a",
        state: "RUNNING",
        requestId: rid,
      }).ok,
      true,
    );
    const ok = Life.clearActiveRequestObservation(storage, {
      reason: "PROVEN_TERMINAL",
      statusData: {
        clientRequestId: id,
        requestId: rid,
        threadId: "thr_a",
        state: "COMPLETED",
      },
    });
    assert.equal(ok.ok, true);
    assert.equal(ok.cleared, true);
    assert.equal(
      Life.loadActiveRequestStrict(storage).health,
      Life.ACTIVE_HEALTH_EMPTY,
    );
  });

  it("M08: commit without transitionAuth fails; applyNewChatHttpOutcome SUCCESS works", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("m08");
    const st = stageJournal(Life, storage, id);
    const bare = Lib.commitStagedDetachedOnNewChatSuccess(storage, {
      active: { clientRequestId: id, threadId: "thr_a", state: "RUNNING" },
      archivedThreadId: "thr_a",
      stagingToken: st.stagingToken,
      createdThreadId: "thr_b",
    });
    assert.equal(bare.ok, false);
    assert.equal(bare.reason, "transition_auth_required");
    assert.ok(Life.getDetachedObservation(storage, id)?.staged);

    const applied = Life.applyNewChatHttpOutcome(storage, {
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
    assert.equal(applied.outcome, Life.NEW_CHAT_OUTCOME_CONFIRMED_SUCCESS);
    assert.equal(applied.ok, true);
    assert.equal(Life.getDetachedObservation(storage, id)?.staged, false);
    assert.equal(
      Life.loadActiveRequestStrict(storage).health,
      Life.ACTIVE_HEALTH_EMPTY,
    );
  });

  it("M09: reconcile without transitionAuth fails; apply DEFINITE_REJECTION works", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("m09");
    const st = stageJournal(Life, storage, id);
    const bare = Lib.reconcileStagedDetachedOnNewChatFailure(storage, {
      clientRequestId: id,
      stagingToken: st.stagingToken,
      outcome: Lib.NEW_CHAT_OUTCOME_DEFINITE_REJECTION,
    });
    assert.equal(bare.ok, false);
    assert.equal(bare.removed, false);
    assert.equal(bare.reason, "transition_auth_required");
    assert.ok(Life.getDetachedObservation(storage, id)?.staged);

    const applied = Life.applyNewChatHttpOutcome(storage, {
      res: { status: 409, ok: false },
      data: { errorCode: "CHAT_STALE_THREAD", retriable: false },
      clientRequestId: id,
      stagingToken: st.stagingToken,
      active: { clientRequestId: id, threadId: "thr_a", state: "RUNNING" },
    });
    assert.equal(applied.outcome, Life.NEW_CHAT_OUTCOME_DEFINITE_REJECTION);
    assert.equal(applied.removed, true);
    assert.equal(Life.getDetachedObservation(storage, id), null);
  });

  it("M10: fake outcome string alone cannot authorize rollback (Node Lib)", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("m10");
    const st = stageJournal(Life, storage, id);
    const r = Lib.reconcileStagedDetachedOnNewChatFailure(storage, {
      clientRequestId: id,
      stagingToken: st.stagingToken,
      outcome: "DEFINITE_REJECTION",
      transitionAuth: "tauth_forged_not_minted",
    });
    assert.equal(r.removed, false);
    assert.ok(Life.getDetachedObservation(storage, id)?.staged);
  });
});

// ---------------------------------------------------------------------------
// H01–H06 storage health
// ---------------------------------------------------------------------------
describe("Repair-10 H01–H06 storage health", () => {
  it("H01: ACTIVE key present as \"\" → MALFORMED not EMPTY", () => {
    const { Life, storage } = loadBrowserLife();
    storage.setItem(Life.ACTIVE_REQ_STORAGE_KEY, "");
    const s = Life.loadActiveRequestStrict(storage);
    assert.equal(s.health, Life.ACTIVE_HEALTH_MALFORMED);
    assert.notEqual(s.health, Life.ACTIVE_HEALTH_EMPTY);
  });

  it("H02: DETACHED key present as \"\" → MALFORMED not healthy empty", () => {
    const { Life, storage } = loadBrowserLife();
    storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, "");
    const s = Life.inspectDetachedStorageHealth(storage);
    assert.equal(s.ok, false);
    assert.equal(s.code, Life.CHAT_DETACHED_OBS_MALFORMED);
    assert.equal(s.reason, "empty_string_not_absent");
  });

  it("H03: decideNewChatClientGate with malformed ACTIVE → allow:false", () => {
    const { Life, storage } = loadBrowserLife();
    storage.setItem(Life.ACTIVE_REQ_STORAGE_KEY, "{bad");
    const gate = Life.decideNewChatClientGate({ storage });
    assert.equal(gate.allow, false);
    assert.equal(gate.reason, "active_store_malformed");
    assert.equal(gate.post, false);
  });

  it("H04: reconcile page-load with malformed ACTIVE preserves staged journal", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("h04");
    const st = stageJournal(Life, storage, id);
    storage.setItem(Life.ACTIVE_REQ_STORAGE_KEY, "{bad");
    const rawDet = storage.getItem(Life.DETACHED_OBS_STORAGE_KEY);
    const page = Life.reconcileStagedTransitionsOnPageLoad(storage, {
      currentActiveThreadId: "thr_b",
    });
    assert.equal(page.ok, false);
    assert.equal(page.failClosed, true);
    assert.equal(page.preserveDetachedRaw, true);
    assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), rawDet);
    assert.equal(Life.getDetachedObservation(storage, id)?.stagingToken, st.stagingToken);
  });

  it("H05: decideDetachCapacityForNewChat malformed ACTIVE → allow:false", () => {
    const { Life, storage } = loadBrowserLife();
    storage.setItem(Life.ACTIVE_REQ_STORAGE_KEY, "[]");
    const d = Life.decideDetachCapacityForNewChat({ storage, active: null });
    assert.equal(d.allow, false);
    assert.equal(d.reason, "active_store_malformed");
    assert.equal(d.needsDetach, true);
  });

  it("H06: ACTIVE storage unavailable → New Chat gate allow:false", () => {
    const { Life } = loadBrowserLife();
    const gate = Life.decideNewChatClientGate({
      storage: unavailableStorage(),
    });
    assert.equal(gate.allow, false);
    assert.equal(gate.reason, "active_store_unavailable");
  });
});

// ---------------------------------------------------------------------------
// L01..Ln lifecycle capability fail-closed (every required UX method)
// ---------------------------------------------------------------------------
describe("Repair-10 L01..Ln lifecycle capability fail-closed", () => {
  it("L00: full generated Life asserts ok at API_VERSION 12", () => {
    const { Life } = loadBrowserLife();
    assert.equal(Life.RICK_CHAT_LIFECYCLE_API_VERSION, 12);
    assert.equal(Life.assertLifecycleCapabilities(Life).ok, true);
  });

  it("L01..Ln: each required method missing fails assert + UX disables async", () => {
    const { Life } = loadBrowserLife();
    const methods = requiredLifecycleMethods(Life);
    assert.ok(methods.length >= 20, `expected many required methods, got ${methods.length}`);
    for (const method of methods) {
      const clone = { ...Life };
      delete clone[method];
      clone.RICK_CHAT_LIFECYCLE_API_VERSION = Life.RICK_CHAT_LIFECYCLE_API_VERSION;
      const cap = Life.assertLifecycleCapabilities(clone);
      assert.equal(cap.ok, false, `missing ${method} must fail assert`);
      assert.equal(cap.reason, "missing_method");
      assert.equal(cap.method, method);

      const h = bootUxWithLife((ctx) => {
        vm.runInContext(
          fs.readFileSync(path.join(PUBLIC, "rick-chat-ux-lifecycle.js"), "utf8"),
          ctx,
        );
        delete ctx.RickChatUxLifecycle[method];
        // Keep matching API version so the failure is missing_method, not wrong_api_version.
        ctx.RickChatUxLifecycle.RICK_CHAT_LIFECYCLE_API_VERSION =
          Life.RICK_CHAT_LIFECYCLE_API_VERSION;
      });
      assert.equal(
        h.asyncAttr,
        null,
        `UX must remove data-rick-chat-async when ${method} missing`,
      );
      assert.equal(h.listeners.newChatClick, null);
      h.newChatBtn.click();
      assert.equal(h.newChatFetch, 0);
    }
  });
});

// ---------------------------------------------------------------------------
// T01–T10 server thread mutation boundary
// ---------------------------------------------------------------------------
describe("Repair-10 T01–T10 server thread mutation boundary", () => {
  let DATA_DIR;
  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r10-t-"));
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    delete process.env.OLLAMA_API_KEY;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  });

  it("T01: createUserThread with existing ACTIVE pointer throws CREATE_CONTEXT_REQUIRED", () => {
    resolveActiveUserThread();
    assert.throws(
      () => createUserThread(LEGACY_TENANT_BIND_KEY, { audit: false }),
      (e) => e && e.code === CHAT_THREAD_CREATE_CONTEXT_REQUIRED,
    );
  });

  it("T02: performNewChat (forNewChat path) keeps exactly one ACTIVE USER", () => {
    const before = resolveActiveUserThread();
    insertChatMessage(before.thread_id, "user", "seed-t02");
    const result = performNewChat({
      userFacingNewChat: true,
      expectedThreadId: before.thread_id,
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
    });
    assert.equal(result.noop, false);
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
    assert.equal(
      getActiveUserPointer(LEGACY_TENANT_BIND_KEY).thread_id,
      result.createdThreadId,
    );
  });

  it("T03: archive of pointer target clears authoritative pointer", () => {
    const active = resolveActiveUserThread();
    archiveUserThread(active.thread_id, "TEST_ARCHIVE", LEGACY_TENANT_BIND_KEY);
    assert.equal(getActiveUserPointer(LEGACY_TENANT_BIND_KEY), null);
    assert.equal(
      getChatThreadById(active.thread_id).status,
      THREAD_STATUS_ARCHIVED,
    );
  });

  it("T04: setActiveUserPointer refuses non-ACTIVE / ARCHIVED", () => {
    const active = resolveActiveUserThread();
    archiveUserThread(active.thread_id, "TEST", LEGACY_TENANT_BIND_KEY);
    assert.throws(
      () => setActiveUserPointer(LEGACY_TENANT_BIND_KEY, active.thread_id),
      (e) => e.code === CHAT_THREAD_ARCHIVED_READONLY,
    );
    forceInsertActiveUser(thr("weird"));
    forceStatus(thr("weird"), "FUTURE_STATUS");
    assert.throws(
      () => setActiveUserPointer(LEGACY_TENANT_BIND_KEY, thr("weird")),
      (e) => e.code === CHAT_THREAD_STATUS_INVALID,
    );
  });

  it("T05: setActiveUserPointer heals sibling ACTIVE USER rows", () => {
    const active = resolveActiveUserThread();
    forceInsertActiveUser(thr("sib"));
    setActiveUserPointer(LEGACY_TENANT_BIND_KEY, active.thread_id, {
      audit: false,
    });
    assert.equal(
      getChatThreadById(thr("sib")).status,
      THREAD_STATUS_ARCHIVED,
    );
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

  it("T06: assertThreadWritable fails closed on unknown status", () => {
    forceInsertActiveUser(thr("unk"));
    forceStatus(thr("unk"), "WEIRD");
    assert.throws(
      () => assertThreadWritable(thr("unk"), { callerBindKey: LEGACY_TENANT_BIND_KEY }),
      (e) => e.code === CHAT_THREAD_STATUS_INVALID,
    );
  });

  it("T07: valid pointer + stray ACTIVE → audited heal recovery", () => {
    const active = resolveActiveUserThread();
    forceInsertActiveUser(thr("stray"));
    const auditsBefore = countAudits("CHAT_THREAD_ARCHIVED");
    const again = resolveActiveUserThread();
    assert.equal(again.thread_id, active.thread_id);
    assert.ok(countAudits("CHAT_THREAD_ARCHIVED") > auditsBefore);
    assert.equal(getChatThreadById(thr("stray")).status, THREAD_STATUS_ARCHIVED);
  });

  it("T08: stale pointer to ARCHIVED recovers new ACTIVE + evidence", () => {
    const active = resolveActiveUserThread();
    archiveUserThread(active.thread_id, "TEST_STALE", LEGACY_TENANT_BIND_KEY);
    getDbInternal()
      .prepare(
        `INSERT INTO chat_active_pointers (tenant_bind_key, thread_id, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(tenant_bind_key) DO UPDATE SET thread_id = excluded.thread_id`,
      )
      .run(LEGACY_TENANT_BIND_KEY, active.thread_id, new Date().toISOString());
    const auditsBefore = countAudits("CHAT_ACTIVE_SET");
    const recovered = resolveActiveUserThread();
    assert.notEqual(recovered.thread_id, active.thread_id);
    assert.equal(recovered.status, THREAD_STATUS_ACTIVE);
    assert.ok(countAudits("CHAT_ACTIVE_SET") >= auditsBefore);
  });

  it("T09: restart after recovery → one ACTIVE USER; OPS isolated", () => {
    const user = resolveActiveUserThread();
    const ops = resolveOrCreateOpsThread();
    forceInsertActiveUser(thr("r9"));
    resolveActiveUserThread();
    closeDb();
    runMigrations();
    const user2 = resolveActiveUserThread();
    const ops2 = resolveOrCreateOpsThread();
    assert.equal(user2.thread_kind, THREAD_KIND_USER);
    assert.equal(ops2.thread_kind, THREAD_KIND_OPS);
    assert.notEqual(user2.thread_id, ops2.thread_id);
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
    void user;
    void ops;
  });

  it("T10: OPS pointer target never becomes USER write target", () => {
    const ops = resolveOrCreateOpsThread();
    getDbInternal()
      .prepare(
        `INSERT INTO chat_active_pointers (tenant_bind_key, thread_id, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(tenant_bind_key) DO UPDATE SET thread_id = excluded.thread_id`,
      )
      .run(LEGACY_TENANT_BIND_KEY, ops.thread_id, new Date().toISOString());
    const recovered = resolveActiveUserThread();
    assert.notEqual(recovered.thread_id, OPS_THREAD_ID);
    assert.notEqual(recovered.thread_id, ops.thread_id);
    assert.equal(recovered.thread_kind, THREAD_KIND_USER);
  });
});

// ---------------------------------------------------------------------------
// B01–B07 BOUND tenant isolation
// ---------------------------------------------------------------------------
describe("Repair-10 B01–B07 BOUND tenant", () => {
  let DATA_DIR;
  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r10-b-"));
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    delete process.env.OLLAMA_API_KEY;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  });

  it("B01: BOUND resolve does not dead-end on LEGACY primary", () => {
    const legacy = resolveActiveUserThread(LEGACY_TENANT_BIND_KEY);
    const bound = resolveActiveUserThread("BOUND:tenant-a");
    assert.notEqual(bound.thread_id, legacy.thread_id);
    assert.equal(bound.tenant_bind_key, "BOUND:tenant-a");
    assert.equal(bound.thread_kind, THREAD_KIND_USER);
    assert.equal(bound.status, THREAD_STATUS_ACTIVE);
  });

  it("B02: BOUND OPS id is isolated from global cc_chat_ops", () => {
    const bind = "BOUND:tenant-ops";
    const ops = resolveOrCreateOpsThread(bind);
    assert.notEqual(ops.thread_id, OPS_THREAD_ID);
    assert.equal(ops.thread_id, opsThreadIdForBind(bind));
    assert.equal(ops.tenant_bind_key, bind);
    assert.equal(ops.thread_kind, THREAD_KIND_OPS);
  });

  it("B03: two BOUND tenants get distinct OPS and USER threads", () => {
    const a = resolveActiveUserThread("BOUND:ta");
    const b = resolveActiveUserThread("BOUND:tb");
    const opsA = resolveOrCreateOpsThread("BOUND:ta");
    const opsB = resolveOrCreateOpsThread("BOUND:tb");
    assert.notEqual(a.thread_id, b.thread_id);
    assert.notEqual(opsA.thread_id, opsB.thread_id);
    assert.notEqual(opsA.thread_id, OPS_THREAD_ID);
    assert.notEqual(opsB.thread_id, OPS_THREAD_ID);
  });

  it("B04: BOUND assertThreadWritable omitting callerBindKey fails closed", () => {
    const t = resolveActiveUserThread("BOUND:omit");
    assert.throws(
      () => assertThreadWritable(t.thread_id),
      (e) => e.code === CHAT_THREAD_TENANT_MISMATCH,
    );
    assert.doesNotThrow(() =>
      assertThreadWritable(t.thread_id, { callerBindKey: "BOUND:omit" }),
    );
  });

  it("B05: BOUND tenant A cannot write tenant B thread", () => {
    const a = resolveActiveUserThread("BOUND:a");
    assert.throws(
      () =>
        assertThreadWritable(a.thread_id, { callerBindKey: "BOUND:b" }),
      (e) => e.code === CHAT_THREAD_TENANT_MISMATCH,
    );
  });

  it("B06: BOUND New Chat keeps tenant-owned ACTIVE; never steals LEGACY", () => {
    const legacy = resolveActiveUserThread(LEGACY_TENANT_BIND_KEY);
    insertChatMessage(legacy.thread_id, "user", "legacy-seed");
    const bound = resolveActiveUserThread("BOUND:nc");
    insertChatMessage(bound.thread_id, "user", "bound-seed", null, {
      callerBindKey: "BOUND:nc",
    });
    const neu = performNewChat({
      userFacingNewChat: true,
      expectedThreadId: bound.thread_id,
      tenantBindKey: "BOUND:nc",
    });
    assert.equal(neu.noop, false);
    assert.equal(
      getChatThreadById(neu.createdThreadId).tenant_bind_key,
      "BOUND:nc",
    );
    assert.equal(
      getActiveUserPointer(LEGACY_TENANT_BIND_KEY).thread_id,
      legacy.thread_id,
    );
    assert.equal(
      getActiveUserPointer("BOUND:nc").thread_id,
      neu.createdThreadId,
    );
  });

  it("B07: BOUND OPS writes require explicit caller bind", () => {
    const ops = resolveOrCreateOpsThread("BOUND:ops-write");
    assert.throws(
      () => assertThreadWritable(ops.thread_id, { allowOps: true }),
      (e) => e.code === CHAT_THREAD_TENANT_MISMATCH,
    );
    assert.doesNotThrow(() =>
      assertThreadWritable(ops.thread_id, {
        allowOps: true,
        callerBindKey: "BOUND:ops-write",
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// I01–I03 identity types
// ---------------------------------------------------------------------------
describe("Repair-10 I01–I03 identity types", () => {
  let DATA_DIR;
  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r10-i-"));
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    delete process.env.OLLAMA_API_KEY;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  });

  it("I01: object expectedThreadId fails closed (no String coerce)", () => {
    const active = resolveActiveUserThread();
    insertChatMessage(active.thread_id, "user", "i01");
    assert.throws(
      () =>
        performNewChat({
          userFacingNewChat: true,
          expectedThreadId: { toString: () => active.thread_id },
          tenantBindKey: LEGACY_TENANT_BIND_KEY,
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
  });

  it("I02: array coordinatingClientRequestId fails closed", () => {
    const active = resolveActiveUserThread();
    assert.throws(
      () =>
        performNewChat({
          userFacingNewChat: true,
          expectedThreadId: active.thread_id,
          coordinatingClientRequestId: ["creq_array_abcdefghij"],
          tenantBindKey: LEGACY_TENANT_BIND_KEY,
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
  });

  it("I03: requireStringIdentity rejects object/array; accepts string/null", () => {
    assert.equal(requireStringIdentity(null, "f").ok, true);
    assert.equal(requireStringIdentity("thr_ok", "f").ok, true);
    assert.equal(requireStringIdentity({ x: 1 }, "f").ok, false);
    assert.equal(requireStringIdentity(["a"], "f").ok, false);
    assert.equal(requireStringIdentity(42, "f").ok, false);
  });
});

// ---------------------------------------------------------------------------
// Freshness / walls / architecture
// ---------------------------------------------------------------------------
describe("Repair-10 freshness / walls / architecture", () => {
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

  it("API_VERSION === 12 on Node Lib and generated browser", () => {
    assert.equal(Lib.RICK_CHAT_LIFECYCLE_API_VERSION, 12);
    const { Life } = loadBrowserLife();
    assert.equal(Life.RICK_CHAT_LIFECYCLE_API_VERSION, 12);
  });

  it("authority walls unchanged", () => {
    assert.equal(CHAT_THREAD_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(CHAT_THREAD_WALLS.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
    assert.equal(CHAT_THREAD_WALLS.ROADMAP_ITEM_11, "NOT_STARTED");
    assert.equal(CHAT_THREAD_WALLS.MEMORY_EXTRACTION, "NO");
  });

  it("serializeChatRequestStatus emits required identity fields", () => {
    const body = serializeChatRequestStatus({
      request_id: reqId("ser"),
      client_request_id: creq("ser"),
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
    });
    assert.equal(typeof body.clientRequestId, "string");
    assert.equal(typeof body.requestId, "string");
    assert.equal(typeof body.threadId, "string");
    assert.equal(typeof body.state, "string");
  });
});
