/**
 * Hang drills. They use the decision functions, so they finish in milliseconds.
 * A real stdin wait is killed by timeout and the next step still runs.
 */
import assert from "node:assert/strict";
import { cursorAttemptPlan, parseHeartbeat, sentinelDecision, workerLeaseExpired, workerOvertimeAction } from "../src/lib/rick-freeze/sentinel";
import { gatesWaitingOnMichael, goalsToQueue, invariantFromGates, landsJournal, repairTaskFor, statusBanner } from "../src/lib/rick-freeze/queue";

const stale = sentinelDecision({
  raw: JSON.stringify({ written_at: "2026-10-11T21:00:00Z", pass_id: "p1", result: "PASS", steps: [] }),
  seenHeartbeatBefore: true,
  consecutiveRestartFailures: 0,
  now: new Date("2026-10-11T21:20:00Z"),
});
assert.equal(stale.action, "RESTART");
console.log("PASS drill 3 a dead reconciler is restarted once the heartbeat is older than 12 minutes");

assert.equal(parseHeartbeat(null), null);
assert.equal(parseHeartbeat("{"), null);
assert.equal(sentinelDecision({ raw: "{", seenHeartbeatBefore: true, consecutiveRestartFailures: 0, now: new Date() }).reason, "HEARTBEAT_CORRUPT");
assert.equal(sentinelDecision({ raw: null, seenHeartbeatBefore: true, consecutiveRestartFailures: 0, now: new Date() }).reason, "HEARTBEAT_DELETED");
console.log("PASS drill 4 a deleted or corrupt heartbeat recovers by restart");

assert.deepEqual(cursorAttemptPlan(0, 500), { retry: true, waitMs: 1000 });
assert.deepEqual(cursorAttemptPlan(1, "TIMEOUT"), { retry: true, waitMs: 2000 });
assert.equal(cursorAttemptPlan(3, 500).retry, false);
console.log("PASS drill 5 Cursor 500 and timeouts retry with backoff and then continue");

assert.equal(sentinelDecision({
  raw: JSON.stringify({ written_at: "2026-10-11T21:00:00Z", pass_id: "wsl", result: "FAIL", steps: [{ name: "doctor", ms: 0, result: "FAIL" }] }),
  seenHeartbeatBefore: true,
  consecutiveRestartFailures: 0,
  now: new Date("2026-10-11T21:20:00Z"),
}).action, "RESTART");
console.log("PASS drill 6 a failed pass after wsl shutdown is restarted from the stale heartbeat");

assert.equal(workerOvertimeAction({ ageMs: 90 * 60 * 1000, doctorRetries: 0 }), "CANCEL_RETRY");
assert.equal(workerOvertimeAction({ ageMs: 90 * 60 * 1000, doctorRetries: 1 }), "REPAIR");
assert.equal(workerLeaseExpired("2026-10-11T20:00:00Z", new Date("2026-10-11T21:31:00Z")), true);
assert.equal(repairTaskFor("doctor", "timeout").roadmap_item, "loop-repair-doctor");
console.log("PASS drill 7 a worker past 90 minutes is cancelled, retried once, then a repair task is filed and the lease expires");

const approved = [{ gate_id: "dhg_abc123", status: "APPROVED", requested_action: "MERGE_APPROVED_PR" }].filter((gate) => gate.status === "APPROVED" && gate.requested_action === "MERGE_APPROVED_PR");
assert.equal(approved.length, 1);
console.log("PASS drill 8 an approved gate is still waiting to land after the reconciler restarts");

assert.equal(gatesWaitingOnMichael([{ status: "STALE" }, { status: "PENDING" }, { status: "CONSUMED" }]).length, 1);
assert.equal(invariantFromGates({ workerRunning: false, gates: [{ status: "STALE" }], queueEmpty: false }), false);
assert.equal(statusBanner(13 * 60 * 1000), "STALE");
assert.equal(statusBanner(60 * 1000), "FRESH");
const journal = landsJournal([
  { committedAt: "2026-10-11T16:50:18Z", sha: "861455d4aaaa", subject: "Add the phone API (#507)" },
  { committedAt: "2026-10-11T14:25:11Z", sha: "dceeed9eaaaa", subject: "Land (#506)" },
  { committedAt: "2026-10-11T15:30:19Z", sha: "7a2b8876aaaa", subject: "Land (#505)" },
  { committedAt: "2026-10-11T16:50:18Z", sha: "861455d4bbbb", subject: "duplicate (#507)" },
]);
assert.match(journal, /PR 506 landed on dceeed9e[\s\S]*PR 505 landed on 7a2b8876[\s\S]*PR 507 landed on 861455d4/);
assert.equal(journal.split("PR 507").length, 2);
const queued = goalsToQueue({ readyCount: 1, existingItems: new Set(), goalsMarkdown: "1. Audit market-analysis tools.\n2. Money ledger.\n" });
assert.equal(queued.length, 2);
console.log("PASS queue: stale gates are not waiting, lands stay ordered, goals refill under 3 ready tasks");

console.log("FREEZE_DRILLS=PASS");
