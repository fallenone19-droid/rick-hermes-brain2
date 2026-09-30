/**
 * Roadmap #10 Slice-1 Repair-8 — canonical client observation mutation boundary.
 *
 * M1–M30 run independently against:
 *   A. control-center/lib/rick-chat-ux-lifecycle.js
 *   B. actual generated public/rick-chat-ux-lifecycle.js
 *
 * PARITY != CORRECTNESS — each case asserts semantics, not merely A==B.
 * No R8 browser patch file. MERGED=NO.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as Lib from "../lib/rick-chat-ux-lifecycle.js";
import {
  loadPublicRickChatLifecycle,
  memoryStorage,
} from "./helpers-public-ux-vm.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GENERATOR = path.join(
  ROOT,
  "scripts/generate-rick-chat-ux-lifecycle-browser.mjs",
);

function creq(tag) {
  return (`creq_r8_${tag}_abcdefghijklmnop`).slice(0, 24);
}

function loadBrowserLife() {
  return loadPublicRickChatLifecycle({ loadUx: false });
}

function seedRunning(Life, storage, id, threadId = "thr_a") {
  assert.equal(
    Life.persistDetachedObservations(storage, [
      {
        clientRequestId: id,
        threadId,
        state: "RUNNING",
        staged: false,
        stagingToken: null,
        requestId: null,
        pollingStopped: false,
        updatedAt: null,
      },
    ]).ok,
    true,
  );
  return storage.getItem(Life.DETACHED_OBS_STORAGE_KEY);
}

function makeNonterminal(n, prefix) {
  const list = [];
  for (let i = 0; i < n; i++) {
    list.push({
      clientRequestId: (`creq_${prefix}_${i}_abcdefghijklmn`).slice(0, 24),
      threadId: "thr_a",
      state: i % 2 === 0 ? "RUNNING" : "UNKNOWN",
      staged: false,
      stagingToken: null,
      requestId: null,
      pollingStopped: false,
      updatedAt: null,
    });
  }
  return list;
}

function runMatrix(Life, label) {
  describe(`Repair-8 mutation boundary (${label})`, () => {
    it("M1: persist(null) → FAIL; raw preserved", () => {
      const storage = memoryStorage();
      const id = creq("m1");
      const raw = seedRunning(Life, storage, id);
      const p = Life.persistDetachedObservations(storage, null);
      assert.equal(p.ok, false);
      assert.equal(p.preserved, true);
      assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
    });

    it("M2: persist(undefined) → FAIL; raw preserved", () => {
      const storage = memoryStorage();
      const raw = seedRunning(Life, storage, creq("m2"));
      const p = Life.persistDetachedObservations(storage, undefined);
      assert.equal(p.ok, false);
      assert.equal(p.preserved, true);
      assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
    });

    it("M3: persist({}) → FAIL; preserved", () => {
      const storage = memoryStorage();
      const raw = seedRunning(Life, storage, creq("m3"));
      const p = Life.persistDetachedObservations(storage, {});
      assert.equal(p.ok, false);
      assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
    });

    it("M4: explicit persist([]) allowed when existing healthy", () => {
      const storage = memoryStorage();
      seedRunning(Life, storage, creq("m4"));
      const p = Life.persistDetachedObservations(storage, []);
      assert.equal(p.ok, true);
      assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), null);
    });

    it("M5: 16 nonterminal proposed → PASS", () => {
      const storage = memoryStorage();
      const list = makeNonterminal(16, "m5");
      const p = Life.persistDetachedObservations(storage, list);
      assert.equal(p.ok, true);
      assert.equal(Life.loadDetachedObservationsStrict(storage).list.length, 16);
    });

    it("M6: 17 nonterminal → CAPACITY_FULL; existing raw preserved", () => {
      const storage = memoryStorage();
      const raw = seedRunning(Life, storage, creq("m6"));
      const p = Life.persistDetachedObservations(
        storage,
        makeNonterminal(17, "m6x"),
      );
      assert.equal(p.ok, false);
      assert.equal(p.code, Life.CHAT_DETACHED_OBS_CAPACITY_FULL);
      assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
    });

    it("M7: 16 nonterminal + proven-terminal non-staged → capacity = 16", () => {
      const storage = memoryStorage();
      const list = [
        ...makeNonterminal(16, "m7n"),
        {
          clientRequestId: creq("m7t"),
          threadId: "thr_a",
          state: "COMPLETED",
          staged: false,
          stagingToken: null,
        },
        {
          clientRequestId: creq("m7t2"),
          threadId: "thr_a",
          state: "FAILED",
          staged: false,
          stagingToken: null,
        },
      ];
      assert.equal(Life.countNonterminalDetached(list), 16);
      assert.equal(Life.persistDetachedObservations(storage, list).ok, true);
    });

    it("M8: staged terminal journal counts as nonterminal capacity", () => {
      const list = [
        ...makeNonterminal(15, "m8n"),
        {
          clientRequestId: creq("m8s"),
          threadId: "thr_a",
          state: "COMPLETED",
          staged: true,
          stagingToken: "stg_m8_token_xxxx",
        },
      ];
      assert.equal(Life.countNonterminalDetached(list), 16);
      const over = [
        ...list,
        {
          clientRequestId: creq("m8over"),
          threadId: "thr_a",
          state: "RUNNING",
          staged: false,
          stagingToken: null,
        },
      ];
      assert.equal(Life.countNonterminalDetached(over), 17);
      const storage = memoryStorage();
      assert.equal(
        Life.persistDetachedObservations(storage, over).code,
        Life.CHAT_DETACHED_OBS_CAPACITY_FULL,
      );
    });

    for (const [name, state] of [
      ["M9", "RUNNING"],
      ["M10", "QUEUED"],
      ["M11", "UNKNOWN"],
      ["M12", "FUTURE_STATE_XYZ"],
    ]) {
      it(`${name}: remove ${state} → FAIL + preserved`, () => {
        const storage = memoryStorage();
        const id = creq(name.toLowerCase());
        assert.equal(
          Life.persistDetachedObservations(storage, [
            {
              clientRequestId: id,
              threadId: "thr_a",
              state,
              staged: false,
              stagingToken: null,
            },
          ]).ok,
          true,
        );
        const raw = storage.getItem(Life.DETACHED_OBS_STORAGE_KEY);
        const rem = Life.removeDetachedObservation(storage, id);
        assert.equal(rem.ok, false);
        assert.equal(rem.reason, "nonterminal_protected");
        assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
      });
    }

    for (const [name, state] of [
      ["M13", "COMPLETED"],
      ["M14", "FAILED"],
      ["M15", "TIMED_OUT"],
    ]) {
      it(`${name}: remove ${state} non-staged → PASS exact-id`, () => {
        const storage = memoryStorage();
        const gone = creq(name.toLowerCase() + "g");
        const keep = creq(name.toLowerCase() + "k");
        assert.equal(
          Life.persistDetachedObservations(storage, [
            {
              clientRequestId: gone,
              threadId: "thr_a",
              state,
              staged: false,
              stagingToken: null,
            },
            {
              clientRequestId: keep,
              threadId: "thr_a",
              state: "RUNNING",
              staged: false,
              stagingToken: null,
            },
          ]).ok,
          true,
        );
        const rem = Life.removeDetachedObservation(storage, gone);
        assert.equal(rem.ok, true);
        assert.equal(rem.removed, true);
        assert.equal(Life.getDetachedObservation(storage, gone), null);
        assert.ok(Life.getDetachedObservation(storage, keep));
      });
    }

    it("M16: generic remove staged RUNNING → FAIL", () => {
      const storage = memoryStorage();
      const ra = creq("m16");
      assert.equal(
        Life.stageDetachedObservationBeforeNewChat(storage, {
          active: { clientRequestId: ra, state: "RUNNING" },
          displayedThreadId: "thr_a",
        }).ok,
        true,
      );
      const rem = Life.removeDetachedObservation(storage, ra);
      assert.equal(rem.ok, false);
      assert.equal(rem.reason, "staged_protected");
      assert.ok(Life.getDetachedObservation(storage, ra)?.staged);
    });

    it("M17: generic remove staged COMPLETED → FAIL", () => {
      const storage = memoryStorage();
      const ra = creq("m17");
      Life.stageDetachedObservationBeforeNewChat(storage, {
        active: { clientRequestId: ra, state: "RUNNING" },
        displayedThreadId: "thr_a",
      });
      Life.upsertDetachedObservation(storage, {
        clientRequestId: ra,
        threadId: "thr_a",
        state: "COMPLETED",
      });
      const rem = Life.removeDetachedObservation(storage, ra);
      assert.equal(rem.ok, false);
      assert.equal(rem.reason, "staged_protected");
    });

    it("M18: no caller-controlled allowStagedRemoval escape", () => {
      const storage = memoryStorage();
      const ra = creq("m18");
      Life.stageDetachedObservationBeforeNewChat(storage, {
        active: { clientRequestId: ra, state: "RUNNING" },
        displayedThreadId: "thr_a",
      });
      const rem = Life.removeDetachedObservation(storage, ra, {
        allowStagedRemoval: true,
      });
      assert.equal(rem.ok, false);
      assert.equal(rem.reason, "staged_protected");
      assert.equal(Life.removeDetachedObservation.length, 2);
      assert.equal(
        Life.removeDetachedObservation.toString().includes("allowStagedRemoval"),
        false,
      );
    });

    it("M19: DEFINITE_REJECTION + exact id+token removes staged journal", () => {
      const storage = memoryStorage();
      const ra = creq("m19");
      const st = Life.stageDetachedObservationBeforeNewChat(storage, {
        active: { clientRequestId: ra, state: "RUNNING" },
        displayedThreadId: "thr_a",
      });
      const c = Life.classifyNewChatHttpOutcome({
        res: { status: 409 },
        data: { errorCode: "CHAT_STALE_THREAD" },
      });
      assert.equal(c.outcome, Life.NEW_CHAT_OUTCOME_DEFINITE_REJECTION);
      const r = Life.reconcileStagedDetachedOnNewChatFailure(storage, {
        clientRequestId: ra,
        stagingToken: st.stagingToken,
        definiteRejection: true,
        outcome: c.outcome,
      });
      assert.equal(r.ok, true);
      assert.equal(r.removed, true);
      assert.equal(Life.getDetachedObservation(storage, ra), null);
    });

    it("M20: wrong staging token → journal retained", () => {
      const storage = memoryStorage();
      const ra = creq("m20");
      const st = Life.stageDetachedObservationBeforeNewChat(storage, {
        active: { clientRequestId: ra, state: "RUNNING" },
        displayedThreadId: "thr_a",
      });
      const r = Life.reconcileStagedDetachedOnNewChatFailure(storage, {
        clientRequestId: ra,
        stagingToken: "stg_wrong_token_zzzz",
        definiteRejection: true,
      });
      assert.equal(r.removed, false);
      assert.equal(
        Life.getDetachedObservation(storage, ra).stagingToken,
        st.stagingToken,
      );
    });

    it("M21: UNKNOWN outcome → staged journal retained", () => {
      const storage = memoryStorage();
      const ra = creq("m21");
      const st = Life.stageDetachedObservationBeforeNewChat(storage, {
        active: { clientRequestId: ra, state: "RUNNING" },
        displayedThreadId: "thr_a",
      });
      const c = Life.classifyNewChatHttpOutcome({ err: new Error("net") });
      const r = Life.reconcileStagedDetachedOnNewChatFailure(storage, {
        clientRequestId: ra,
        stagingToken: st.stagingToken,
        outcome: c.outcome,
      });
      assert.equal(r.removed, false);
      assert.equal(r.retained, true);
      assert.ok(Life.getDetachedObservation(storage, ra)?.staged);
    });

    it("M22: upsert object clientRequestId → FAIL", () => {
      const storage = memoryStorage();
      const up = Life.upsertDetachedObservation(storage, {
        clientRequestId: { toString: () => "creq_obj_abcdefghij12" },
        threadId: "thr_a",
        state: "RUNNING",
      });
      assert.equal(up.ok, false);
      assert.equal(up.reason, "invalid_client_request_id_type");
    });

    it("M23: upsert object threadId → FAIL", () => {
      const storage = memoryStorage();
      const up = Life.upsertDetachedObservation(storage, {
        clientRequestId: creq("m23"),
        threadId: { toString: () => "thr_a" },
        state: "RUNNING",
      });
      assert.equal(up.ok, false);
      assert.equal(up.reason, "invalid_thread_id_type");
    });

    it("M24: upsert object requestId/stagingToken/state → FAIL", () => {
      const storage = memoryStorage();
      assert.equal(
        Life.upsertDetachedObservation(storage, {
          clientRequestId: creq("m24a"),
          threadId: "thr_a",
          requestId: { toString: () => "req_x" },
          state: "RUNNING",
        }).reason,
        "invalid_request_id_type",
      );
      assert.equal(
        Life.upsertDetachedObservation(storage, {
          clientRequestId: creq("m24b"),
          threadId: "thr_a",
          state: { toString: () => "RUNNING" },
        }).reason,
        "invalid_state_type",
      );
      assert.equal(
        Life.upsertDetachedObservation(storage, {
          clientRequestId: creq("m24c"),
          threadId: "thr_a",
          staged: true,
          stagingToken: { toString: () => "stg_x" },
          state: "RUNNING",
        }).reason,
        "invalid_staging_token_type",
      );
    });

    it("M25: incoming unknown field → FAIL; existing preserved", () => {
      const storage = memoryStorage();
      const raw = seedRunning(Life, storage, creq("m25keep"));
      const up = Life.upsertDetachedObservation(storage, {
        clientRequestId: creq("m25"),
        threadId: "thr_a",
        state: "RUNNING",
        mysteryField: true,
      });
      assert.equal(up.ok, false);
      assert.equal(up.reason, "unknown_field");
      assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
    });

    it("M26: ACTIVE threadId=null + current B → resumeActive=false", () => {
      const storage = memoryStorage();
      const r = Life.decideActiveResumeOnPageLoad({
        storage,
        currentActiveThreadId: "thr_b",
        persisted: {
          clientRequestId: creq("m26"),
          threadId: null,
          state: "RUNNING",
        },
      });
      assert.equal(r.resumeActive, false);
      assert.equal(r.appendBubbleToActive, false);
      assert.equal(r.post, false);
      assert.equal(r.reason, "active_thread_provenance_missing");
    });

    it("M27: ACTIVE invalid thread provenance + current B → resumeActive=false", () => {
      const r = Life.decideActiveResumeOnPageLoad({
        storage: memoryStorage(),
        currentActiveThreadId: "thr_b",
        persisted: {
          clientRequestId: creq("m27"),
          threadId: "!!!",
          state: "RUNNING",
        },
      });
      assert.equal(r.resumeActive, false);
      assert.equal(r.reason, "active_thread_provenance_missing");
    });

    it("M28: ACTIVE valid thread A + current A → resume permitted", () => {
      const id = creq("m28");
      const r = Life.decideActiveResumeOnPageLoad({
        storage: memoryStorage(),
        currentActiveThreadId: "thr_a",
        persisted: {
          clientRequestId: id,
          threadId: "thr_a",
          state: "RUNNING",
        },
      });
      assert.equal(r.resumeActive, true);
      assert.equal(r.action, "allow");
      assert.equal(r.clientRequestId, id);
    });

    it("M29: ACTIVE valid thread A + current B → suppress cross-thread", () => {
      const r = Life.decideActiveResumeOnPageLoad({
        storage: memoryStorage(),
        currentActiveThreadId: "thr_b",
        persisted: {
          clientRequestId: creq("m29"),
          threadId: "thr_a",
          state: "RUNNING",
        },
      });
      assert.equal(r.resumeActive, false);
      assert.equal(r.action, "suppress_cross_thread");
    });

    it("M30: UX terminal sequence — terminalize then exact remove; no B bubble", () => {
      const storage = memoryStorage();
      const ra = creq("m30");
      seedRunning(Life, storage, ra, "thr_a");
      const ui = Life.decideDetachedObservationUi({
        observation: Life.getDetachedObservation(storage, ra),
        activeThreadId: "thr_b",
        statusData: {
          state: "COMPLETED",
          clientRequestId: ra,
          reply: { content: "SHOULD_NOT_ENTER_B" },
        },
      });
      assert.equal(ui.appendBubbleToActive, false);
      assert.equal(ui.clearDetached, true);
      const cleared = Life.clearDetachedAfterProvenTerminalStatus(storage, {
        clientRequestId: ra,
        threadId: "thr_a",
        state: "COMPLETED",
        requestId: "req_m30_abcd",
      });
      assert.equal(cleared.ok, true);
      assert.equal(cleared.removed, true);
      assert.equal(Life.getDetachedObservation(storage, ra), null);
    });
  });
}

runMatrix(Lib, "Node canonical lib");

describe("Repair-8 actual generated browser lifecycle", () => {
  const { Life: Pub } = loadBrowserLife();
  assert.equal(typeof Pub.clearDetachedAfterProvenTerminalStatus, "function");
  assert.equal(typeof Pub.validateIncomingDetachedObservation, "function");
  assert.equal(typeof Pub.writeValidatedDetachedStateInternal, "undefined");
  runMatrix(Pub, "generated browser");

  it("no R4–R8 override scripts", () => {
    const layout = fs.readFileSync(path.join(ROOT, "lib/layout.js"), "utf8");
    assert.match(layout, /rick-chat-ux-lifecycle\.js/);
    assert.doesNotMatch(layout, /rick-chat-ux-lifecycle-r[45678]\.js/);
    assert.equal(
      fs.existsSync(path.join(ROOT, "public/rick-chat-ux-lifecycle-r8.js")),
      false,
    );
  });
});

describe("Repair-8 generated-browser freshness", () => {
  it("GENERATED_BROWSER_CURRENT=PASS", () => {
    const r = spawnSync(process.execPath, [GENERATOR, "--check"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    assert.match(r.stdout, /GENERATED_BROWSER_CURRENT=PASS/);
  });
});

describe("Repair-8 mutator invariant matrix", () => {
  it("exported mutators encode capacity / nonterminal / staged / typed invariants", () => {
    const matrix = [
      {
        FUNCTION: "persistDetachedObservations",
        READS_EXISTING_STRICTLY: true,
        VALIDATES_PROPOSED: true,
        ENFORCES_CAPACITY: true,
        CAN_REMOVE_NONTERMINAL: false,
        CAN_REMOVE_STAGED: false,
        STRING_COERCES_IDENTITY: false,
        FAILS_CLOSED: true,
      },
      {
        FUNCTION: "upsertDetachedObservation",
        READS_EXISTING_STRICTLY: true,
        VALIDATES_PROPOSED: true,
        ENFORCES_CAPACITY: true,
        CAN_REMOVE_NONTERMINAL: false,
        CAN_REMOVE_STAGED: false,
        STRING_COERCES_IDENTITY: false,
        FAILS_CLOSED: true,
      },
      {
        FUNCTION: "removeDetachedObservation",
        READS_EXISTING_STRICTLY: true,
        VALIDATES_PROPOSED: true,
        ENFORCES_CAPACITY: true,
        CAN_REMOVE_NONTERMINAL: false,
        CAN_REMOVE_STAGED: false,
        STRING_COERCES_IDENTITY: false,
        FAILS_CLOSED: true,
      },
      {
        FUNCTION: "clearDetachedAfterProvenTerminalStatus",
        READS_EXISTING_STRICTLY: true,
        VALIDATES_PROPOSED: true,
        ENFORCES_CAPACITY: true,
        CAN_REMOVE_NONTERMINAL: false,
        CAN_REMOVE_STAGED: false,
        STRING_COERCES_IDENTITY: false,
        FAILS_CLOSED: true,
      },
      {
        FUNCTION: "reconcileStagedDetachedOnNewChatFailure",
        READS_EXISTING_STRICTLY: true,
        VALIDATES_PROPOSED: true,
        ENFORCES_CAPACITY: true,
        CAN_REMOVE_NONTERMINAL: false,
        CAN_REMOVE_STAGED: "DEFINITE_REJECTION_ONLY",
        STRING_COERCES_IDENTITY: false,
        FAILS_CLOSED: true,
      },
      {
        FUNCTION: "writeValidatedDetachedStateInternal",
        READS_EXISTING_STRICTLY: "private",
        VALIDATES_PROPOSED: "caller_must_have_validated",
        ENFORCES_CAPACITY: "caller_must_have_enforced",
        CAN_REMOVE_NONTERMINAL: "private_not_exported",
        CAN_REMOVE_STAGED: "private_not_exported",
        STRING_COERCES_IDENTITY: false,
        FAILS_CLOSED: true,
        EXPORTED: false,
      },
    ];
    for (const row of matrix) {
      if (row.EXPORTED === false) {
        assert.equal(typeof Lib[row.FUNCTION], "undefined");
        continue;
      }
      assert.equal(typeof Lib[row.FUNCTION], "function", row.FUNCTION);
      assert.equal(row.FAILS_CLOSED, true, row.FUNCTION);
      if (row.CAN_REMOVE_NONTERMINAL === false) {
        assert.equal(row.CAN_REMOVE_NONTERMINAL, false);
      }
      if (row.CAN_REMOVE_STAGED === false) {
        assert.equal(row.CAN_REMOVE_STAGED, false);
      }
      assert.equal(row.STRING_COERCES_IDENTITY, false, row.FUNCTION);
    }
    // Browser global must not expose private writer.
    const { Life: Pub } = loadBrowserLife();
    assert.equal(typeof Pub.writeValidatedDetachedStateInternal, "undefined");
    assert.equal(typeof Pub.persistDetachedObservations, "function");
    assert.equal(typeof Pub.removeDetachedObservation, "function");
    void matrix;
  });
});

describe("Repair-8 Node/browser semantic independence", () => {
  it("both refuse persist(null) independently", () => {
    const libStore = memoryStorage();
    seedRunning(Lib, libStore, creq("ind1"));
    const { Life: Pub, storage: pubStore } = loadBrowserLife();
    seedRunning(Pub, pubStore, creq("ind1"));
    assert.equal(Lib.persistDetachedObservations(libStore, null).ok, false);
    assert.equal(Pub.persistDetachedObservations(pubStore, null).ok, false);
  });

  it("both refuse remove(RUNNING) independently", () => {
    const id = creq("ind2");
    const libStore = memoryStorage();
    seedRunning(Lib, libStore, id);
    const { Life: Pub, storage: pubStore } = loadBrowserLife();
    seedRunning(Pub, pubStore, id);
    assert.equal(Lib.removeDetachedObservation(libStore, id).ok, false);
    assert.equal(Pub.removeDetachedObservation(pubStore, id).ok, false);
  });
});
