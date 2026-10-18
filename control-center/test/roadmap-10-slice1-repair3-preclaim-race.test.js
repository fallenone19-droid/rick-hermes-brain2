/**
 * Roadmap #10 Slice-1 Repair-3 —
 * NEW_CHAT_PRECLAIM_THREAD_REBIND_RACE + DETACHED_OBS hard capacity.
 *
 * Deterministic barrier tests (P1–P10) and capacity tests (C1–C7).
 * Does not undo Repair 1/2. MERGED=NO.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
  CHAT_REQUEST_NOT_ACCEPTED_YET,
  CHAT_STALE_THREAD,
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
  claimOrGetChatRequest,
  computeMessageBindHash,
  tryBeginChatRequestExecution,
  mintClientRequestId,
  getChatRequestByClientId,
  CHAT_ACTIVE_THREAD_CHANGED,
} from "../lib/chat-request-lifecycle.js";
import * as Life from "../lib/rick-chat-ux-lifecycle.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function creq(tag) {
  return `creq_r3_${Date.now().toString(36)}_${tag}_${Math.random().toString(36).slice(2, 8)}`;
}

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

describe("Roadmap #10 Slice-1 Repair-3 preclaim race (P1–P10)", () => {
  let DATA_DIR;
  let origFetch;
  let stage2aExecCount;

  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r10-r3-"));
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    process.env.OLLAMA_API_KEY = "test-key-not-real";
    closeDb();
    runMigrations();
    setRickChatPreClaimHookForTests(null);
    origFetch = globalThis.fetch;
    stage2aExecCount = 0;
    globalThis.fetch = async () => {
      stage2aExecCount += 1;
      return {
        ok: true,
        status: 200,
        async text() {
          return "";
        },
        async json() {
          return { choices: [{ message: { content: "PROVIDER_REPLY_R3" } }] };
        },
      };
    };
  });

  afterEach(() => {
    setRickChatPreClaimHookForTests(null);
    globalThis.fetch = origFetch;
    closeDb();
    if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
    DATA_DIR = null;
    delete process.env.OLLAMA_API_KEY;
  });

  it("P1–P3: New Chat while send paused pre-claim → NOT_ACCEPTED_YET; no archive; RA not on B", async () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "seed A for race");
    const ra = creq("p1");
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    let barrierHit = false;
    setRickChatPreClaimHookForTests(async () => {
      barrierHit = true;
      await gate;
    });

    const sendPromise = sendRickChat({
      message: "RA preclaim race message ordinary chat only",
      clientRequestId: ra,
      expectedThreadId: LEGACY_PRIMARY_THREAD_ID,
      tenantOpts: {},
    });

    // Wait until send is paused BEFORE durable claim.
    for (let i = 0; i < 50 && !barrierHit; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(barrierHit, true, "P1: pre-claim barrier hit");
    assert.equal(
      getChatRequestByClientId(ra),
      undefined,
      "P1: RA not yet claimed",
    );

    // P2: real New Chat path with coordination hint while send paused.
    let newChatErr = null;
    try {
      performNewChat({
        tenantBindKey: LEGACY_TENANT_BIND_KEY,
        coordinatingClientRequestId: ra,
      });
    } catch (e) {
      newChatErr = e;
    }
    assert.ok(newChatErr, "P2/P3: New Chat must fail closed");
    assert.equal(newChatErr.code, CHAT_REQUEST_NOT_ACCEPTED_YET);
    assert.equal(
      getChatThreadById(LEGACY_PRIMARY_THREAD_ID).status,
      THREAD_STATUS_ACTIVE,
      "P3: A not archived",
    );
    assert.equal(
      resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id,
      LEGACY_PRIMARY_THREAD_ID,
      "P3: active pointer unchanged",
    );

    release();
    const result = await sendPromise;
    assert.equal(result.ok, true);
    const row = getChatRequestByClientId(ra);
    assert.ok(row);
    assert.equal(row.thread_id, LEGACY_PRIMARY_THREAD_ID);
    assert.notEqual(
      resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id ===
        LEGACY_PRIMARY_THREAD_ID && row.thread_id !== LEGACY_PRIMARY_THREAD_ID,
      true,
    );
  });

  it("P4: accept RA on A first, then New Chat succeeds; RA remains on A", async () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "seed A p4");
    const ra = creq("p4");
    const result = await sendRickChat({
      message: "P4 RA binds A first ordinary chat only",
      clientRequestId: ra,
      expectedThreadId: LEGACY_PRIMARY_THREAD_ID,
      tenantOpts: {},
    });
    assert.equal(result.ok, true);
    assert.equal(getChatRequestByClientId(ra).thread_id, LEGACY_PRIMARY_THREAD_ID);

    const neu = performNewChat({
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      coordinatingClientRequestId: ra,
    });
    assert.equal(neu.noop, false);
    assert.equal(
      getChatThreadById(LEGACY_PRIMARY_THREAD_ID).status,
      THREAD_STATUS_ARCHIVED,
    );
    assert.notEqual(neu.createdThreadId, LEGACY_PRIMARY_THREAD_ID);
    assert.equal(getChatRequestByClientId(ra).thread_id, LEGACY_PRIMARY_THREAD_ID);
  });

  it("P5/P6: New Chat commits first; delayed send with expectedThreadId=A fails typed; nothing on B", async () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "seed A p5");
    const ra = creq("p5");
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    let barrierHit = false;
    setRickChatPreClaimHookForTests(async () => {
      barrierHit = true;
      await gate;
    });

    const sendPromise = sendRickChat({
      message: "P5 delayed RA must not bind B",
      clientRequestId: ra,
      expectedThreadId: LEGACY_PRIMARY_THREAD_ID,
      tenantOpts: {},
    });
    for (let i = 0; i < 50 && !barrierHit; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(barrierHit, true);

    // Force New Chat WITHOUT coordination (permitted conflict model for P5).
    const neu = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.equal(neu.noop, false);
    const threadB = neu.createdThreadId;
    assert.equal(getChatThreadById(LEGACY_PRIMARY_THREAD_ID).status, THREAD_STATUS_ARCHIVED);
    assert.equal(
      resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id,
      threadB,
    );

    const msgsBBefore = countThreadMessages(threadB);
    const providerBefore = stage2aExecCount;

    release();
    let sendErr = null;
    try {
      await sendPromise;
    } catch (e) {
      sendErr = e;
    }
    assert.ok(sendErr, "P5: delayed send must fail");
    assert.equal(sendErr.code, CHAT_STALE_THREAD);
    assert.equal(sendErr.aliasCode, CHAT_ACTIVE_THREAD_CHANGED);
    assert.equal(sendErr.executed, false);

    // P6 proofs
    assert.equal(getChatRequestByClientId(ra), undefined, "no chat_request RA on B");
    assert.equal(countThreadMessages(threadB), msgsBBefore, "no user msg on B");
    const asstB = getDbInternal()
      .prepare(
        `SELECT COUNT(*) AS n FROM chat_messages WHERE thread_id = ? AND role = 'assistant'`,
      )
      .get(threadB);
    assert.equal(asstB.n, 0, "no assistant on B");
    assert.equal(stage2aExecCount, providerBefore, "no provider execution on B");
    // No CHAT_SEND false completion: request never claimed / never completed.
    assert.equal(getChatRequestByClientId(ra), undefined);
    const anyRaMsg = getDbInternal()
      .prepare(
        `SELECT COUNT(*) AS n FROM chat_messages WHERE content LIKE ?`,
      )
      .get("%P5 delayed RA must not bind B%");
    assert.equal(anyRaMsg.n, 0, "RA user text never persisted");
  });

  it("P7/P8: expectedThreadId is compare-only; forged/archived id grants no authority", async () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "seed p7");
    const neu = performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    const threadB = neu.createdThreadId;

    // Forged expectedThreadId pointing at archived A — cannot select A; mismatches B.
    await assert.rejects(
      () =>
        sendRickChat({
          message: "forge expectedThreadId to archived A",
          clientRequestId: creq("p7"),
          expectedThreadId: LEGACY_PRIMARY_THREAD_ID,
          threadId: LEGACY_PRIMARY_THREAD_ID, // also ignored for write target
          tenantOpts: {},
        }),
      (e) => e && e.code === CHAT_STALE_THREAD,
    );
    assert.equal(
      resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id,
      threadB,
    );

    // Matching expectedThreadId=B works; threadId forge to A ignored.
    const ok = await sendRickChat({
      message: "honest expectedThreadId B",
      clientRequestId: creq("p8"),
      expectedThreadId: threadB,
      threadId: LEGACY_PRIMARY_THREAD_ID,
      tenantOpts: {},
    });
    assert.equal(ok.userMessage.thread_id, threadB);
  });

  it("P9: coordinatingClientRequestId cannot select which thread is archived", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "seed p9");
    const ra = creq("p9");
    const hash = computeMessageBindHash({
      threadId: LEGACY_PRIMARY_THREAD_ID,
      message: "coord",
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
    });
    claimOrGetChatRequest({
      clientRequestId: ra,
      threadId: LEGACY_PRIMARY_THREAD_ID,
      messageBindHash: hash,
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      insertUserMessage: () =>
        insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "coord"),
    });
    tryBeginChatRequestExecution(getChatRequestByClientId(ra));

    // Repair-4: forged expectedThreadId fails closed — never selects archive target.
    assert.throws(
      () =>
        performNewChat({
          tenantBindKey: LEGACY_TENANT_BIND_KEY,
          coordinatingClientRequestId: ra,
          threadId: "cc_thr_forged_archive_target",
          expectedThreadId: "cc_thr_forged_archive_target",
        }),
      (e) => e && e.code === CHAT_STALE_THREAD,
    );
    assert.equal(
      resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id,
      LEGACY_PRIMARY_THREAD_ID,
    );

    // Matching expected + forged threadId — server still archives trusted ACTIVE only.
    const neu = performNewChat({
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      coordinatingClientRequestId: ra,
      threadId: "cc_thr_forged_archive_target",
      expectedThreadId: LEGACY_PRIMARY_THREAD_ID,
    });
    assert.equal(neu.archivedThreadId, LEGACY_PRIMARY_THREAD_ID);
    assert.notEqual(neu.archivedThreadId, "cc_thr_forged_archive_target");
  });

  it("P10: stale-thread conflict → decideAfterChatPost clear_rejected, no auto retry", () => {
    const id = creq("p10");
    const dec = Life.decideAfterChatPost({
      clientRequestId: id,
      err: null,
      res: { status: 409 },
      data: {
        errorCode: CHAT_STALE_THREAD,
        error: CHAT_STALE_THREAD,
        executed: false,
      },
      postInitiated: true,
    });
    assert.equal(dec.action, "clear_rejected");
    assert.equal(dec.clearIdentity, true);
    assert.equal(dec.autoRetry, false);
    assert.equal(dec.mintReplacementId, false);
    assert.equal(dec.staleThread, true);
    assert.notEqual(dec.action, "observe_ambiguous");
    assert.notEqual(dec.action, "poll_status");
  });

  it("authority walls unchanged after Repair-3", () => {
    assert.equal(CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY, false);
    assert.equal(CHAT_CAN_BYPASS_AUTHORITY, false);
    assert.equal(CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL, false);
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
    assert.equal(CHAT_THREAD_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(CHAT_THREAD_WALLS.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
    assert.equal(CHAT_THREAD_WALLS.AUTHORITY_EXPANSION, "NO");
    assert.equal(CHAT_THREAD_WALLS.ROADMAP_ITEM_11, "NOT_STARTED");
    const ux = fs.readFileSync(path.join(ROOT, "public/rick-chat-ux.js"), "utf8");
    assert.match(ux, /expectedThreadId/);
    assert.match(ux, /coordinatingClientRequestId/);
    assert.match(ux, /decideNewChatClientGate|decideDetachCapacityForNewChat/);
    assert.doesNotMatch(ux, /<input(?![^>]*id=["']chat-file-input["'])[^>]*type=["']file["']|image upload/i);
  });
});

describe("Roadmap #10 Slice-1 Repair-3 detached capacity (C1–C7)", () => {
  it("C1: 0..15 nonterminal detached → upsert ok", () => {
    const storage = memoryStorage();
    for (let i = 0; i < 16; i++) {
      const r = Life.upsertDetachedObservation(storage, {
        clientRequestId: creq("c1_" + i),
        threadId: "thr_" + i,
        state: i % 2 === 0 ? "RUNNING" : "QUEUED",
      });
      assert.equal(r.ok, true, "i=" + i);
    }
    assert.equal(
      Life.countNonterminalDetached(Life.loadDetachedObservations(storage)),
      16,
    );
  });

  it("C2: 17th nonterminal blocked; New Chat capacity gate fails before mutation", () => {
    const storage = memoryStorage();
    const ids = [];
    for (let i = 0; i < 16; i++) {
      const id = creq("c2_" + i);
      ids.push(id);
      assert.equal(
        Life.upsertDetachedObservation(storage, {
          clientRequestId: id,
          threadId: "thr_" + i,
          state: "RUNNING",
        }).ok,
        true,
      );
    }
    const r17 = Life.upsertDetachedObservation(storage, {
      clientRequestId: creq("c2_17"),
      threadId: "thr_17",
      state: "RUNNING",
    });
    assert.equal(r17.ok, false);
    assert.equal(r17.code, Life.CHAT_DETACHED_OBS_CAPACITY_FULL);
    assert.equal(
      Life.countNonterminalDetached(Life.loadDetachedObservations(storage)),
      16,
    );
    for (const id of ids) {
      assert.ok(Life.getDetachedObservation(storage, id), "no drop " + id);
    }

    const cap = Life.decideDetachCapacityForNewChat({
      storage,
      active: { clientRequestId: creq("c2_active"), state: "RUNNING" },
    });
    assert.equal(cap.allow, false);
    assert.equal(cap.code, Life.CHAT_DETACHED_OBS_CAPACITY_FULL);
  });

  it("C3: terminal entries pruned to create room", () => {
    const storage = memoryStorage();
    for (let i = 0; i < 15; i++) {
      Life.upsertDetachedObservation(storage, {
        clientRequestId: creq("c3p_" + i),
        threadId: "t",
        state: "RUNNING",
      });
    }
    const termId = creq("c3term");
    // Insert as RUNNING then mark terminal via verified-status path (Repair-10).
    Life.upsertDetachedObservation(storage, {
      clientRequestId: termId,
      threadId: "t",
      state: "RUNNING",
    });
    const cur = Life.getDetachedObservation(storage, termId);
    assert.equal(
      Life.upsertDetachedObservation(
        storage,
        { ...cur, state: "COMPLETED" },
        { allowVerifiedTerminal: true },
      ).ok,
      true,
    );
    assert.equal(Life.countNonterminalDetached(Life.loadDetachedObservations(storage)), 15);
    Life.pruneTerminalDetachedObservations(storage);
    assert.equal(Life.getDetachedObservation(storage, termId), null);
    const neu = Life.upsertDetachedObservation(storage, {
      clientRequestId: creq("c3new"),
      threadId: "t2",
      state: "RUNNING",
    });
    assert.equal(neu.ok, true);
    assert.ok(
      Life.countNonterminalDetached(Life.loadDetachedObservations(storage)) <=
        Life.DETACHED_OBS_MAX,
    );
  });

  it("C4: UNKNOWN counts as nonterminal and is never silently evicted", () => {
    const storage = memoryStorage();
    for (let i = 0; i < 15; i++) {
      Life.upsertDetachedObservation(storage, {
        clientRequestId: creq("c4_" + i),
        threadId: "t",
        state: "RUNNING",
      });
    }
    const unk = creq("c4unk");
    assert.equal(
      Life.upsertDetachedObservation(storage, {
        clientRequestId: unk,
        threadId: "t",
        state: "UNKNOWN",
      }).ok,
      true,
    );
    const blocked = Life.upsertDetachedObservation(storage, {
      clientRequestId: creq("c4more"),
      threadId: "t",
      state: "RUNNING",
    });
    assert.equal(blocked.ok, false);
    assert.ok(Life.getDetachedObservation(storage, unk));
    assert.equal(Life.getDetachedObservation(storage, unk).state, "UNKNOWN");
  });

  it("C5: unrecognized/future state is pending fail-closed capacity", () => {
    const storage = memoryStorage();
    for (let i = 0; i < 15; i++) {
      Life.upsertDetachedObservation(storage, {
        clientRequestId: creq("c5_" + i),
        threadId: "t",
        state: "RUNNING",
      });
    }
    const fut = creq("c5fut");
    assert.equal(
      Life.upsertDetachedObservation(storage, {
        clientRequestId: fut,
        threadId: "t",
        state: "FUTURE_STATE_X",
      }).ok,
      true,
    );
    assert.equal(
      Life.upsertDetachedObservation(storage, {
        clientRequestId: creq("c5x"),
        threadId: "t",
        state: "RUNNING",
      }).ok,
      false,
    );
    assert.ok(Life.getDetachedObservation(storage, fut));
  });

  it("C6: storage write failure while detach required → New Chat capacity deny", () => {
    const broken = {
      getItem() {
        return null;
      },
      setItem() {
        throw new Error("quota");
      },
      removeItem() {},
    };
    // Repair-4: soft probe removed from capacity count gate; staging proves
    // the actual detached JSON can be persisted before /api/chat/new.
    const staged = Life.stageDetachedObservationBeforeNewChat(broken, {
      active: { clientRequestId: creq("c6"), state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    assert.equal(staged.ok, false);
    assert.equal(staged.code, Life.CHAT_DETACHED_OBS_STORAGE_FAILED);

    // No nonterminal active → may proceed even if storage broken.
    const ok = Life.decideDetachCapacityForNewChat({
      storage: broken,
      active: null,
    });
    assert.equal(ok.allow, true);
  });

  it("C7: collection nonterminal length never exceeds DETACHED_OBS_MAX after success", () => {
    const storage = memoryStorage();
    for (let i = 0; i < 40; i++) {
      Life.upsertDetachedObservation(storage, {
        clientRequestId: creq("c7_" + i),
        threadId: "t",
        state: "RUNNING",
      });
    }
    const n = Life.countNonterminalDetached(Life.loadDetachedObservations(storage));
    assert.ok(n <= Life.DETACHED_OBS_MAX, "n=" + n);
    assert.equal(n, Life.DETACHED_OBS_MAX);
  });
});
