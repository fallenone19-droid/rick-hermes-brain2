/**
 * Roadmap #10 Slice-1 Repair-7 — canonical detached-store integrity closure.
 *
 * S1–S17 corruption matrix against:
 *   - control-center/lib/rick-chat-ux-lifecycle.js (canonical)
 *   - ACTUAL generated public/rick-chat-ux-lifecycle.js (production browser)
 *
 * PARITY != CORRECTNESS:
 * Node/browser parity proves equivalence only. If both share a bug, parity
 * still passes. Corruption/invariant cases below assert canonical semantics
 * independently on each implementation — not merely A == B.
 *
 * No R7 browser patch file. MERGED=NO.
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
  const base = `creq_r7_${tag}_abcdefghijklmnop`;
  return base.slice(0, 24);
}

function loadBrowserLife() {
  const { Life, storage } = loadPublicRickChatLifecycle({ loadUx: false });
  return { Life, storage };
}

function assertMalformedPreserved(Life, storage, raw, health) {
  assert.equal(health.ok, false);
  assert.equal(health.code, Life.CHAT_DETACHED_OBS_MALFORMED);
  assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
}

function runCorruptionMatrix(Life, label) {
  describe(`Repair-7 strict store (${label})`, () => {
    it("S1: token-only object → malformed; raw preserved", () => {
      const storage = memoryStorage();
      const raw = JSON.stringify([{ stagingToken: "stg_validtoken" }]);
      storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
      const health = Life.loadDetachedObservationsStrict(storage);
      assertMalformedPreserved(Life, storage, raw, health);
      assert.equal(health.reason, "staging_token_without_valid_journal");
      const stage = Life.stageDetachedObservationBeforeNewChat(storage, {
        active: { clientRequestId: creq("s1"), state: "RUNNING" },
        displayedThreadId: "thr_a",
      });
      assert.equal(stage.ok, false);
      assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
    });

    it("S2: staged=false + valid stagingToken → malformed; raw preserved", () => {
      const storage = memoryStorage();
      const raw = JSON.stringify([
        {
          clientRequestId: creq("s2"),
          threadId: "thr_a",
          staged: false,
          stagingToken: "stg_validtoken",
          state: "RUNNING",
        },
      ]);
      storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
      const health = Life.loadDetachedObservationsStrict(storage);
      assertMalformedPreserved(Life, storage, raw, health);
      assert.equal(health.reason, "staging_token_without_valid_journal");
    });

    it("S3: staged=true + missing token → malformed", () => {
      const storage = memoryStorage();
      const raw = JSON.stringify([
        {
          clientRequestId: creq("s3"),
          threadId: "thr_a",
          staged: true,
          state: "RUNNING",
        },
      ]);
      storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
      const health = Life.loadDetachedObservationsStrict(storage);
      assertMalformedPreserved(Life, storage, raw, health);
      assert.equal(health.reason, "staged_missing_token");
    });

    it("S4: staged=true + missing clientRequestId → malformed", () => {
      const storage = memoryStorage();
      const raw = JSON.stringify([
        {
          threadId: "thr_a",
          staged: true,
          stagingToken: "stg_validtoken",
          state: "RUNNING",
        },
      ]);
      storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
      const health = Life.loadDetachedObservationsStrict(storage);
      assertMalformedPreserved(Life, storage, raw, health);
    });

    it("S5: staged=true + missing threadId → malformed", () => {
      const storage = memoryStorage();
      const raw = JSON.stringify([
        {
          clientRequestId: creq("s5"),
          staged: true,
          stagingToken: "stg_validtoken",
          state: "RUNNING",
        },
      ]);
      storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
      const health = Life.loadDetachedObservationsStrict(storage);
      assertMalformedPreserved(Life, storage, raw, health);
    });

    it("S6: staged=true + invalid token shape → malformed", () => {
      const storage = memoryStorage();
      const raw = JSON.stringify([
        {
          clientRequestId: creq("s6"),
          threadId: "thr_a",
          staged: true,
          stagingToken: "not_a_stg_token",
          state: "RUNNING",
        },
      ]);
      storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
      const health = Life.loadDetachedObservationsStrict(storage);
      assertMalformedPreserved(Life, storage, raw, health);
      assert.equal(health.reason, "staged_missing_token");
    });

    it("S7: existing raw malformed + persist([]) → FAIL; raw preserved", () => {
      const storage = memoryStorage();
      const raw = "{corrupt";
      storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
      const p = Life.persistDetachedObservations(storage, []);
      assert.equal(p.ok, false);
      assert.equal(p.preserved, true);
      assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
    });

    it("S8: existing raw malformed + persist(validList) → FAIL; raw preserved", () => {
      const storage = memoryStorage();
      const raw = "{corrupt";
      storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
      const p = Life.persistDetachedObservations(storage, [
        {
          clientRequestId: creq("s8"),
          threadId: "thr_a",
          state: "RUNNING",
          staged: false,
          stagingToken: null,
        },
      ]);
      assert.equal(p.ok, false);
      assert.equal(p.preserved, true);
      assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
    });

    it("S9: existing valid + proposed invalid → FAIL; existing preserved", () => {
      const storage = memoryStorage();
      const id = creq("s9");
      const valid = [
        {
          clientRequestId: id,
          threadId: "thr_a",
          state: "RUNNING",
          staged: false,
          stagingToken: null,
          requestId: null,
          pollingStopped: false,
          updatedAt: null,
        },
      ];
      assert.equal(Life.persistDetachedObservations(storage, valid).ok, true);
      const before = storage.getItem(Life.DETACHED_OBS_STORAGE_KEY);
      const p = Life.persistDetachedObservations(storage, [
        { stagingToken: "stg_validtoken" },
      ]);
      assert.equal(p.ok, false);
      assert.equal(p.preserved, true);
      assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), before);
    });

    it("S10: existing valid + proposed valid → PASS", () => {
      const storage = memoryStorage();
      const a = creq("s10a");
      const b = creq("s10b");
      assert.equal(
        Life.persistDetachedObservations(storage, [
          {
            clientRequestId: a,
            threadId: "thr_a",
            state: "RUNNING",
            staged: false,
            stagingToken: null,
          },
        ]).ok,
        true,
      );
      // Repair-9: replacement must retain existing nonterminal identity `a`.
      assert.equal(
        Life.persistDetachedObservations(storage, [
          {
            clientRequestId: a,
            threadId: "thr_a",
            state: "RUNNING",
            staged: false,
            stagingToken: null,
          },
          {
            clientRequestId: b,
            threadId: "thr_b",
            state: "QUEUED",
            staged: false,
            stagingToken: null,
          },
        ]).ok,
        true,
      );
      const health = Life.loadDetachedObservationsStrict(storage);
      assert.equal(health.ok, true);
      assert.equal(health.list.length, 2);
      assert.ok(health.list.some((o) => o.clientRequestId === a));
      assert.ok(health.list.some((o) => o.clientRequestId === b));
    });

    it("S11: remove exact terminal while neighbor pending → neighbor preserved", () => {
      const storage = memoryStorage();
      const term = creq("s11t");
      const pend = creq("s11p");
      assert.equal(
        Life.persistDetachedObservations(storage, [
          {
            clientRequestId: term,
            threadId: "thr_a",
            state: "COMPLETED",
            staged: false,
            stagingToken: null,
          },
          {
            clientRequestId: pend,
            threadId: "thr_a",
            state: "RUNNING",
            staged: false,
            stagingToken: null,
          },
        ]).ok,
        true,
      );
      const rem = Life.removeDetachedObservation(storage, term);
      assert.equal(rem.ok, true);
      assert.equal(rem.removed, true);
      assert.ok(Life.getDetachedObservation(storage, pend));
      assert.equal(Life.getDetachedObservation(storage, term), null);
    });

    it("S12: staged terminal journal cannot be pruned/removed before reconcile", () => {
      const storage = memoryStorage();
      const ra = creq("s12");
      const st = Life.stageDetachedObservationBeforeNewChat(storage, {
        active: { clientRequestId: ra, state: "RUNNING" },
        displayedThreadId: "thr_a",
      });
      assert.equal(st.ok, true);
      // Repair-10: RUNNING→COMPLETED requires verified-status capability.
      const cur = Life.getDetachedObservation(storage, ra);
      assert.equal(
        Life.upsertDetachedObservation(
          storage,
          { ...cur, state: "COMPLETED" },
          { allowVerifiedTerminal: true },
        ).ok,
        true,
      );
      Life.pruneTerminalDetachedObservations(storage);
      assert.ok(Life.getDetachedObservation(storage, ra)?.staged);
      const rem = Life.removeDetachedObservation(storage, ra);
      assert.equal(rem.ok, false);
      assert.equal(rem.reason, "staged_protected");
      assert.ok(Life.getDetachedObservation(storage, ra)?.staged);
    });

    it("S13: duplicate client id → malformed", () => {
      const storage = memoryStorage();
      const id = creq("s13");
      const raw = JSON.stringify([
        { clientRequestId: id, threadId: "thr_a", state: "RUNNING" },
        { clientRequestId: id, threadId: "thr_a", state: "RUNNING" },
      ]);
      storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
      const health = Life.loadDetachedObservationsStrict(storage);
      assertMalformedPreserved(Life, storage, raw, health);
    });

    it("S14: same requestId across different client ids → malformed", () => {
      const storage = memoryStorage();
      const raw = JSON.stringify([
        {
          clientRequestId: creq("s14a"),
          threadId: "thr_a",
          requestId: "req_shared_abcd",
          state: "RUNNING",
        },
        {
          clientRequestId: creq("s14b"),
          threadId: "thr_a",
          requestId: "req_shared_abcd",
          state: "RUNNING",
        },
      ]);
      storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
      const health = Life.loadDetachedObservationsStrict(storage);
      assertMalformedPreserved(Life, storage, raw, health);
      assert.equal(health.reason, "duplicate_request_id_conflict");
    });

    it("S15: conflicting thread binding → malformed", () => {
      const storage = memoryStorage();
      const id = creq("s15");
      const raw = JSON.stringify([
        { clientRequestId: id, threadId: "thr_a", state: "RUNNING" },
        { clientRequestId: id, threadId: "thr_b", state: "RUNNING" },
      ]);
      storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
      const health = Life.loadDetachedObservationsStrict(storage);
      assertMalformedPreserved(Life, storage, raw, health);
      assert.equal(health.reason, "duplicate_client_id_different_thread");
    });

    it("S16: conflicting staging tokens → malformed", () => {
      const storage = memoryStorage();
      const a = creq("s16a");
      const b = creq("s16b");
      const raw = JSON.stringify([
        {
          clientRequestId: a,
          threadId: "thr_a",
          staged: true,
          stagingToken: "stg_same_token_xx",
          state: "RUNNING",
        },
        {
          clientRequestId: b,
          threadId: "thr_b",
          staged: true,
          stagingToken: "stg_same_token_xx",
          state: "RUNNING",
        },
      ]);
      storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
      const health = Life.loadDetachedObservationsStrict(storage);
      assertMalformedPreserved(Life, storage, raw, health);
      assert.equal(health.reason, "conflicting_staging_tokens");
    });

    it("S17: corrupt entry with stagingToken + unknown/missing identity → fail closed", () => {
      const storage = memoryStorage();
      const raw = JSON.stringify([
        {
          stagingToken: "stg_validtoken",
          mysteryField: true,
          state: "RUNNING",
        },
      ]);
      storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
      const health = Life.loadDetachedObservationsStrict(storage);
      assertMalformedPreserved(Life, storage, raw, health);
      assert.ok(
        health.reason === "unknown_field" ||
          health.reason === "staging_token_without_valid_journal" ||
          health.reason === "staging_token_missing_client_request_id",
      );
      const up = Life.upsertDetachedObservation(storage, {
        clientRequestId: creq("s17"),
        threadId: "thr_a",
        state: "RUNNING",
      });
      assert.equal(up.ok, false);
      assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
    });
  });
}

runCorruptionMatrix(Lib, "Node canonical lib");

describe("Repair-7 actual production browser lifecycle", () => {
  const { Life: Pub } = loadBrowserLife();
  assert.equal(typeof Pub.validateDetachedObservationList, "function");
  assert.equal(
    typeof Pub.writeValidatedDetachedStateInternal,
    "undefined",
    "private writer must not be exported on browser global",
  );
  runCorruptionMatrix(Pub, "generated browser");

  it("no R4/R5/R6/R7 override scripts in layout", () => {
    const layout = fs.readFileSync(path.join(ROOT, "lib/layout.js"), "utf8");
    assert.match(layout, /rick-chat-ux-lifecycle\.js/);
    assert.doesNotMatch(layout, /rick-chat-ux-lifecycle-r[4567]\.js/);
    assert.equal(
      fs.existsSync(path.join(ROOT, "public/rick-chat-ux-lifecycle-r7.js")),
      false,
    );
  });
});

describe("Repair-7 generated-browser freshness", () => {
  it("GENERATED_BROWSER_CURRENT=PASS (--check)", () => {
    const r = spawnSync(process.execPath, [GENERATOR, "--check"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    assert.match(r.stdout, /GENERATED_BROWSER_CURRENT=PASS/);
  });
});

describe("Repair-7 Node/browser semantic independence (PARITY != CORRECTNESS)", () => {
  it("both implementations independently reject S2 (not merely A==B)", () => {
    const raw = JSON.stringify([
      {
        clientRequestId: creq("par2"),
        threadId: "thr_a",
        staged: false,
        stagingToken: "stg_validtoken",
        state: "RUNNING",
      },
    ]);
    const libStore = memoryStorage();
    libStore.setItem(Lib.DETACHED_OBS_STORAGE_KEY, raw);
    const libH = Lib.loadDetachedObservationsStrict(libStore);
    const { Life: Pub, storage: pubStore } = loadBrowserLife();
    pubStore.setItem(Pub.DETACHED_OBS_STORAGE_KEY, raw);
    const pubH = Pub.loadDetachedObservationsStrict(pubStore);
    assert.equal(libH.ok, false);
    assert.equal(pubH.ok, false);
    assert.equal(libH.reason, "staging_token_without_valid_journal");
    assert.equal(pubH.reason, "staging_token_without_valid_journal");
    assert.equal(libStore.getItem(Lib.DETACHED_OBS_STORAGE_KEY), raw);
    assert.equal(pubStore.getItem(Pub.DETACHED_OBS_STORAGE_KEY), raw);
  });

  it("both independently refuse persist([]) over corrupt raw", () => {
    const libStore = memoryStorage();
    libStore.setItem(Lib.DETACHED_OBS_STORAGE_KEY, "{corrupt");
    const { Life: Pub, storage: pubStore } = loadBrowserLife();
    pubStore.setItem(Pub.DETACHED_OBS_STORAGE_KEY, "{corrupt");
    assert.equal(Lib.persistDetachedObservations(libStore, []).ok, false);
    assert.equal(Pub.persistDetachedObservations(pubStore, []).ok, false);
    assert.equal(libStore.getItem(Lib.DETACHED_OBS_STORAGE_KEY), "{corrupt");
    assert.equal(pubStore.getItem(Pub.DETACHED_OBS_STORAGE_KEY), "{corrupt");
  });
});

describe("Repair-7 authority / architecture walls", () => {
  it("flags", () => {
    assert.ok(Array.isArray(Lib.DETACHED_OBS_ALLOWED_KEYS));
    assert.ok(Lib.DETACHED_OBS_ALLOWED_KEYS.includes("stagingToken"));
    assert.equal(typeof Lib.validateDetachedObservationList, "function");
    assert.equal(
      Lib.CHAT_DETACHED_OBS_MALFORMED,
      "CHAT_DETACHED_OBS_MALFORMED",
    );
  });
});
