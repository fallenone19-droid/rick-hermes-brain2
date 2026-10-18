import assert from "node:assert/strict";
import test from "node:test";
import { capsForTest, evaluateTestMode, NO_DAILY_LIMIT, testModeLine } from "./test-mode";
import { evaluateMax, parseMaxReading } from "./claude-max";

const T0 = "2026-10-18T14:30:00Z";
const at = (h: number) => new Date(Date.parse(T0) + h * 3_600_000);
const file = { started_at: T0, hours: 24, workers: 2, remove_daily_limit: true };

test("the test runs for 24 hours from its start and then it is simply over", () => {
  assert.equal(evaluateTestMode(file, null, at(-1)).active, false, "not started");
  const on = evaluateTestMode(file, null, at(1));
  assert.deepEqual([on.active, on.workers, on.removeDailyLimit, on.endsAt], [true, 2, true, "2026-10-19T14:30:00.000Z"]);
  assert.equal(evaluateTestMode(file, null, at(24)).active, false, "over at exactly 24 h");
  assert.equal(evaluateTestMode(null, null, at(1)).active, false);
  assert.equal(evaluateTestMode({ started_at: "nope" }, null, at(1)).active, false);
});

test("never more than two workers, whatever the file says; a backstop cuts it to one and says why", () => {
  assert.equal(evaluateTestMode({ ...file, workers: 9 }, null, at(1)).workers, 2);
  assert.equal(evaluateTestMode({ ...file, workers: 0 }, null, at(1)).workers, 1);
  const cut = evaluateTestMode(file, { workers_cap: 1, reason: "Claude Max is on track to run out" }, at(2));
  assert.deepEqual([cut.workers, cut.backstop], [1, "Claude Max is on track to run out"]);
  assert.match(testModeLine(cut), /1 worker at once.*Cut to one worker: Claude Max/);
});

test("only the daily limit is lifted, only while the test runs; the waiting-approval cap stays", () => {
  const base = { dailyLaunch: 10, waitingGate: 3 };
  assert.deepEqual(capsForTest(base, evaluateTestMode(file, null, at(1))), { dailyLaunch: NO_DAILY_LIMIT, waitingGate: 3 });
  assert.deepEqual(capsForTest(base, evaluateTestMode(file, null, at(30))), base);
  assert.deepEqual(capsForTest(base, evaluateTestMode({ ...file, remove_daily_limit: false }, null, at(1))), base);
});

test("Claude Max: a reading that paces past 100% by Friday 8 PM ET means 'on track to run out'", () => {
  const reset = "2026-10-24T00:00:00Z"; // Friday 8 PM EDT
  // 3.5 days into the week at 60% -> pace 120%
  const hot = evaluateMax(parseMaxReading({ as_of: "2026-10-20T12:00:00Z", percent_used: 60, resets_at: reset }), new Date("2026-10-20T13:00:00Z"));
  assert.equal(hot.onTrackToRunOut, true);
  assert.equal(hot.projectedPercent, 120);
  const fine = evaluateMax(parseMaxReading({ as_of: "2026-10-20T12:00:00Z", percent_used: 30, resets_at: reset }), new Date("2026-10-20T13:00:00Z"));
  assert.equal(fine.onTrackToRunOut, false);
  assert.equal(evaluateMax(null, new Date()).known, false);
  assert.equal(evaluateMax(parseMaxReading({ as_of: "2026-10-20T12:00:00Z", percent_used: 30, resets_at: reset }), new Date("2026-10-22T13:00:00Z")).stale, true);
  assert.equal(evaluateMax(parseMaxReading({ as_of: "2026-10-20T12:00:00Z", percent_used: 30, resets_at: reset }), new Date("2026-10-25T00:00:00Z")).known, false, "a reading from a finished week says nothing");
  assert.equal(parseMaxReading({ percent_used: 130, as_of: "x", resets_at: reset }), null);
});
