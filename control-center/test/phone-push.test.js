import test from "node:test";
import assert from "node:assert/strict";
import { applyPushPolicy, classifyAlert, emptyPushState, plainText } from "../lib/phone-push.js";

const NOON = new Date("2026-10-18T16:00:00Z"); // 12:00 ET
const MIDNIGHT = new Date("2026-10-18T04:00:00Z"); // 00:00 ET
const at = (now, minutesAgo = 0) => new Date(now.getTime() - minutesAgo * 60_000).toISOString();
const row = (id, kind, body, when, extra = {}) => ({ id, kind, title: "t", body, screen: "Alerts", at: when, revision: when, ...extra });
const pend = (...pairs) => ({ pendingGates: new Map(pairs) });
// A state that has already run once, so rows are news and not first-run history.
const live = () => ({ ...emptyPushState(), decided: { seen: false } });

test("the push kinds are classified; everything else is silent", () => {
  assert.equal(classifyAlert({ id: "job-done:dl_1", kind: "job-done" }), "job-done");
  assert.equal(classifyAlert({ id: "alert:cc-down", kind: "alert" }), "silent");
  assert.equal(classifyAlert({ id: "alert:doctor-code-behind", kind: "alert" }), "silent");
  assert.equal(classifyAlert({ id: "morning:guard-alive", kind: "morning" }), "silent");
  assert.equal(classifyAlert({ id: "alert:guard-no-progress", kind: "alert" }), "stopped");
  assert.equal(classifyAlert({ id: "stopped:launch", kind: "stopped" }), "stopped");
  assert.equal(classifyAlert({ id: "working:rick", kind: "working" }), "working");
  assert.equal(classifyAlert({ id: "gave-up:x", kind: "gave-up" }), "gave-up");
  assert.equal(classifyAlert({ id: "morning:morning-summary:2026-10-18", kind: "morning" }), "morning");
  assert.equal(classifyAlert({ id: "approval:dhg_1", kind: "approval" }), "needs-michael");
});

test("Discord, recovered pairs, reminders and re-gate notices never reach the phone or the list", () => {
  const rows = [
    row("alert:gate-not-posted:dhg_1", "alert", "approval dhg_1 was not posted to Discord", at(NOON)),
    row("alert:identity-stuck", "alert", "Discord identity stuck", at(NOON)),
    row("recovered:cc-down", "recovered", "Rick recovered: Command Center is up.", at(NOON)),
    row("reminder:dhg_1", "reminder", "Still waiting", at(NOON)),
    row("alert:needs-regate:dhg_9", "alert", "pull request 763 needs a new approval", at(NOON)),
  ];
  assert.deepEqual(applyPushPolicy(rows, pend(), live(), NOON).rows, []);
});

test("a needs-you push is one per pull request, never repeated, and a re-gate does not push again", () => {
  const first = row("approval:dhg_a", "approval", "Rick needs you to approve: [AMBER] Lets Rick pause.", at(NOON, 1));
  const one = applyPushPolicy([first], pend(["dhg_a", 761]), live(), NOON);
  assert.equal(one.rows[0].push, true);
  assert.equal(one.rows[0].title, "Rick needs you");
  assert.equal(one.rows[0].body, "Lets Rick pause.\nOpen Approvals to approve or deny.");
  assert.equal(one.rows[0].screen, "Approvals");
  // later: the same pull request is re-gated (new gate id, same PR)
  const later = new Date(NOON.getTime() + 3_600_000);
  const regate = row("approval:dhg_b", "approval", "Rick needs you to approve: [AMBER] Lets Rick pause.", at(later, 1));
  const two = applyPushPolicy([first, regate], pend(["dhg_b", 761]), one.state, later);
  assert.deepEqual(two.rows.map((r) => [r.id, r.push]), [["approval:dhg_b", false]]);
  // and the same row seen again keeps its first decision
  const three = applyPushPolicy([first], pend(["dhg_a", 761]), one.state, later);
  assert.equal(three.rows[0].push, true, "the decision is kept, so a poll that missed it still gets it");
});

test("a closed or finished approval is not shown or pushed", () => {
  const closed = row("approval:dhg_c", "approval", "Rick needs you to approve: [AMBER] x", at(NOON, 1));
  assert.deepEqual(applyPushPolicy([closed], pend(), live(), NOON).rows, []);
});

test("RED approvals say so in plain words", () => {
  const red = row("approval:dhg_ed1", "approval", "Rick needs you to approve: [RED] Lists 3 books for sale.", at(NOON, 1));
  const out = applyPushPolicy([red], pend(["dhg_ed1", 5]), live(), NOON).rows[0];
  assert.match(out.body, /^This one is high risk \(red\)\. Lists 3 books for sale\.\n/);
});

test("night: needs-you rows wait for the morning summary instead of buzzing", () => {
  const r = row("approval:dhg_ab9", "approval", "Rick needs you to approve: [GREEN] x", at(MIDNIGHT, 1));
  const out = applyPushPolicy([r], pend(["dhg_ab9", 7]), live(), MIDNIGHT);
  assert.equal(out.rows[0].push, false);
  const morning = applyPushPolicy([r], pend(["dhg_ab9", 7]), out.state, new Date(MIDNIGHT.getTime() + 8 * 3_600_000));
  assert.equal(morning.rows[0].push, false, "and it never turns into a push later");
});

test("Rick stopped: pushed once at any hour, then ONE 'working again'; a repeat does nothing", () => {
  const stopped = row("stopped:launch", "stopped", "The monthly Cursor spend cap is reached, so Rick cannot start new work.\nRaise the spend cap.", at(MIDNIGHT, 1));
  const one = applyPushPolicy([stopped], pend(), live(), MIDNIGHT);
  assert.equal(one.rows[0].push, true);
  assert.equal(one.rows[0].screen, "Home");
  const again = { ...stopped, revision: at(MIDNIGHT, 0), at: at(MIDNIGHT, 0) };
  const two = applyPushPolicy([again], pend(), one.state, MIDNIGHT);
  assert.equal(two.rows[0].push, false, "the same stop does not buzz twice");
  const later = new Date(MIDNIGHT.getTime() + 3_600_000);
  const working = row("working:rick", "working", "Rick can start work again.\nNothing for you to do.", at(later, 0));
  const three = applyPushPolicy([working], pend(), two.state, later);
  assert.equal(three.rows[0].push, true);
  const four = applyPushPolicy([{ ...working, revision: "x2", at: at(later, -1) }], pend(), three.state, later);
  assert.deepEqual(four.rows, [], "a working-again with nothing stopped is not even listed");
});

test("the outside guard's no-progress row is the same stop, in plain English, and does not double a doctor stop", () => {
  const guard = row("alert:guard-no-progress", "alert", "Rick made no progress for 3h with 21 task(s) ready, because: No new worker started: the monthly Cursor spend cap is reached.", at(NOON, 1));
  const out = applyPushPolicy([guard], pend(), live(), NOON).rows[0];
  assert.equal(out.push, true);
  assert.equal(out.title, "Rick has stopped");
  assert.match(out.body, /^Rick is not starting new work: the monthly Cursor spend cap is reached\.\nOpen Home/);
  const doctorFirst = applyPushPolicy([row("stopped:launch", "stopped", "x\ny", at(NOON, 5)), guard], pend(), live(), NOON).rows;
  assert.deepEqual(doctorFirst.map((r) => r.push), [true, false]);
});

test("at most one push per 30 minutes, but needs-you, stopped, working-again, the morning summary and the test push are never held back", () => {
  const gaveUp1 = row("gave-up:a", "gave-up", "a failed 3 times", at(NOON, 2));
  const gaveUp2 = row("gave-up:b", "gave-up", "b failed 3 times", at(NOON, 1));
  const held = applyPushPolicy([gaveUp1, gaveUp2], pend(), live(), NOON);
  assert.deepEqual(held.rows.map((r) => r.push), [true, false], "a second gave-up inside 30 minutes waits");
  // ...but it is only delayed: once the window has passed it still gets its push (it is not lost)
  const later = new Date(NOON.getTime() + 31 * 60_000);
  assert.deepEqual(applyPushPolicy([gaveUp1, gaveUp2], pend(), held.state, later).rows.map((r) => r.push), [true, true]);
  // and a plain silent row never pushes, however long we wait
  const quietRow = row("alert:cc-down", "alert", "Command Center is down.", at(NOON, 1));
  assert.deepEqual(applyPushPolicy([quietRow], pend(), live(), NOON).rows.map((r) => r.push), [false]);
  assert.deepEqual(applyPushPolicy([quietRow], pend(), held.state, later).rows.map((r) => r.push), [false]);
  // each exempt class, right after a gave-up push
  const need = row("approval:dhg_dd7", "approval", "Rick needs you to approve: [GREEN] y", at(NOON, 0));
  assert.deepEqual(applyPushPolicy([gaveUp1, need], pend(["dhg_dd7", 9]), live(), NOON).rows.map((r) => r.push), [true, true], "needs-you");
  const stopped = row("stopped:launch", "stopped", "x\ny", at(NOON, 0));
  const afterStop = applyPushPolicy([gaveUp1, stopped], pend(), live(), NOON);
  assert.deepEqual(afterStop.rows.map((r) => r.push), [true, true], "stopped");
  assert.ok(afterStop.state.stopOpen, "and the stop is open, so the next one is not announced twice");
  const working = row("working:rick", "working", "x\ny", at(NOON, 0));
  assert.deepEqual(applyPushPolicy([gaveUp1, stopped, working], pend(), live(), NOON).rows.map((r) => r.push), [true, true, true], "working again");
  const morning = row("morning:morning-summary:2026-10-18", "morning", "x\ny", at(NOON, 0));
  assert.deepEqual(applyPushPolicy([gaveUp1, morning], pend(), live(), NOON).rows.map((r) => r.push), [true, true], "morning summary");
  const test = row("test:abc", "test", "x", at(NOON, 0));
  assert.deepEqual(applyPushPolicy([gaveUp1, test], pend(), live(), NOON).rows.map((r) => r.push), [true, true], "test push");
});

test("holding a push back never leaves a stop open that nobody was told about", () => {
  // A gave-up inside the window is held back; it must not touch the stop state either.
  const gaveUp1 = row("gave-up:a", "gave-up", "a", at(NOON, 5));
  const first = applyPushPolicy([gaveUp1], pend(), live(), NOON);
  const gaveUp2 = row("gave-up:b", "gave-up", "b", at(NOON, 1));
  const second = applyPushPolicy([gaveUp1, gaveUp2], pend(), first.state, NOON);
  assert.equal(second.rows.find((r) => r.id === "gave-up:b").push, false);
  assert.equal(second.state.stopOpen, null);
  // And a stop right after is still announced.
  const stopped = row("stopped:launch", "stopped", "x\ny", at(NOON, 0));
  assert.equal(applyPushPolicy([gaveUp1, gaveUp2, stopped], pend(), second.state, NOON).rows.find((r) => r.id === "stopped:launch").push, true);
});

test("old rows and the very first run are history: nothing buzzes", () => {
  const old = row("approval:dhg_0ad", "approval", "Rick needs you to approve: [GREEN] y", at(NOON, 6 * 60));
  assert.equal(applyPushPolicy([old], pend(["dhg_0ad", 1]), live(), NOON).rows[0].push, false);
  const fresh = row("approval:dhg_fe1", "approval", "Rick needs you to approve: [GREEN] y", at(NOON, 1));
  assert.equal(applyPushPolicy([fresh], pend(["dhg_fe1", 2]), null, NOON).rows[0].push, false, "first run");
});

test("no gate id or commit hash is ever in a message", () => {
  assert.equal(plainText("approval dhg_575a0818af0db041 landed at 7363462d and 12 more"), "approval landed at and 12 more");
  const r = row("approval:dhg_cc4", "approval", "Rick needs you to approve: [AMBER] Fixes dhg_575a0818af0db041 (commit 7363462d).", at(NOON, 1));
  const out = applyPushPolicy([r], pend(["dhg_cc4", 3]), live(), NOON).rows[0];
  assert.doesNotMatch(`${out.title} ${out.body}`, /dhg_|[0-9a-f]{7,}/);
});

test("the morning summary pushes once and opens Home", () => {
  const m = row("morning:morning-summary:2026-10-18", "morning", "Good morning.\nOne thing waits for you.", at(NOON, 1));
  const out = applyPushPolicy([m], pend(), live(), NOON).rows[0];
  assert.equal(out.push, true);
  assert.equal(out.screen, "Home");
});

test("an old alert that has a newer 'recovered' row is over and not listed", () => {
  const rows = [row("alert:cc-down", "alert", "Command Center is down.", at(NOON, 120)), row("recovered:cc-down", "recovered", "up", at(NOON, 10)), row("alert:other", "alert", "x", at(NOON, 5))];
  assert.deepEqual(applyPushPolicy(rows, pend(), live(), NOON).rows.map((r) => r.id), ["alert:other"]);
});

test("the 'Send test notification' row buzzes (it exists to prove the phone gets pushes)", () => {
  const out = applyPushPolicy([row("test:abc", "test", "It works.", at(NOON, 1))], pend(), live(), NOON).rows;
  assert.deepEqual(out.map((r) => [r.id, r.push]), [["test:abc", true]]);
});

test("a stop that is still standing is told even if the phone was off for hours; an old needs-you row is not", () => {
  const stop = row("stopped:launch", "stopped", "x\ny", at(NOON, 6 * 60));
  assert.equal(applyPushPolicy([stop], pend(), live(), NOON).rows[0].push, true);
  const old = row("approval:dhg_0ad", "approval", "Rick needs you to approve: [GREEN] y", at(NOON, 6 * 60));
  assert.equal(applyPushPolicy([old], pend(["dhg_0ad", 1]), live(), NOON).rows[0].push, false);
});

test("job done buzzes once (fresh, Chat screen) and obeys the 30-minute cap", () => {
  // A delivered build -> one push that opens Chat.
  const r = row("job-done:dl_abc", "job-done", "SpoofCaller (3.0) is built and delivered.", at(NOON), { title: "Rick finished a job", screen: "Chat" });
  const once = applyPushPolicy([r], pend(), live(), NOON);
  const done = once.rows.find((x) => x.id === "job-done:dl_abc");
  assert.ok(done && done.push, "a fresh job-done row pushes");
  assert.equal(done.screen, "Chat");
  assert.equal(done.title, "Rick finished a job");
  // Not exempt: a second finish within 30 min of a prior push is held (delayed), not pushed now.
  const state = { ...emptyPushState(), decided: { seen: false }, lastPushAt: at(NOON, 5) };
  const r2 = row("job-done:dl_def", "job-done", "Another app delivered.", at(NOON), { title: "Rick finished a job", screen: "Chat" });
  const held = applyPushPolicy([r2], pend(), state, NOON);
  const d2 = held.rows.find((x) => x.id === "job-done:dl_def");
  assert.ok(!d2 || !d2.push, "a second finish inside the 30-minute window does not buzz immediately");
});
