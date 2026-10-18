import assert from "node:assert/strict";
import test from "node:test";
import { clearSends, gaveUpNotice, gaveUpSend, isHardStop, launchStopSends, stopNoticeForLaunchBlock, stopNoticeForLogin, stopSends, WORKING_AGAIN } from "./rick-stopped";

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


test("doctor pass: a spend-cap 'no launch' writes ONE stopped row, the same stop again writes nothing, a launch clears it and writes ONE working row", () => {
  const cap = [{ kind: "no_launch", reason: "the monthly Cursor spend cap is reached" }];
  const first = launchStopSends(cap, {});
  assert.equal(first.length, 1);
  assert.equal(first[0].kind, "stopped");
  assert.equal(first[0].key, "launch");
  assert.equal(first[0].message, "The monthly Cursor spend cap is reached, so Rick cannot start new work.\nRaise the spend cap or wait for the credits to renew, then Rick starts again on its own.");
  const inbox = { "stopped:launch": String(first[0].message) };
  assert.deepEqual(launchStopSends(cap, inbox), [], "no second row, so no second push");
  const back = launchStopSends([{ kind: "launch_next" }], inbox);
  assert.deepEqual(back.map((s) => s.kind), ["resolve", "working"]);
  assert.equal((back[0] as { id: string }).id, "stopped:launch");
  assert.deepEqual(launchStopSends([{ kind: "launch_next" }], {}), [], "nothing was stopped, nothing to announce");
});

test("a busy slot is not a stop and does not announce working-again when nothing was stopped; with a stop open it clears it", () => {
  const busy = [{ kind: "no_launch", reason: "1 of 1 worker slots are in use" }];
  assert.deepEqual(launchStopSends(busy, {}), []);
  assert.deepEqual(launchStopSends(busy, { "stopped:launch": "x" }).map((s) => s.kind), ["resolve", "working"]);
  assert.deepEqual(launchStopSends([], { "stopped:launch": "x" }), [], "no runnable work and no change: the stop stands");
});

test("two causes: clearing one does not say 'working again' while the other stands; the guard's no-progress row goes with the launch stop", () => {
  const both = { "stopped:launch": "x", "stopped:login": "y" };
  assert.deepEqual(clearSends("launch", both).map((s) => s.kind), ["resolve"]);
  assert.deepEqual(clearSends("login", { "stopped:login": "y" }).map((s) => s.kind), ["resolve", "working"]);
  const guard = launchStopSends([{ kind: "launch_next" }], { "alert:guard-no-progress": "Rick made no progress" });
  assert.deepEqual(guard.map((s) => s.kind), ["resolve", "working"]);
  assert.equal(stopSends(stopNoticeForLogin(), {})[0].key, "login");
});

test("a task that failed three times writes one gave-up row", () => {
  assert.deepEqual(gaveUpSend("loop-lesson-fix-l-004", 3), {
    kind: "gave-up",
    key: "loop-lesson-fix-l-004",
    title: "Rick gave up on a task",
    message: '"loop lesson fix l 004" failed its quality check 3 times.\nOpen Approvals or Home to decide what to do next.',
  });
});
