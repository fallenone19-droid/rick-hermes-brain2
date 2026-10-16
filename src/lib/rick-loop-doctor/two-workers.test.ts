import assert from "node:assert/strict";
import { test } from "node:test";
import { planDoctorPass, runDisposition, type DoctorJob } from "./decide";

const now = new Date("2026-10-16T17:00:00.000Z");
const running = (id: string): DoctorJob => ({ id, taskId: `rt_${id}`, roadmapItem: id, startedAt: "2026-10-16T16:50:00.000Z", doctorRetries: 0, runStatus: "RUNNING", prNumber: null, prAlreadyGated: false });
const base = { now, runnableTaskCount: 3, waitingGateCount: 0, launchesToday: 0, lastProgressAt: null, idleAlertOpen: false, heals: [] };
const launches = (a: ReturnType<typeof planDoctorPass>) => a.some((x) => x.kind === "launch_next");

test("one worker running: a second starts only when two are allowed", () => {
  assert.equal(launches(planDoctorPass({ ...base, jobs: [running("a")] })), false);
  assert.equal(launches(planDoctorPass({ ...base, jobs: [running("a")], maxWorkers: 2 })), true);
  assert.equal(launches(planDoctorPass({ ...base, jobs: [running("a"), running("b")], maxWorkers: 2 })), false);
});

test("a launch that never got a worker fails after 15 minutes instead of holding the slot for two hours", () => {
  const stuck: DoctorJob = { ...running("u"), startedAt: null, createdAt: "2026-10-16T16:30:00.000Z", runStatus: "UNKNOWN", neverBound: true };
  assert.deepEqual(runDisposition(stuck, now), { fail: true, reason: "LAUNCH_NEVER_BOUND" });
  assert.deepEqual(runDisposition({ ...stuck, createdAt: "2026-10-16T16:50:00.000Z" }, now), { wait: true });
  // First time: the job is failed with the exact reason and retried. Second time: failed, not retried, and Michael is told.
  const first = planDoctorPass({ ...base, jobs: [stuck] });
  assert.deepEqual(first.find((a) => a.kind === "fail_job"), { kind: "fail_job", jobId: "u", taskId: "rt_u", roadmapItem: "u", reason: "LAUNCH_NEVER_BOUND", retry: true, runEnded: false });
  const second = planDoctorPass({ ...base, jobs: [{ ...stuck, doctorRetries: 1 }] });
  assert.deepEqual(second.find((a) => a.kind === "fail_job"), { kind: "fail_job", jobId: "u", taskId: "rt_u", roadmapItem: "u", reason: "LAUNCH_NEVER_BOUND", retry: false, runEnded: false });
  assert.deepEqual(second.find((a) => a.kind === "alert_skipped"), { kind: "alert_skipped", taskId: "rt_u", roadmapItem: "u", reason: "LAUNCH_NEVER_BOUND" });
  // and a launch that is only 10 minutes old is still given time: nothing is failed
  const young = planDoctorPass({ ...base, jobs: [{ ...stuck, createdAt: "2026-10-16T16:50:00.000Z" }] });
  assert.equal(young.some((a) => a.kind === "fail_job"), false);
});
