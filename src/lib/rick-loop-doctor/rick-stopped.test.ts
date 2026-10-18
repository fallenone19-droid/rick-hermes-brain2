import assert from "node:assert/strict";
import test from "node:test";
import { gaveUpNotice, isHardStop, stopNoticeForLaunchBlock, stopNoticeForLogin, WORKING_AGAIN } from "./rick-stopped";

test("busy is not stopped: a slot in use, a gate being published or approvals waiting never say 'Rick stopped'", () => {
  for (const reason of ["1 of 1 worker slots are in use", "a pull request is being gated this pass", "the next task is in the same area as a running one", "3 worker approvals are waiting on Michael (limit 3)", "paused for inspection capacity (4 pull requests are waiting)"]) {
    assert.equal(isHardStop(reason), false, reason);
  }
});

test("cap, limit, pause and a full disk are stops, each with one line of why and one of what to do", () => {
  const cap = stopNoticeForLaunchBlock("the monthly Cursor spend cap is reached");
  assert.equal(cap.title, "Rick has stopped");
  assert.equal(cap.message, "The monthly Cursor spend cap is reached, so Rick cannot start new work.\nRaise the spend cap or wait for the credits to renew, then Rick starts again on its own.");
  assert.match(stopNoticeForLaunchBlock("Rick is paused (by Michael)").message, /\nOpen Home and press Resume/);
  assert.match(stopNoticeForLaunchBlock("today's launch limit (10) is used up").message, /\nRick starts again after the daily reset/);
  assert.match(stopNoticeForLaunchBlock("the PC's temporary space is 91% full (new workers stop at 90%)").message, /\nFree up disk space/);
  for (const reason of ["the monthly Cursor spend cap is reached", "Rick is paused (x)", "today's launch limit (10) is used up"]) assert.equal(isHardStop(reason), true);
});

test("no message carries a gate id, a hash or a leftover colon label", () => {
  const all = [stopNoticeForLaunchBlock("the monthly Cursor spend cap is reached"), stopNoticeForLogin(), gaveUpNotice("loop-lesson-fix-l-004", 3), { ...WORKING_AGAIN, key: "x" }];
  for (const n of all) {
    assert.doesNotMatch(`${n.title}\n${n.message}`, /dhg_|[0-9a-f]{7,}|Rick alert:/);
    assert.equal(n.message.split("\n").length, 2, "one line on what happened, one on what to do");
  }
  assert.equal(gaveUpNotice("loop-lesson-fix-l-004", 3).message.split("\n")[0], '"loop lesson fix l 004" failed its quality check 3 times.');
});
