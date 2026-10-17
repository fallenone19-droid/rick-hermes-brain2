import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_STOP_ATTEMPTS, stopDecision } from "./confirm-stop";

describe("a reaped Cursor agent is confirmed stopped before the task can be retried (no double spend)", () => {
  it("an already-ended run, or a run that reads as ended after the stop request, is closed and may be retried", () => {
    assert.deepEqual(stopDecision({ runEnded: true, statusAfter: null, attempts: 0 }).action, "close");
    for (const s of ["FINISHED", "ERROR", "CANCELLED", "EXPIRED"]) {
      const d = stopDecision({ runEnded: false, statusAfter: s, attempts: 1 });
      assert.equal(d.action, "close", s);
      assert.equal(d.retryAllowed, true);
    }
  });
  it("a run still RUNNING (or unreadable) after the stop request is NOT closed and NOT retried: the stop is asked again next pass", () => {
    for (const s of ["RUNNING", "UNKNOWN", null]) {
      const d = stopDecision({ runEnded: false, statusAfter: s, attempts: 1 });
      assert.equal(d.action, "wait", String(s));
      assert.equal(d.retryAllowed, false);
    }
  });
  it(`after ${MAX_STOP_ATTEMPTS} tries it gives up: the job is closed so the slot frees, but the task is never retried and Michael is told`, () => {
    const d = stopDecision({ runEnded: false, statusAfter: "RUNNING", attempts: MAX_STOP_ATTEMPTS });
    assert.equal(d.action, "give_up");
    assert.equal(d.retryAllowed, false);
  });
});
