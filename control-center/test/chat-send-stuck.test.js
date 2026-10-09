import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  clearActiveRequestObservation,
  isActiveObservationStale,
} from "../lib/rick-chat-ux-lifecycle.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TIMEOUT = 150_000;
const STUCK_RAW = JSON.stringify({
  clientRequestId: "creq_ed48c0f529df4e0c9fa1c0b13c8ef492",
  requestId: null,
  state: "QUEUED",
  pollingStopped: false,
  updatedAt: "2026-10-08T13:10:39.356Z",
});

function memoryStorage(initial) {
  const data = new Map(initial || []);
  return {
    getItem(k) {
      return data.has(k) ? data.get(k) : null;
    },
    setItem(k, v) {
      data.set(k, String(v));
    },
    removeItem(k) {
      data.delete(k);
    },
  };
}

describe("stuck chat send identity", () => {
  it("treats the Electron QUEUED record as older than the request timeout", () => {
    const now = Date.parse("2026-10-09T23:30:00.000Z");
    assert.equal(isActiveObservationStale(STUCK_RAW, now, TIMEOUT), true);
    assert.equal(isActiveObservationStale(STUCK_RAW, Date.parse("2026-10-08T13:11:00.000Z"), TIMEOUT), false);
  });

  it("clears a malformed identity only when its updatedAt is stale", () => {
    const storage = memoryStorage([["rick.cc.chatActiveRequest.v1", STUCK_RAW]]);
    const refused = clearActiveRequestObservation(storage, {
      reason: "STALE_OBSERVATION_TIMEOUT",
      nowMs: Date.parse("2026-10-08T13:11:00.000Z"),
      timeoutMs: TIMEOUT,
    });
    assert.equal(refused.ok, false);
    assert.equal(storage.getItem("rick.cc.chatActiveRequest.v1"), STUCK_RAW);
    const cleared = clearActiveRequestObservation(storage, {
      reason: "STALE_OBSERVATION_TIMEOUT",
      nowMs: Date.parse("2026-10-09T23:30:00.000Z"),
      timeoutMs: TIMEOUT,
    });
    assert.equal(cleared.ok, true);
    assert.equal(storage.getItem("rick.cc.chatActiveRequest.v1"), null);
  });

  it("binds New Chat clicks to buttons, not the composer form", () => {
    const ux = fs.readFileSync(path.join(ROOT, "public/rick-chat-ux.js"), "utf8");
    assert.match(ux, /querySelectorAll\("button\[data-rick-chat-new\]"\)/);
    assert.match(ux, /in_flight/);
    assert.match(ux, /STALE_OBSERVATION_TIMEOUT/);
    assert.doesNotMatch(
      ux,
      /querySelectorAll\("\[data-rick-chat-new\]"\)/,
    );
  });
});
