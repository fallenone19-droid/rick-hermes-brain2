import { findDuplicateOpenGate } from "../src/lib/rick-loop-doctor/carry-over";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createPublicKey } from "node:crypto";
import { OVERRIDE_PUBLIC_KEY_REL, pinnedOverridePublicKey } from "../src/lib/rick-inspector/override";
import {
  DOCTOR_IDLE_MS,
  DOCTOR_WAITING_GATE_CAP,
  DOCTOR_STALL_MS,
  explainBlockedTasks,
  gatesNeedingRefresh,
  launchBlockedByArea,
  missingHeartbeatIsStale,
  invariantHolds,
  dropLandedWorkNote,
  filesAlreadyLanded,
  approvedGatesAwaitingLand,
  loopEditAllowed,
  planDoctorPass,
  pushGuard,
  prNumberFromUrl,
  publishGiveUp,
  roadmapItemAlreadyLanded,
  workerProtectedPrompt,
  type DoctorJob,
} from "../src/lib/rick-loop-doctor/decide";
import { buildSnapshot, doctorLogSince, scrubText } from "../src/lib/rick-loop-doctor/mirror";

const now = new Date("2026-10-11T12:00:00.000Z");
assert.equal(prNumberFromUrl("https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/497"), 497);
assert.equal(prNumberFromUrl(""), null);
assert.deepEqual(
  filesAlreadyLanded(["control-center/server.js", "control-center/lib/nav.js"], ["control-center/server.js", "control-center/lib/health-ops-status.js"]),
  ["control-center/server.js"],
);
assert.equal(approvedGatesAwaitingLand([{ gate_id: "dhg_abc", status: "PENDING" }]).length, 0);
assert.equal(
  approvedGatesAwaitingLand([{ gate_id: "dhg_abc123", status: "APPROVED", requested_action: "MERGE_APPROVED_PR" }]).length,
  1,
);
assert.match(dropLandedWorkNote(504, ["control-center/server.js"]), /504/);
assert.match(dropLandedWorkNote(504, ["control-center/server.js"]), /already done/);

const finished: DoctorJob = {
  id: "wj_done",
  taskId: "rt_a",
  roadmapItem: "rick-survive-reboots",
  startedAt: "2026-10-11T11:30:00.000Z",
  doctorRetries: 0,
  runStatus: "FINISHED",
  prNumber: 497,
  prAlreadyGated: false,
};
const publish = planDoctorPass({
  now,
  jobs: [finished],
  runnableTaskCount: 1,
  waitingGateCount: 0,
  launchesToday: 1,
  lastProgressAt: now.toISOString(),
  idleAlertOpen: false,
  heals: [],
});
assert.equal(publish[0]?.kind, "publish_gate");
assert.equal(publish.some((a) => a.kind === "launch_next"), false);

const noPr: DoctorJob = { ...finished, prNumber: null };
const firstFail = planDoctorPass({
  now,
  jobs: [noPr],
  runnableTaskCount: 1,
  waitingGateCount: 0,
  launchesToday: 1,
  lastProgressAt: now.toISOString(),
  idleAlertOpen: false,
  heals: [],
});
const fail = firstFail.find((a) => a.kind === "fail_job");
assert.ok(fail && fail.kind === "fail_job" && fail.retry === true && fail.reason === "FINISHED_NO_PR");

const second = planDoctorPass({
  now,
  jobs: [{ ...noPr, doctorRetries: 1 }],
  runnableTaskCount: 2,
  waitingGateCount: 0,
  launchesToday: 1,
  lastProgressAt: now.toISOString(),
  idleAlertOpen: false,
  heals: [],
});
assert.ok(second.some((a) => a.kind === "fail_job" && a.kind === "fail_job" && a.retry === false));
assert.ok(second.some((a) => a.kind === "alert_skipped"));
assert.ok(second.some((a) => a.kind === "launch_next"));

const stalled = planDoctorPass({
  now,
  jobs: [{
    ...finished,
    runStatus: "RUNNING",
    prNumber: null,
    startedAt: new Date(now.getTime() - DOCTOR_STALL_MS - 1000).toISOString(),
  }],
  runnableTaskCount: 0,
  waitingGateCount: 0,
  launchesToday: 1,
  lastProgressAt: now.toISOString(),
  idleAlertOpen: false,
  heals: [{ key: "tool", line: "Installed the missing job-close tool." }],
});
assert.ok(stalled.some((a) => a.kind === "heal"), "the heal action is still planned (its position in the list is not part of the rule)");
assert.ok(stalled.some((a) => a.kind === "fail_job" && a.reason === "JOB_OVER_120_MIN" && a.runEnded === false));

const idle = planDoctorPass({
  now,
  jobs: [],
  runnableTaskCount: 0,
  waitingGateCount: 0,
  launchesToday: 8,
  lastProgressAt: new Date(now.getTime() - DOCTOR_IDLE_MS - 1000).toISOString(),
  idleAlertOpen: false,
  heals: [],
});
assert.ok(idle.some((a) => a.kind === "alert_idle"));
assert.equal(idle.some((a) => a.kind === "launch_next"), false);

const quietOk = planDoctorPass({
  now,
  jobs: [],
  runnableTaskCount: 1,
  waitingGateCount: 2,
  launchesToday: 2,
  lastProgressAt: new Date(now.getTime() - DOCTOR_IDLE_MS - 1000).toISOString(),
  idleAlertOpen: false,
  heals: [],
});
assert.equal(quietOk.some((a) => a.kind === "alert_idle"), false);
assert.ok(quietOk.some((a) => a.kind === "launch_next"));

// A few waiting approvals do not stop Rick (679: they only block tasks that touch the same files); the cap does.
const notCapped = planDoctorPass({
  now,
  jobs: [],
  runnableTaskCount: 1,
  waitingGateCount: DOCTOR_WAITING_GATE_CAP - 1,
  launchesToday: 1,
  lastProgressAt: now.toISOString(),
  idleAlertOpen: false,
  heals: [],
});
assert.ok(notCapped.some((a) => a.kind === "launch_next"), "below the cap a worker still starts");
const capped = planDoctorPass({
  now,
  jobs: [],
  runnableTaskCount: 1,
  waitingGateCount: DOCTOR_WAITING_GATE_CAP,
  launchesToday: 1,
  lastProgressAt: now.toISOString(),
  idleAlertOpen: false,
  heals: [],
});
assert.equal(capped.some((a) => a.kind === "launch_next"), false);

const main = "b".repeat(40);
const old = "a".repeat(40);
const open = new Set([498]);
const refresh = gatesNeedingRefresh([
  { gate_id: "dhg_old", status: "STALE", stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN", pr_number: 498, branch: "cursor/overnight-keeps-working", roadmap_item: "income-money-ledger", bound_base_sha: old, created_at: "2026-10-11T11:20:00.000Z" },
  { gate_id: "dhg_new", status: "PENDING", pr_number: 498, branch: "cursor/overnight-keeps-working", bound_base_sha: main, created_at: "2026-10-11T11:28:00.000Z" },
  { gate_id: "dhg_landed", status: "CONSUMED", pr_number: 497, branch: "cursor/other", bound_base_sha: old, created_at: "2026-10-11T11:00:00.000Z" },
], open);
assert.equal(refresh.length, 0);
const onlyStale = gatesNeedingRefresh([
  { gate_id: "dhg_old", status: "STALE", stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN", pr_number: 498, branch: "cursor/overnight-keeps-working", roadmap_item: "income-money-ledger", bound_base_sha: old, created_at: "2026-10-11T11:24:07.304Z" },
  { gate_id: "dhg_ancient", status: "STALE", stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN", pr_number: 455, branch: "cursor/old", roadmap_item: "old", bound_base_sha: old, created_at: "2026-10-09T17:30:42.285Z" },
], open, now);
assert.equal(onlyStale.length, 1);
assert.equal(gatesNeedingRefresh(onlyStale, new Set(), now).length, 0);
assert.equal(pushGuard("main", "open"), "REFUSE_PUSH_MAIN");
assert.equal(pushGuard("cursor/old", "michael-hall/rick • merged •"), "REFUSE_FORCE_PUSH_MERGED");
assert.equal(pushGuard("cursor/open-branch", "michael-hall/rick • open •"), "allow");
const planned = planDoctorPass({
  now,
  jobs: [],
  runnableTaskCount: 0,
  waitingGateCount: 0,
  launchesToday: 8,
  lastProgressAt: now.toISOString(),
  idleAlertOpen: false,
  heals: [],
  refresh: onlyStale,
});
assert.equal(planned[0]?.kind, "refresh_gate");

const finishedOld: DoctorJob = {
  ...finished,
  startedAt: new Date(now.getTime() - DOCTOR_STALL_MS - 1000).toISOString(),
};
const tooOld = planDoctorPass({
  now,
  jobs: [finishedOld],
  runnableTaskCount: 0,
  waitingGateCount: 0,
  launchesToday: 0,
  lastProgressAt: now.toISOString(),
  idleAlertOpen: false,
  heals: [],
});
// Over 120 minutes but the run FINISHED with a pull request: collect the result and gate it. Never fail and retry finished work.
assert.ok(tooOld.some((a) => a.kind === "publish_gate" && a.prNumber === 497));
assert.ok(!tooOld.some((a) => a.kind === "fail_job"));
// Over 120 minutes, FINISHED, already gated: close it, no failure.
const tooOldGated = planDoctorPass({ now, jobs: [{ ...finishedOld, prAlreadyGated: true }], runnableTaskCount: 0, waitingGateCount: 0, launchesToday: 0, lastProgressAt: now.toISOString(), idleAlertOpen: false, heals: [] });
assert.ok(tooOldGated.some((a) => a.kind === "close_done"));
assert.ok(!tooOldGated.some((a) => a.kind === "fail_job"));
// Over 120 minutes, FINISHED, the Supervisor did not approve the PR: hold it for Michael, no failure, no retry.
const tooOldBlocked = planDoctorPass({ now, jobs: [{ ...finishedOld, prBlocked: true }], runnableTaskCount: 0, waitingGateCount: 0, launchesToday: 0, lastProgressAt: now.toISOString(), idleAlertOpen: false, heals: [] });
assert.ok(tooOldBlocked.some((a) => a.kind === "hold_for_michael" && a.prNumber === 497));
assert.ok(!tooOldBlocked.some((a) => a.kind === "fail_job" || a.kind === "publish_gate"));
// Over 120 minutes, FINISHED, but no pull request: it produced nothing, so it may fail and retry.
const tooOldNoPr = planDoctorPass({ now, jobs: [{ ...finishedOld, prNumber: null }], runnableTaskCount: 0, waitingGateCount: 0, launchesToday: 0, lastProgressAt: now.toISOString(), idleAlertOpen: false, heals: [] });
assert.ok(tooOldNoPr.some((a) => a.kind === "fail_job" && a.reason === "FINISHED_NO_PR" && a.runEnded === true));
assert.equal(publishGiveUp(1), false);
assert.equal(publishGiveUp(2), true);
assert.equal(roadmapItemAlreadyLanded("app-crash-safe", [{ status: "CONSUMED", roadmap_item: "app-crash-safe" }]), true);
assert.equal(launchBlockedByArea(["app-in-app-alerts"], "app-polish-feedback"), true);
assert.equal(launchBlockedByArea(["cc-health-fix-button"], "app-in-app-alerts"), false);
const stuck = planDoctorPass({
  now,
  jobs: [{ ...finished, runStatus: "RUNNING", prNumber: null, startedAt: "2026-10-11T11:50:00.000Z" }],
  runnableTaskCount: 0,
  waitingGateCount: 0,
  launchesToday: 8,
  lastProgressAt: new Date(now.getTime() - DOCTOR_IDLE_MS - 1000).toISOString(),
  idleAlertOpen: false,
  heals: [],
});
assert.ok(stuck.some((a) => a.kind === "alert_idle"));
assert.equal(missingHeartbeatIsStale(new Date(now.getTime() - 16 * 60 * 1000).toISOString(), now), true);
assert.equal(missingHeartbeatIsStale(new Date(now.getTime() - 5 * 60 * 1000).toISOString(), now), false);
assert.match(workerProtectedPrompt(), /do not edit these/i);
const sameArea = planDoctorPass({
  now,
  jobs: [],
  runnableTaskCount: 1,
  waitingGateCount: 0,
  launchesToday: 0,
  lastProgressAt: now.toISOString(),
  idleAlertOpen: false,
  heals: [],
  runningAreas: ["app-in-app-alerts"],
  nextRoadmapItem: "app-polish-feedback",
});
assert.equal(sameArea.some((a) => a.kind === "launch_next"), false);
const watchdog = readFileSync(new URL("./rick-permanent-watchdog.ps1", import.meta.url), "utf8");
assert.doesNotMatch(watchdog, /-lc/);
assert.match(watchdog, /rick-watchdog-once.sh/);
assert.match(watchdog, /WaitForExit\(240000\)/);
assert.match(watchdog, /RickLoopDoctor/);
const sentinel = readFileSync(new URL("./rick-sentinel.ps1", import.meta.url), "utf8");
assert.match(sentinel, /sentinel\.log/);
assert.match(sentinel, /since -lt 15/);
const dirty = "email me@example.com token=abc123 sk-supersecretkey keep-this-sha";
const clean = scrubText(dirty);
assert.equal(clean.includes("me@example.com"), false);
assert.equal(clean.includes("abc123"), false);
assert.equal(clean.includes("sk-supersecretkey"), false);
assert.equal(clean.includes("keep-this-sha"), true);
const day = doctorLogSince(
  "2026-10-10T00:00:00.000Z old\n2026-10-11T12:00:00.000Z new token=hide",
  new Date("2026-10-11T13:00:00.000Z"),
);
assert.equal(day.includes("old"), false);
assert.equal(day.includes("new"), true);
assert.equal(day.includes("hide"), false);
const snap = buildSnapshot({
  writtenAt: "2026-10-11T13:00:00.000Z",
  originMain: "a".repeat(40),
  handoffText: "CURRENT_STAGE=LOOP_DOCTOR_RUNNING\nROADMAP_ITEM=income-money-ledger\nPR=498\nGATE_STATUS=CONSUMED\n",
  controller: { phase: "SELECT_NEXT" },
  jobs: [],
  tasks: [],
  agents: [],
  doctorLogTail: "token=nope",
});
assert.equal(snap.includes("LOOP_DOCTOR_RUNNING"), true);
assert.equal(snap.includes("nope"), false);

const blocked = explainBlockedTasks([
  { task_id: "rt_health", roadmap_item: "cc-health-fix-button", state: "DONE", depends_on: [], priority: 2 },
  { task_id: "rt_road", roadmap_item: "cc-roadmap-view", state: "BLOCKED_DEPENDENCY", depends_on: ["rt_health"], priority: 3 },
  { task_id: "rt_bak", roadmap_item: "cc-bak-cleanup", state: "BLOCKED_DEPENDENCY", depends_on: ["rt_road"], priority: 4 },
]);
assert.equal(blocked[0], "cc-roadmap-view is blocked even though its dependencies are done.");
assert.equal(blocked[1], "cc-bak-cleanup is blocked by cc-roadmap-view.");

assert.equal(invariantHolds({ workerRunning: false, gateWaiting: true, queueEmpty: false }), true);
assert.equal(invariantHolds({ workerRunning: false, gateWaiting: false, queueEmpty: false }), false);
assert.equal(loopEditAllowed("cc-roadmap-view", ["control-center/lib/roadmap.js"], { branch: "cursor/a", manual: false, level: 1 }), true);
assert.equal(loopEditAllowed("cc-roadmap-view", ["scripts/rick-loop-doctor.mts"], { branch: "claude/a", manual: true, level: 1 }), false);
assert.equal(loopEditAllowed("loop-v2", ["scripts/rick-loop-doctor.mts"], { branch: "claude/a", manual: true, level: 1 }), true);
assert.equal(loopEditAllowed("loop-v2", ["scripts/rick-loop-doctor.mts"], { branch: "cursor/a", manual: false, level: 1 }), false, "a worker renamed to loop-* is still a worker at Level 1");
assert.equal(loopEditAllowed("loop-v2", ["scripts/rick-loop-doctor.mts"], { branch: "cursor/a", manual: false, level: 2 }), true);

const dupRows = [{ gate_id: "g1", status: "PENDING", pr_number: 764, bound_head: "aaa", bound_base_sha: "bbb" }];
assert.equal(findDuplicateOpenGate(dupRows, 764, "aaa", "bbb")?.gate_id, "g1", "ALREADY_GATED: an open gate for the same PR, head and main is a duplicate");
assert.equal(findDuplicateOpenGate(dupRows, 764, "aaa", "moved"), undefined, "a moved main may be gated again");

// Michael's Inspector-override key, the committed one (not a stand-in). The file in this checkout must be one real
// Ed25519 public key, and when origin/main carries it, the doctor's own reader must return a real key from there.
// A damaged or swapped file fails the smoke instead of quietly turning the override off or on.
const repoRoot = path.resolve(import.meta.dirname, "..");
const keyFilePath = path.join(repoRoot, OVERRIDE_PUBLIC_KEY_REL);
const isEd25519Public = (pem: string) => {
  const k = createPublicKey(pem);
  return k.type === "public" && k.asymmetricKeyType === "ed25519";
};
let overrideKeyLine = "OVERRIDE_KEY_FILE=ABSENT";
if (existsSync(keyFilePath)) {
  const raw = readFileSync(keyFilePath, "utf8");
  assert.equal(/PRIVATE/i.test(raw), false, "the override key file must never hold a private key");
  const committed = JSON.parse(raw) as Record<string, unknown>;
  assert.deepEqual(Object.keys(committed), ["publicKeyPem"], "the override key file holds exactly one key");
  assert.equal(isEd25519Public(String(committed.publicKeyPem)), true, "the committed override key is a real Ed25519 public key");
  const onMain = pinnedOverridePublicKey(repoRoot);
  if (onMain !== null) assert.equal(isEd25519Public(onMain), true, "the override key the doctor reads from origin/main is a real Ed25519 public key");
  overrideKeyLine = `OVERRIDE_KEY_FILE=VALID OVERRIDE_KEY_ON_ORIGIN_MAIN=${onMain === null ? "NO" : onMain === committed.publicKeyPem ? "SAME_AS_THIS_CHECKOUT" : "DIFFERENT_FROM_THIS_CHECKOUT"}`;
}
console.log(overrideKeyLine);
console.log("LOOP_DOCTOR_SMOKE=PASS");
