/**
 * Roadmap #10 Slice-1 Repair-11 — whole-class closure after Supervisor
 * REQUEST_CHANGES on Repair-10 COMPLETE SHA 358c6659…
 *
 * F1: typed identity at real HTTP/send boundaries (no String coerce)
 * F2: truthful ACTIVE clear on page-load CASE2 + UX clearActiveIdentity
 * F3: status verifier requires threadId when expected.threadId known
 * Sibling: opsThreadId injectivity + tenant-scoped observation storage
 *
 * MERGED=NO. No Slice-2 / #11. No merge authorization.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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
import {
  loadPublicRickChatLifecycle,
  memoryStorage,
} from "./helpers-public-ux-vm.js";
import { closeDb, runMigrations, getDbInternal } from "../lib/db.js";
import {
  LEGACY_TENANT_BIND_KEY,
  LEGACY_PRIMARY_THREAD_ID,
  CHAT_IDENTITY_TYPE_INVALID,
  CHAT_THREAD_WALLS,
  OPS_THREAD_ID,
  performNewChat,
  resolveActiveUserThread,
  resolveOrCreateOpsThread,
  getActiveUserPointer,
  getChatThreadById,
  opsThreadIdForBind,
  observationStorageScopeForBind,
  requireStringIdentity,
  countThreadMessages,
} from "../lib/chat-threads.js";
import {
  validateClientRequestId,
  getChatRequestByClientId,
} from "../lib/chat-request-lifecycle.js";
import {
  insertChatMessage,
  sendRickChat,
  CHAT_IDENTITY_TYPE_INVALID as SEND_IDENTITY_INVALID,
} from "../lib/rick-chat.js";
import * as Lib from "../lib/rick-chat-ux-lifecycle.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GENERATOR = path.join(
  ROOT,
  "scripts/generate-rick-chat-ux-lifecycle-browser.mjs",
);

function creq(tag) {
  return (`creq_r11_${tag}_abcdefghijklmnop`).slice(0, 28);
}

function reqId(tag) {
  return (`req_r11_${tag}_abcdefghij`).slice(0, 24);
}

function loadBrowserLife(storage, activeThreadId = "thr_a") {
  Lib.setObservationStorageScope("legacy");
  return loadPublicRickChatLifecycle({
    loadUx: false,
    storage: storage || memoryStorage(),
    activeThreadId,
    attachNodeWriters: false,
  });
}

beforeEach(() => {
  Lib.setObservationStorageScope("legacy");
});

afterEach(() => {
  Lib.setObservationStorageScope("legacy");
});

// ---------------------------------------------------------------------------
// F1 — HTTP / send typed identity boundary
// ---------------------------------------------------------------------------
describe("Repair-11 F1 typed identity at HTTP/send boundaries", () => {
  let DATA_DIR;
  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r11-f1-"));
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    delete process.env.OLLAMA_API_KEY;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  });

  it("F1-H01: POST /api/chat/new rejects array expectedThreadId — no mutation", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", {
        headers: { cookie },
      });
      const csrf = extractCsrf(page.body);
      const activeId = extractActiveThreadId(page.body);
      assert.ok(activeId);
      insertChatMessage(activeId, "user", "seed-f1-h01");
      const beforePtr = getActiveUserPointer(LEGACY_TENANT_BIND_KEY);
      const beforeMsg = countThreadMessages(activeId);

      const res = await httpRequest(base, "POST", "/api/chat/new", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf,
          expectedThreadId: [activeId],
        }),
      });
      assert.equal(res.status, 400);
      assert.equal(res.json.errorCode, CHAT_IDENTITY_TYPE_INVALID);
      assert.equal(res.json.retriable, false);
      assert.equal(res.json.executed, false);

      const afterPtr = getActiveUserPointer(LEGACY_TENANT_BIND_KEY);
      assert.equal(afterPtr.thread_id, beforePtr.thread_id);
      assert.equal(afterPtr.thread_id, activeId);
      assert.equal(countThreadMessages(activeId), beforeMsg);
      const thr = getChatThreadById(activeId);
      assert.equal(thr.status, "ACTIVE");
    });
  });

  it("F1-H02: POST /api/chat/new rejects object expectedThreadId — no mutation", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", {
        headers: { cookie },
      });
      const csrf = extractCsrf(page.body);
      const activeId = extractActiveThreadId(page.body);
      insertChatMessage(activeId, "user", "seed-f1-h02");

      const res = await httpRequest(base, "POST", "/api/chat/new", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf,
          expectedThreadId: { toString: () => activeId },
        }),
      });
      // JSON.stringify drops toString functions — send a plain object instead.
      assert.equal(res.status, 400);
      assert.equal(res.json.errorCode, CHAT_IDENTITY_TYPE_INVALID);
      assert.equal(getActiveUserPointer(LEGACY_TENANT_BIND_KEY).thread_id, activeId);
    });
  });

  it("F1-H03: POST /api/chat rejects array expectedThreadId — no claim/execution", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", {
        headers: { cookie },
      });
      const csrf = extractCsrf(page.body);
      const activeId = extractActiveThreadId(page.body);
      const clientRequestId = creq("h03");

      const res = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf,
          message: "hello typed identity",
          clientRequestId,
          expectedThreadId: [activeId],
        }),
      });
      assert.equal(res.status, 400);
      assert.equal(res.json.errorCode, CHAT_IDENTITY_TYPE_INVALID);
      assert.equal(res.json.retriable, false);
      assert.equal(res.json.executed, false);
      assert.equal(getChatRequestByClientId(clientRequestId) == null, true);
    });
  });

  it("F1-H04: POST /api/chat rejects array clientRequestId — no claim", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", {
        headers: { cookie },
      });
      const csrf = extractCsrf(page.body);
      const activeId = extractActiveThreadId(page.body);
      const id = creq("h04");

      const res = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf,
          message: "hello",
          clientRequestId: [id],
          expectedThreadId: activeId,
        }),
      });
      assert.equal(res.status, 400);
      assert.equal(res.json.errorCode, CHAT_IDENTITY_TYPE_INVALID);
      assert.equal(res.json.executed, false);
      assert.equal(getChatRequestByClientId(id) == null, true);
    });
  });

  it("F1-S01: sendRickChat rejects array expectedThreadId before claim", async () => {
    const active = resolveActiveUserThread();
    const clientRequestId = creq("s01");
    await assert.rejects(
      () =>
        sendRickChat({
          message: "typed",
          clientRequestId,
          expectedThreadId: [active.thread_id],
          userFacingSend: true,
          requireExpectedThreadId: true,
        }),
      (e) =>
        e &&
        (e.code === CHAT_IDENTITY_TYPE_INVALID ||
          e.code === SEND_IDENTITY_INVALID),
    );
    assert.equal(getChatRequestByClientId(clientRequestId) == null, true);
  });

  it("F1-V01: validateClientRequestId rejects object/array without String coerce", () => {
    const arr = validateClientRequestId([creq("v01")]);
    assert.equal(arr.ok, false);
    assert.equal(arr.code, "CHAT_IDENTITY_TYPE_INVALID");
    const obj = validateClientRequestId({ id: creq("v01b") });
    assert.equal(obj.ok, false);
    assert.equal(obj.code, "CHAT_IDENTITY_TYPE_INVALID");
    const ok = validateClientRequestId(creq("v01c"));
    assert.equal(ok.ok, true);
  });

  it("F1-C01: CHAT_IDENTITY_TYPE_INVALID is definite New Chat rejection", () => {
    assert.ok(
      Lib.NEW_CHAT_DEFINITE_REJECTION_CODES.includes("CHAT_IDENTITY_TYPE_INVALID"),
    );
    const classified = Lib.classifyNewChatHttpOutcome({
      err: null,
      res: { status: 400 },
      data: {
        ok: false,
        errorCode: "CHAT_IDENTITY_TYPE_INVALID",
        retriable: false,
        executed: false,
      },
    });
    assert.equal(classified.outcome, Lib.NEW_CHAT_OUTCOME_DEFINITE_REJECTION);
    assert.equal(classified.mayRollbackStage, true);
  });
});

// ---------------------------------------------------------------------------
// F2 — ACTIVE clear result truthfulness
// ---------------------------------------------------------------------------
describe("Repair-11 F2 ACTIVE clear result truthfulness", () => {
  it("F2-P01: CASE2 detached write ok + ACTIVE removeItem throws → not ok:true", () => {
    const { Life } = loadBrowserLife();
    const storage = memoryStorage();
    const ra = creq("p01");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: ra,
        threadId: "thr_a",
        state: "RUNNING",
        requestId: reqId("p01"),
      }).ok,
      true,
    );
    const staged = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: {
        clientRequestId: ra,
        threadId: "thr_a",
        state: "RUNNING",
        requestId: reqId("p01"),
      },
      displayedThreadId: "thr_a",
    });
    assert.equal(staged.ok, true);

    const activeKey = Life.activeReqStorageKey();
    const detKey = Life.detachedObsStorageKey();
    // Storage that reads/writes through original except removeItem on ACTIVE.
    const failClear = {
      getItem: (k) => storage.getItem(k),
      setItem: (k, v) => storage.setItem(k, v),
      removeItem(k) {
        if (k === activeKey) throw new Error("quota_clear");
        storage.removeItem(k);
      },
    };

    const page = Life.reconcileStagedTransitionsOnPageLoad(failClear, {
      currentActiveThreadId: "thr_b",
    });
    assert.equal(page.ok, false);
    assert.equal(page.partial, true);
    assert.equal(page.activeCleared, false);
    assert.equal(page.retainActive, true);
    assert.equal(page.suppressActiveResume, true);
    // Detached promote must remain durable.
    const detRaw = storage.getItem(detKey);
    assert.ok(detRaw);
    const list = JSON.parse(detRaw);
    const entry = list.find((o) => o.clientRequestId === ra);
    assert.ok(entry);
    assert.equal(entry.staged, false);
    // ACTIVE raw still present.
    assert.ok(storage.getItem(activeKey));
  });

  it("F2-U01: clearActiveIdentity preserves in-memory identity when durable clear fails", () => {
    const storage = memoryStorage();
    const ra = creq("u01");
    Lib.setObservationStorageScope("legacy");
    assert.equal(
      Lib.persistActiveRequest(storage, {
        clientRequestId: ra,
        threadId: "thr_a",
        state: "RUNNING",
        requestId: reqId("u01"),
      }).ok,
      true,
    );
    const activeKey = Lib.activeReqStorageKey();
    const failClear = {
      getItem: (k) => storage.getItem(k),
      setItem: (k, v) => storage.setItem(k, v),
      removeItem(k) {
        if (k === activeKey) throw new Error("quota");
        storage.removeItem(k);
      },
    };
    const cleared = Lib.clearActiveRequestObservation(failClear, {
      reason: "DEFINITE_PRE_EXECUTION_REJECTION",
    });
    assert.equal(cleared.ok, true);
    assert.equal(cleared.memoryOnly, true);
    assert.equal(cleared.cleared, false);
    // removeItem threw, so the raw key remains for a later overwrite.
    assert.ok(storage.getItem(activeKey));
  });
});

// ---------------------------------------------------------------------------
// F3 — status thread binding complete
// ---------------------------------------------------------------------------
describe("Repair-11 F3 status threadId required when expected known", () => {
  it("F3-S01: correct client+request ids + missing threadId → fail closed", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("f3s01");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        threadId: "thr_a",
        state: "RUNNING",
        requestId: reqId("f3s01"),
      }).ok,
      true,
    );
    const v = Life.verifyStatusObservationIdentity(
      {
        clientRequestId: id,
        requestId: reqId("f3s01"),
        threadId: "thr_a",
      },
      {
        clientRequestId: id,
        requestId: reqId("f3s01"),
        state: "COMPLETED",
      },
    );
    assert.equal(v.ok, false);
    assert.equal(v.reason, "missing_thread_id");
    assert.ok(Life.loadPersistedActiveRequest(storage));
  });

  it("F3-S02: correct client+request + wrong threadId → fail closed", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("f3s02");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        threadId: "thr_a",
        state: "RUNNING",
        requestId: reqId("f3s02"),
      }).ok,
      true,
    );
    const v = Life.verifyStatusObservationIdentity(
      {
        clientRequestId: id,
        requestId: reqId("f3s02"),
        threadId: "thr_a",
      },
      {
        clientRequestId: id,
        requestId: reqId("f3s02"),
        threadId: "thr_other",
        state: "COMPLETED",
      },
    );
    assert.equal(v.ok, false);
    assert.equal(v.reason, "thread_id_mismatch");
    assert.ok(Life.loadPersistedActiveRequest(storage));
  });

  it("F3-S03: complete correct triple accepted", () => {
    const { Life } = loadBrowserLife();
    const id = creq("f3s03");
    const v = Life.verifyStatusObservationIdentity(
      {
        clientRequestId: id,
        requestId: reqId("f3s03"),
        threadId: "thr_a",
      },
      {
        clientRequestId: id,
        requestId: reqId("f3s03"),
        threadId: "thr_a",
        state: "RUNNING",
      },
    );
    assert.equal(v.ok, true);
  });

  it("F3-S04: PROVEN_TERMINAL clear removes a finished request even without threadId", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("f3s04");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        threadId: "thr_a",
        state: "RUNNING",
        requestId: reqId("f3s04"),
      }).ok,
      true,
    );
    const cleared = Life.clearActiveRequestObservation(storage, {
      reason: "PROVEN_TERMINAL",
      statusData: {
        clientRequestId: id,
        requestId: reqId("f3s04"),
        state: "COMPLETED",
      },
    });
    assert.equal(cleared.ok, true);
    assert.equal(cleared.cleared, true);
    assert.equal(Life.loadPersistedActiveRequest(storage), null);
  });
});

// ---------------------------------------------------------------------------
// Sibling — ops injectivity + tenant observation scope
// ---------------------------------------------------------------------------
describe("Repair-11 sibling ops injectivity + storage tenant scope", () => {
  let DATA_DIR;
  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r11-sib-"));
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    delete process.env.OLLAMA_API_KEY;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    Lib.setObservationStorageScope("legacy");
    if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  });

  it("SIB-OPS01: replace/truncate collision domain maps to distinct OPS ids", () => {
    const a = "BOUND:foo/bar";
    const b = "BOUND:foo_bar";
    // Prior scheme would both become cc_ops_BOUND:foo_bar after replace.
    assert.notEqual(opsThreadIdForBind(a), opsThreadIdForBind(b));
    assert.notEqual(opsThreadIdForBind(a), OPS_THREAD_ID);
    assert.match(opsThreadIdForBind(a), /^cc_ops_[a-f0-9]{32}$/);
    const opsA = resolveOrCreateOpsThread(a);
    const opsB = resolveOrCreateOpsThread(b);
    assert.notEqual(opsA.thread_id, opsB.thread_id);
  });

  it("SIB-OPS02: LEGACY still uses fixed global OPS id", () => {
    assert.equal(opsThreadIdForBind(LEGACY_TENANT_BIND_KEY), OPS_THREAD_ID);
    // Repair-13: only exact LEGACY_UNBOUND: shares global OPS — suffix is isolated.
    assert.notEqual(opsThreadIdForBind("LEGACY_UNBOUND:x"), OPS_THREAD_ID);
    assert.match(opsThreadIdForBind("LEGACY_UNBOUND:x"), /^cc_ops_[a-f0-9]{32}$/);
  });

  it("SIB-OBS01: distinct BOUND scopes isolate ACTIVE/DETACHED keys", () => {
    const storage = memoryStorage();
    const scopeA = observationStorageScopeForBind("BOUND:tenant-a");
    const scopeB = observationStorageScopeForBind("BOUND:tenant-b");
    assert.notEqual(scopeA, scopeB);
    assert.notEqual(scopeA, "legacy");

    Lib.setObservationStorageScope(scopeA);
    const keyA = Lib.activeReqStorageKey();
    assert.equal(
      Lib.persistActiveRequest(storage, {
        clientRequestId: creq("obsa"),
        threadId: "thr_a",
        state: "RUNNING",
      }).ok,
      true,
    );
    assert.ok(storage.getItem(keyA));

    Lib.setObservationStorageScope(scopeB);
    const keyB = Lib.activeReqStorageKey();
    assert.notEqual(keyA, keyB);
    assert.equal(Lib.loadPersistedActiveRequest(storage), null);
    assert.ok(storage.getItem(keyA), "tenant-a ACTIVE retained under its key");
  });

  it("SIB-OBS02: chat page emits observation scope attribute", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", {
        headers: { cookie },
      });
      assert.match(page.body, /data-rick-chat-obs-scope="legacy"/);
    });
  });
});

// ---------------------------------------------------------------------------
// Freshness / walls
// ---------------------------------------------------------------------------
describe("Repair-11 freshness / walls", () => {
  it("GENERATED_BROWSER_CURRENT=PASS", () => {
    const r = spawnSync(process.execPath, [GENERATOR, "--check"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });

  it("API_VERSION === 12", () => {
    assert.equal(Lib.RICK_CHAT_LIFECYCLE_API_VERSION, 12);
    const { Life } = loadBrowserLife();
    assert.equal(Life.RICK_CHAT_LIFECYCLE_API_VERSION, 12);
    assert.equal(Life.assertLifecycleCapabilities(Life).ok, true);
  });

  it("authority walls unchanged", () => {
    assert.equal(CHAT_THREAD_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(CHAT_THREAD_WALLS.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
    assert.equal(CHAT_THREAD_WALLS.ROADMAP_ITEM_11, "NOT_STARTED");
    assert.equal(CHAT_THREAD_WALLS.MEMORY_EXTRACTION, "NO");
    assert.equal(CHAT_THREAD_WALLS.ATTACHMENTS, "SAFE_TYPES_OWNER_ONLY");
  });

  it("requireStringIdentity still rejects non-strings", () => {
    assert.equal(requireStringIdentity(["x"], "f").ok, false);
    assert.equal(requireStringIdentity({ a: 1 }, "f").ok, false);
    assert.equal(requireStringIdentity("ok", "f").ok, true);
  });
});
