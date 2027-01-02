/**
 * Self-heal for a Send wedged by a stale ACTIVE identity (Michael, 2027-01-02).
 * Symptom on the phone/app: "Cannot durably persist request identity
 * (active_identity_replace_forbidden) — send blocked to keep the request observable."
 *
 * The browser still holds a prior request as live while the server already finished it.
 * On Send, the page now asks the server for that request's real state. When it is proven
 * terminal (or the server has no record of it), the ghost marker is dropped and the message
 * is resent. When the server says it is still live, the block stands — live work is never
 * double-sent.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadPublicRickChatLifecycle } from "./helpers-public-ux-vm.js";

const settle = () => new Promise((r) => setTimeout(r, 25));

// The send path arms a 16-minute AbortController timeout. In the VM it still fires via the real
// clock and would hold the test process open; unref it so timers fire but never keep Node alive.
function unrefVmTimers(ux) {
  const real = ux.root.setTimeout;
  ux.root.setTimeout = (fn, ms) => {
    const t = real(fn, ms);
    if (t && typeof t.unref === "function") t.unref();
    return t;
  };
}

function stuckRecord(extra = {}) {
  return JSON.stringify({
    clientRequestId: "creq_stuck_0000000000000000000001",
    requestId: "req_stuck_1",
    threadId: "cc_thr_now",
    state: "QUEUED",
    pollingStopped: false,
    // Recent, so the age-based stale sweep does NOT free it — only the server reconcile can.
    updatedAt: new Date().toISOString(),
    ...extra,
  });
}

test("a Send blocked by a finished-but-stuck prior request reconciles, clears the ghost, and resends", async () => {
  const calls = [];
  const ux = loadPublicRickChatLifecycle({
    activeThreadId: "cc_thr_now",
    fetchImpl: async (url, opts) => {
      const u = String(url);
      calls.push([u, (opts && opts.method) || "GET"]);
      if (u.startsWith("/api/chat/request/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            state: "COMPLETED",
            clientRequestId: "creq_stuck_0000000000000000000001",
            requestId: "req_stuck_1",
            threadId: "cc_thr_now",
          }),
        };
      }
      if (u === "/api/chat") return { ok: true, status: 200, json: async () => ({ ok: true, state: "COMPLETED", reply: { content: "delivered", messageId: "m_resend_1" } }) };
      return { ok: false, status: 404, json: async () => ({ ok: false }) };
    },
  });

  unrefVmTimers(ux);
  const key = ux.Life.activeReqStorageKey();
  ux.storage.setItem(key, stuckRecord());
  ux.input.value = "ok give me the new apk download";
  ux.submitForm();
  await settle();
  await settle();

  // It asked the server about the exact stuck request.
  assert.ok(
    calls.some(([u]) => u === "/api/chat/request/req_stuck_1"),
    "reconcile GET for the stuck request id",
  );
  // The ghost marker is gone (either cleared, or replaced by the fresh resend's own identity).
  assert.doesNotMatch(
    ux.storage.getItem(key) || "",
    /creq_stuck_0000000000000000000001/,
    "stale identity no longer stored",
  );
  // The message was resent.
  assert.ok(
    calls.some(([u, m]) => u === "/api/chat" && m === "POST"),
    "resend POST /api/chat fired",
  );
});

test("a Send blocked by a genuinely live prior request stays blocked — no double-send", async () => {
  const calls = [];
  const ux = loadPublicRickChatLifecycle({
    activeThreadId: "cc_thr_now",
    fetchImpl: async (url, opts) => {
      const u = String(url);
      calls.push([u, (opts && opts.method) || "GET"]);
      if (u.startsWith("/api/chat/request/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            state: "RUNNING",
            clientRequestId: "creq_stuck_0000000000000000000001",
            requestId: "req_stuck_1",
            threadId: "cc_thr_now",
          }),
        };
      }
      if (u === "/api/chat") return { ok: true, status: 200, json: async () => ({ ok: true, state: "COMPLETED", reply: { content: "delivered", messageId: "m_resend_2" } }) };
      return { ok: false, status: 404, json: async () => ({ ok: false }) };
    },
  });

  unrefVmTimers(ux);
  const key = ux.Life.activeReqStorageKey();
  ux.storage.setItem(key, stuckRecord());
  ux.input.value = "second message while the first is live";
  ux.submitForm();
  await settle();
  await settle();

  assert.ok(
    calls.some(([u]) => u === "/api/chat/request/req_stuck_1"),
    "reconcile GET for the live request id",
  );
  assert.equal(
    calls.some(([u, m]) => u === "/api/chat" && m === "POST"),
    false,
    "no resend while the prior request is live",
  );
  assert.match(
    ux.storage.getItem(key) || "",
    /creq_stuck_0000000000000000000001/,
    "live identity retained",
  );
});
