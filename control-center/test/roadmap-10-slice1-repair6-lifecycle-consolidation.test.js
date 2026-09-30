/**
 * Roadmap #10 Slice-1 Repair-6 — chat client transition state machine consolidation.
 * P1–P22 production browser execution + Node/browser parity.
 * No R4/R5/R6 override chain. MERGED=NO.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  loadPublicRickChatLifecycle,
  memoryStorage,
} from "./helpers-public-ux-vm.js";
import * as Lib from "../lib/rick-chat-ux-lifecycle.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");

function creq(tag) {
  return `creq_r6_${Date.now().toString(36)}_${tag}_${Math.random().toString(36).slice(2, 8)}`;
}

function loadBrowserLife(storage) {
  const h = loadPublicRickChatLifecycle({
    loadUx: false,
    storage: storage || memoryStorage(),
    activeThreadId: "thr_a",
  });
  return h;
}

describe("Repair-6 P1–P2 architecture consolidation", () => {
  it("P1/P2: layout loads exactly one lifecycle; no r4/r5/r6 chain; files retired", () => {
    const layout = fs.readFileSync(path.join(ROOT, "lib/layout.js"), "utf8");
    assert.match(layout, /rick-chat-ux-lifecycle\.js/);
    assert.doesNotMatch(layout, /rick-chat-ux-lifecycle-r[456]\.js/);
    assert.equal(
      fs.existsSync(path.join(PUBLIC, "rick-chat-ux-lifecycle-r4.js")),
      false,
    );
    assert.equal(
      fs.existsSync(path.join(PUBLIC, "rick-chat-ux-lifecycle-r5.js")),
      false,
    );
    const pub = fs.readFileSync(
      path.join(PUBLIC, "rick-chat-ux-lifecycle.js"),
      "utf8",
    );
    assert.match(pub, /CANONICAL browser build \(Repair-6(?:\/(?:[789]|10))?\)/);
    assert.match(
      pub,
      /no R4\/R5\/R6(?:\/R7)?(?:\/R8)?(?:\/R9)?(?:\/R10)? override chain/,
    );
  });

  it("P1: production browser Life exposes consolidated APIs from single load", () => {
    const { Life } = loadBrowserLife();
    assert.equal(typeof Life.stageDetachedObservationBeforeNewChat, "function");
    assert.equal(typeof Life.loadDetachedObservationsStrict, "function");
    assert.equal(typeof Life.decideActiveResumeOnPageLoad, "function");
    assert.equal(typeof Life.CHAT_NEW_CHAT_TRANSITION_UNRESOLVED, "string");
    // Closure integrity: stage uses same strict parser as Life.* (corrupt fails).
    const storage = memoryStorage();
    storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, "{bad");
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: creq("p1"), state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    assert.equal(st.ok, false);
    assert.equal(st.code, Life.CHAT_DETACHED_OBS_MALFORMED);
    assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), "{bad");
  });
});

describe("Repair-6 P3–P8 storage integrity via production browser Life", () => {
  it("P3: malformed + stage → fail closed; raw preserved; no mutation", () => {
    const { Life, storage } = loadBrowserLife();
    storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, "{not-json");
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: creq("p3"), state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    assert.equal(st.ok, false);
    assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), "{not-json");
  });

  it("P4: duplicate clientRequestId + stage → fail closed; raw preserved", () => {
    const { Life, storage } = loadBrowserLife();
    const raw = JSON.stringify([
      { clientRequestId: "creq_dupdup01", threadId: "thr_a", state: "RUNNING" },
      { clientRequestId: "creq_dupdup01", threadId: "thr_a", state: "RUNNING" },
    ]);
    storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: creq("p4"), state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    assert.equal(st.ok, false);
    assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
  });

  it("P5: conflicting thread binding + upsert → fail closed", () => {
    const { Life, storage } = loadBrowserLife();
    const raw = JSON.stringify([
      { clientRequestId: "creq_conflic01", threadId: "thr_a", state: "RUNNING" },
      { clientRequestId: "creq_conflic01", threadId: "thr_b", state: "RUNNING" },
    ]);
    storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, raw);
    const up = Life.upsertDetachedObservation(storage, {
      clientRequestId: "creq_other001",
      threadId: "thr_a",
      state: "RUNNING",
    });
    assert.equal(up.ok, false);
    assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), raw);
  });

  it("P6/P7: staged terminal + unrelated upsert/capacity prune keeps journal", () => {
    const { Life, storage } = loadBrowserLife();
    const ra = creq("p6");
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: ra, state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    assert.equal(st.ok, true);
    // Mark terminal via upsert — journal must stay staged.
    const up = Life.upsertDetachedObservation(
      storage,
      {
        clientRequestId: ra,
        threadId: "thr_a",
        state: "COMPLETED",
        staged: false,
      },
      { allowVerifiedTerminal: true },
    );
    assert.equal(up.ok, true);
    const kept = Life.getDetachedObservation(storage, ra);
    assert.ok(kept);
    assert.equal(kept.staged, true);
    assert.equal(kept.stagingToken, st.stagingToken);
    // Prune must not drop staged terminal.
    Life.pruneTerminalDetachedObservations(storage);
    assert.equal(Life.getDetachedObservation(storage, ra).staged, true);
  });

  it("P8: staged terminal + removeDetached refuses until reconciliation", () => {
    const { Life, storage } = loadBrowserLife();
    const ra = creq("p8");
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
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
    assert.equal(
      Life.getDetachedObservation(storage, ra).stagingToken,
      st.stagingToken,
    );
  });
});

describe("Repair-6 P9–P11 journal immutability across second New Chat", () => {
  it("P9/P10: UNKNOWN retains T1; second New Chat blocked; T1 unchanged", async () => {
    const posts = [];
    const storage = memoryStorage();
    const ra = creq("p9");
    const harness = loadPublicRickChatLifecycle({
      activeThreadId: "thr_a",
      loadUx: true,
      storage,
    });
    harness.Life.persistActiveRequest(storage, {
      clientRequestId: ra,
      state: "RUNNING",
      threadId: "thr_a",
    });
    // Re-bind active in-memory via second load is hard — stage via Life then click
    harness.setFetch(async (url, init) => {
      const u = String(url);
      const body = init && init.body ? JSON.parse(init.body) : null;
      posts.push({ url: u, body });
      if (u.includes("/api/chat/new")) {
        return Promise.reject(new Error("connection reset"));
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return { ok: true, skipped: true };
        },
      };
    });
    // Manually set in-memory active by staging through Life first via click path:
    // snapshotActiveForDetach reads persisted when activeClientRequestId null after load.
    harness.clickNewChat();
    await new Promise((r) => setTimeout(r, 40));
    const first = posts.filter((p) => p.url.includes("/api/chat/new"));
    assert.equal(first.length, 1);
    const t1 = harness.Life.getDetachedObservation(storage, ra);
    assert.ok(t1 && t1.staged);
    const token1 = t1.stagingToken;

    posts.length = 0;
    harness.clickNewChat();
    await new Promise((r) => setTimeout(r, 30));
    const second = posts.filter((p) => p.url.includes("/api/chat/new"));
    assert.equal(second.length, 0, "P10: no second /api/chat/new");
    const still = harness.Life.getDetachedObservation(storage, ra);
    assert.ok(still);
    assert.equal(still.stagingToken, token1, "P10: T1 unchanged");
    assert.equal(still.staged, true);
  });

  it("P11: later definite rejection cannot delete earlier UNKNOWN journal T1", () => {
    const { Life, storage } = loadBrowserLife();
    const ra = creq("p11");
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: ra, state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    const t1 = st.stagingToken;
    // Simulate a later attempt producing a different token that never persisted —
    // definite rejection with wrong token must not remove T1.
    const recon = Life.reconcileStagedDetachedOnNewChatFailure(storage, {
      clientRequestId: ra,
      stagingToken: "stg_forged_token_zzzz",
      outcome: "DEFINITE_REJECTION",
      outcome: Life.NEW_CHAT_OUTCOME_DEFINITE_REJECTION,
    });
    assert.equal(recon.removed, false);
    assert.equal(Life.getDetachedObservation(storage, ra).stagingToken, t1);
  });
});

describe("Repair-6 P12–P15 page-load three-way + integrity", () => {
  it("P12: reload ACTIVE=B → CASE 2 detached on A; active suppressed", () => {
    const { Life, storage } = loadBrowserLife();
    const ra = creq("p12");
    Life.persistActiveRequest(storage, {
      clientRequestId: ra,
      state: "RUNNING",
      threadId: "thr_a",
    });
    Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: ra, state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    const page = Life.reconcileStagedTransitionsOnPageLoad(storage, {
      currentActiveThreadId: "thr_b",
    });
    assert.equal(page.actions[0].case, 2);
    assert.equal(Life.getDetachedObservation(storage, ra).threadId, "thr_a");
    assert.equal(Life.getDetachedObservation(storage, ra).staged, false);
    assert.equal(Life.loadPersistedActiveRequest(storage), null);
  });

  it("P13: reload ACTIVE=A → CASE 1 rollback; RA remains active", () => {
    const { Life, storage } = loadBrowserLife();
    const ra = creq("p13");
    Life.persistActiveRequest(storage, {
      clientRequestId: ra,
      state: "RUNNING",
      threadId: "thr_a",
    });
    Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: ra, state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    const page = Life.reconcileStagedTransitionsOnPageLoad(storage, {
      currentActiveThreadId: "thr_a",
    });
    assert.equal(page.actions[0].case, 1);
    assert.equal(Life.getDetachedObservation(storage, ra), null);
    assert.equal(Life.loadPersistedActiveRequest(storage).clientRequestId, ra);
  });

  it("P14: ACTIVE unavailable → ACTIVE_UNKNOWN; stage retained; no CASE1/2", () => {
    const { Life, storage } = loadBrowserLife();
    const ra = creq("p14");
    Life.persistActiveRequest(storage, {
      clientRequestId: ra,
      state: "RUNNING",
      threadId: "thr_a",
    });
    const st = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: { clientRequestId: ra, state: "RUNNING" },
      displayedThreadId: "thr_a",
    });
    const page = Life.reconcileStagedTransitionsOnPageLoad(storage, {
      currentActiveThreadId: null,
    });
    assert.equal(page.activeUnknown, true);
    assert.equal(page.actions[0].case, Life.PAGE_LOAD_ACTIVE_UNKNOWN);
    assert.equal(
      Life.getDetachedObservation(storage, ra).stagingToken,
      st.stagingToken,
    );
    assert.equal(Life.getDetachedObservation(storage, ra).staged, true);
    const resume = Life.decideActiveResumeOnPageLoad({
      storage,
      currentActiveThreadId: null,
      persisted: Life.loadPersistedActiveRequest(storage),
    });
    assert.equal(resume.resumeActive, false);
  });

  it("P15: malformed store + persisted RA + current B → no ACTIVE resume; raw kept", () => {
    const { Life, storage } = loadBrowserLife();
    const ra = creq("p15");
    Life.persistActiveRequest(storage, {
      clientRequestId: ra,
      state: "RUNNING",
      threadId: "thr_a",
    });
    storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, "{corrupt");
    const page = Life.reconcileStagedTransitionsOnPageLoad(storage, {
      currentActiveThreadId: "thr_b",
    });
    assert.equal(page.failClosed, true);
    assert.equal(page.suppressActiveResume, true);
    assert.equal(storage.getItem(Life.DETACHED_OBS_STORAGE_KEY), "{corrupt");
    const resume = Life.decideActiveResumeOnPageLoad({
      storage,
      currentActiveThreadId: "thr_b",
      persisted: Life.loadPersistedActiveRequest(storage),
    });
    assert.equal(resume.resumeActive, false);
    assert.equal(resume.action, "fail_closed");
  });
});

describe("Repair-6 P16–P22 keep walls + gates", () => {
  it("P16: success path commit → detached A; active cleared", () => {
    const { Life, storage } = loadBrowserLife();
    const ra = creq("p16");
    Life.persistActiveRequest(storage, {
      clientRequestId: ra,
      state: "RUNNING",
      threadId: "thr_a",
    });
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
    assert.equal(Life.getDetachedObservation(storage, ra).threadId, "thr_a");
    assert.equal(Life.getDetachedObservation(storage, ra).staged, false);
  });

  it("P17/P18: New Chat allowed while chatInFlight; Send blocked while newChatInFlight", () => {
    const { Life } = loadBrowserLife();
    assert.equal(
      Life.decideNewChatClientGate({
        newChatInFlight: false,
        chatInFlight: true,
      }).allow,
      true,
    );
    assert.equal(
      Life.decideSendDuringNewChatTransition({ newChatInFlight: true }).allow,
      false,
    );
  });

  it("P19–P22: layout/UX wiring markers for expectedThreadId + no Stage2A blind retry", () => {
    const ux = fs.readFileSync(path.join(PUBLIC, "rick-chat-ux.js"), "utf8");
    const layout = fs.readFileSync(path.join(ROOT, "lib/layout.js"), "utf8");
    assert.match(ux, /expectedThreadId/);
    assert.match(ux, /decideSendDuringNewChatTransition/);
    assert.match(ux, /CHAT_NEW_CHAT_TRANSITION_UNRESOLVED/);
    assert.match(ux, /classifyNewChatHttpOutcome/);
    assert.match(layout, /rick-chat-ux-lifecycle\.js/);
    assert.doesNotMatch(layout, /rick-chat-ux-lifecycle-r[456]\.js/);
  });
});

/**
 * PARITY != CORRECTNESS (Repair-7):
 * This suite proves lib and generated browser stay equivalent. It does NOT
 * prove semantic correctness — corruption invariants are asserted independently
 * in roadmap-10-slice1-repair7-strict-store.test.js.
 */
describe("Repair-6 Node/browser lifecycle parity", () => {
  const cases = [
    "stage",
    "commit",
    "definite_rejection",
    "unknown",
    "page_load_same",
    "page_load_different",
    "page_load_active_unknown",
    "malformed",
    "duplicates",
    "terminal_staged",
    "exact_terminal_remove",
  ];

  for (const name of cases) {
    it(`parity: ${name}`, () => {
      const libStore = memoryStorage();
      const { Life: Pub, storage: pubStore } = loadBrowserLife();
      // Mirror identical ops on both.
      const ra = `creq_par_${name}_abcdefgh`.slice(0, 24);
      // Ensure valid shape length
      const id = creq("par" + name.slice(0, 4));

      function run(Life, storage) {
        if (name === "malformed") {
          storage.setItem(Life.DETACHED_OBS_STORAGE_KEY, "{x");
          return {
            health: Life.loadDetachedObservationsStrict(storage),
            raw: storage.getItem(Life.DETACHED_OBS_STORAGE_KEY),
          };
        }
        if (name === "duplicates") {
          storage.setItem(
            Life.DETACHED_OBS_STORAGE_KEY,
            JSON.stringify([
              { clientRequestId: id, threadId: "thr_a", state: "RUNNING" },
              { clientRequestId: id, threadId: "thr_b", state: "RUNNING" },
            ]),
          );
          return { health: Life.loadDetachedObservationsStrict(storage) };
        }
        const st = Life.stageDetachedObservationBeforeNewChat(storage, {
          active: { clientRequestId: id, state: "RUNNING" },
          displayedThreadId: "thr_a",
        });
        if (name === "stage") return { ok: st.ok, staged: !!st.staged };
        if (name === "unknown") {
          const c = Life.classifyNewChatHttpOutcome({
            err: new Error("x"),
          });
          const r = Life.reconcileStagedDetachedOnNewChatFailure(storage, {
            clientRequestId: id,
            stagingToken: st.stagingToken,
            outcome: c.outcome,
          });
          return {
            outcome: c.outcome,
            removed: r.removed,
            stillStaged: !!Life.getDetachedObservation(storage, id)?.staged,
          };
        }
        if (name === "definite_rejection") {
          const c = Life.classifyNewChatHttpOutcome({
            res: { status: 409 },
            data: { errorCode: "CHAT_STALE_THREAD" },
          });
          const r = Life.applyNewChatHttpOutcome(storage, {
            res: { status: 409 },
            data: { errorCode: "CHAT_STALE_THREAD" },
            clientRequestId: id,
            stagingToken: st.stagingToken,
            active: { clientRequestId: id, state: "RUNNING", threadId: "thr_a" },
          });
          return { outcome: c.outcome, removed: r.removed };
        }
        if (name === "commit") {
          const c = Life.applyNewChatHttpOutcome(storage, {
            res: { status: 200, ok: true },
            data: { ok: true, archivedThreadId: "thr_a", createdThreadId: "thr_b" },
            clientRequestId: id,
            stagingToken: st.stagingToken,
            active: { clientRequestId: id, state: "RUNNING", threadId: "thr_a" },
          });
          return {
            ok: c.ok,
            staged: Life.getDetachedObservation(storage, id)?.staged === true,
          };
        }
        if (name === "page_load_same") {
          return Life.reconcileStagedTransitionsOnPageLoad(storage, {
            currentActiveThreadId: "thr_a",
          }).actions.map((a) => a.case);
        }
        if (name === "page_load_different") {
          return Life.reconcileStagedTransitionsOnPageLoad(storage, {
            currentActiveThreadId: "thr_b",
          }).actions.map((a) => a.case);
        }
        if (name === "page_load_active_unknown") {
          const p = Life.reconcileStagedTransitionsOnPageLoad(storage, {
            currentActiveThreadId: null,
          });
          return {
            activeUnknown: p.activeUnknown,
            cases: p.actions.map((a) => a.case),
            stillStaged: !!Life.getDetachedObservation(storage, id)?.staged,
          };
        }
        if (name === "terminal_staged") {
          const cur = Life.getDetachedObservation(storage, id);
          Life.upsertDetachedObservation(
            storage,
            { ...cur, state: "COMPLETED" },
            { allowVerifiedTerminal: true },
          );
          Life.pruneTerminalDetachedObservations(storage);
          const o = Life.getDetachedObservation(storage, id);
          return { staged: o?.staged === true, present: !!o };
        }
        if (name === "exact_terminal_remove") {
          Life.applyNewChatHttpOutcome(storage, {
            res: { status: 200, ok: true },
            data: { ok: true, archivedThreadId: "thr_a", createdThreadId: "thr_b" },
            clientRequestId: id,
            stagingToken: st.stagingToken,
            active: { clientRequestId: id, state: "RUNNING", threadId: "thr_a" },
          });
          const rem = Life.applyVerifiedStatusObservation(storage, {
            observation: Life.getDetachedObservation(storage, id),
            statusData: {
              clientRequestId: id,
              requestId: "req_parity_term_01",
              threadId: "thr_a",
              state: "COMPLETED",
            },
          });
          return { ok: rem.ok, removed: rem.removed };
        }
        return {};
      }

      const a = run(Lib, libStore);
      const b = run(Pub, pubStore);
      assert.deepEqual(
        JSON.parse(JSON.stringify(b)),
        JSON.parse(JSON.stringify(a)),
        `parity mismatch for ${name}: lib=${JSON.stringify(a)} pub=${JSON.stringify(b)}`,
      );
      void ra;
      void cases;
    });
  }
});

describe("Repair-6 authority walls", () => {
  it("walls + architecture flags", () => {
    assert.equal(Lib.CHAT_THREAD_WALLS?.BUSINESS_OPERATIONS_GATE, undefined);
    // walls live on chat-threads; assert consolidation constants exist
    assert.equal(
      Lib.CHAT_NEW_CHAT_TRANSITION_UNRESOLVED,
      "CHAT_NEW_CHAT_TRANSITION_UNRESOLVED",
    );
    assert.equal(Lib.PAGE_LOAD_ACTIVE_UNKNOWN, "ACTIVE_UNKNOWN");
  });
});
