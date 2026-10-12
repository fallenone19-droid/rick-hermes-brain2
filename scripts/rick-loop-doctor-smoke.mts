import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DOCTOR_IDLE_MS,
  DOCTOR_STALL_MS,
  gatesNeedingRefresh,
  launchBlockedByArea,
  missingHeartbeatIsStale,
  planDoctorPass,
  prNumberFromUrl,
  publishGiveUp,
  roadmapItemAlreadyLanded,
  workerProtectedPrompt,
  type DoctorJob,
} from "../src/lib/rick-loop-doctor/decide";

const now = new Date("2026-10-11T12:00:00.000Z");
assert.equal(prNumberFromUrl("https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/497"), 497);
assert.equal(prNumberFromUrl(""), null);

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
assert.equal(stalled[0]?.kind, "heal");
assert.ok(stalled.some((a) => a.kind === "fail_job" && a.reason === "JOB_OVER_120_MIN"));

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

const capped = planDoctorPass({
  now,
  jobs: [],
  runnableTaskCount: 1,
  waitingGateCount: 3,
  launchesToday: 1,
  lastProgressAt: now.toISOString(),
  idleAlertOpen: false,
  heals: [],
});
assert.equal(capped.some((a) => a.kind === "launch_next"), false);

const main = "b".repeat(40);
const old = "a".repeat(40);
const refresh = gatesNeedingRefresh([
  { gate_id: "dhg_old", status: "STALE", stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN", pr_number: 498, branch: "cursor/overnight-keeps-working", roadmap_item: "income-money-ledger", bound_base_sha: old, stale_at: "2026-10-11T11:28:00.000Z" },
  { gate_id: "dhg_new", status: "PENDING", pr_number: 498, branch: "cursor/overnight-keeps-working", bound_base_sha: main },
  { gate_id: "dhg_landed", status: "CONSUMED", pr_number: 497, branch: "cursor/other", bound_base_sha: old },
], main);
assert.equal(refresh.length, 0);
const onlyStale = gatesNeedingRefresh([
  { gate_id: "dhg_old", status: "STALE", stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN", pr_number: 498, branch: "cursor/overnight-keeps-working", roadmap_item: "income-money-ledger", bound_base_sha: old, created_at: "2026-10-11T11:24:07.304Z", stale_at: "2026-10-11T11:28:27.824Z" },
  { gate_id: "dhg_ancient", status: "STALE", stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN", pr_number: 455, branch: "cursor/old", roadmap_item: "old", bound_base_sha: old, created_at: "2026-10-09T17:30:42.285Z" },
], main, now);
assert.equal(onlyStale.length, 1);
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
assert.ok(tooOld.some((a) => a.kind === "fail_job" && a.reason === "JOB_OVER_120_MIN"));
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
assert.match(watchdog, /WaitForExit\(180000\)/);
assert.match(watchdog, /RickLoopDoctor/);
const sentinel = readFileSync(new URL("./rick-sentinel.ps1", import.meta.url), "utf8");
assert.match(sentinel, /sentinel\.log/);
assert.match(sentinel, /since -lt 15/);

console.log("LOOP_DOCTOR_SMOKE=PASS");
