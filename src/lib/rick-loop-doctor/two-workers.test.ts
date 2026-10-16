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
  const actions = planDoctorPass({ ...base, jobs: [stuck] });
  assert.ok(actions.some((a) => a.kind === "fail_job" || a.kind === "skip_and_alert" || JSON.stringify(a).includes("LAUNCH_NEVER_BOUND")));
});
