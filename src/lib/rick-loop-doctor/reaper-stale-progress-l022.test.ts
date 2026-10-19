/**
 * L-022: the no-progress timer counted a stuck job as progress. A branch seen once used to switch the 60-minute rule off for ever (the old check was "has it ever progressed",
 * not "how long since"). The rule: no pull request 60 minutes after the last REAL progress event (or the start) is refused as JOB_NO_PROGRESS; a malformed or future event grants no time.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadLessons, scanLogLines } from "../rick-lessons/lessons";
import { firstProgressPatch, idleSince, planDoctorPass, runDisposition, type DoctorJob } from "./decide";
import { createRoadmapTask, getTask, transitionTask } from "../rick-worker-orchestrator/task-state";
import { createWorkerJob, loadWorkerJob, updateWorkerJob } from "../rick-worker-orchestrator/worker-job-store";
import { ingestWorkerObservation } from "../rick-worker-orchestrator/result-ingest";

const MIN = 60_000;
const now = new Date("2026-10-19T12:00:00.000Z");
const ago = (m: number) => new Date(now.getTime() - m * MIN).toISOString();
const job = (o: Partial<DoctorJob> = {}): DoctorJob => ({ id: "j", taskId: "t", roadmapItem: "r", startedAt: ago(90), createdAt: ago(90), doctorRetries: 0, runStatus: "RUNNING", prNumber: null, prAlreadyGated: false, deadlineAt: new Date(now.getTime() + 60 * MIN).toISOString(), lastProgressAt: null, ...o });
const base = { now, runnableTaskCount: 3, waitingGateCount: 0, launchesToday: 0, lastProgressAt: null, idleAlertOpen: false, heals: [] as Array<{ key: string; line: string }> };
const reason = (j: DoctorJob) => { const d = runDisposition(j, now); return "fail" in d && d.fail ? d.reason : "wait" in d ? "wait" : Object.keys(d)[0]; };

test("stale progress: a job whose only branch event was 61 minutes ago (started 90 ago, under every other limit) is refused as JOB_NO_PROGRESS", () => {
  assert.equal(reason(job({ lastProgressAt: ago(61) })), "JOB_NO_PROGRESS");
});

test("recent progress buys the full window: 59 minutes since the event waits", () => {
  assert.equal(reason(job({ lastProgressAt: ago(59) })), "wait");
});

test("no progress event and a start 61 minutes ago is refused (the old behaviour is kept); 59 waits", () => {
  assert.equal(reason(job({ startedAt: ago(61), createdAt: ago(61) })), "JOB_NO_PROGRESS");
  assert.equal(reason(job({ startedAt: ago(59), createdAt: ago(59) })), "wait");
});

test("a malformed or future progress event grants no time: the clock falls back to the start", () => {
  assert.equal(reason(job({ lastProgressAt: "not a time" })), "JOB_NO_PROGRESS");
  assert.equal(reason(job({ lastProgressAt: new Date(now.getTime() + 30 * MIN).toISOString() })), "JOB_NO_PROGRESS");
  assert.equal(idleSince(job({ lastProgressAt: "not a time" }), now), ago(90));
  assert.equal(idleSince(job({ lastProgressAt: ago(10) }), now), ago(10));
  assert.equal(idleSince(job({ startedAt: null, createdAt: null, lastProgressAt: null }), now), null, "nothing valid: no clock (never a refusal on missing data)");
});

test("the other limits keep their order: an expired deadline is refused first even with recent progress; a job with a pull request is never refused as idle", () => {
  assert.equal(reason(job({ lastProgressAt: ago(5), deadlineAt: ago(1) })), "JOB_OVER_DEADLINE");
  assert.equal(reason(job({ prNumber: 12, lastProgressAt: ago(100), startedAt: ago(100), createdAt: ago(100) })), "wait");
  assert.equal(reason(job({ lastProgressAt: ago(70), startedAt: ago(130), createdAt: ago(130) })), "JOB_OVER_120_MIN");
});

test("the planner, run for the stale-progress job, plans fail_job first (the slot is freed before any launch) and retries once", () => {
  const plan = planDoctorPass({ ...base, jobs: [job({ lastProgressAt: ago(61) })] });
  assert.equal(plan[0]?.kind, "fail_job");
  assert.equal((plan[0] as { reason: string }).reason, "JOB_NO_PROGRESS");
  assert.equal((plan[0] as { retry: boolean }).retry, true);
  const second = planDoctorPass({ ...base, jobs: [job({ lastProgressAt: ago(61), doctorRetries: 1 })] });
  assert.equal((second[0] as { retry: boolean }).retry, false, "the second failure is not retried");
});

test("on disk: the reaper's observation closes the stale job and its task becomes retryable, and the progress time is not touched by the closing", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "l022-"));
  const keys = ["RICK_ROADMAP_TASKS_PATH", "RICK_WORKER_JOBS_DIR", "RICK_SCHEDULER_EVENTS_DIR", "HERMES_HOME"];
  const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { RICK_ROADMAP_TASKS_PATH: path.join(root, "ROADMAP_TASKS.json"), RICK_WORKER_JOBS_DIR: path.join(root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(root, "events"), HERMES_HOME: path.join(root, "hermes") });
  try {
    const task = await createRoadmapTask({ roadmap_item: "l022-item", title: "stale progress", priority: 5, state: "READY" });
    await transitionTask(task.task_id, "RUNNING", {});
    const rec = await createWorkerJob({ task_id: task.task_id, roadmap_item: "l022-item", worker_adapter: "a", worker_provider: "p", idempotency_key: "l022" });
    const seeded = ago(61);
    await updateWorkerJob(rec.worker_job_id, { state: "RUNNING", started_at: ago(90), worker_agent_id: "bc-l022", provider_run_id: "run-l022", deadline_at: new Date(now.getTime() + 60 * MIN).toISOString(), last_progress_at: seeded });
    const live = await loadWorkerJob(rec.worker_job_id);
    const plan = planDoctorPass({ ...base, jobs: [job({ id: rec.worker_job_id, taskId: task.task_id, roadmapItem: "l022-item", lastProgressAt: live!.last_progress_at ?? null })] });
    const fail = plan[0] as { kind: string; reason: string };
    assert.equal(fail.reason, "JOB_NO_PROGRESS");
    await ingestWorkerObservation({ worker_job_id: rec.worker_job_id, observe: { ok: true, worker_agent_id: "bc-l022", provider_run_id: "run-l022", provider_status: fail.reason, terminal: true, succeeded: false, error_type: fail.reason, error_message: fail.reason, metadata: { source: "loop_doctor" } } });
    const after = await loadWorkerJob(rec.worker_job_id);
    assert.equal(after?.state, "FAILED_RETRYABLE");
    assert.equal(after?.last_progress_at, seeded, "closing the job never refreshes the progress time");
    const t = await getTask(task.task_id);
    assert.ok(t?.state === "FAILED_RETRYABLE" || t?.state === "READY");
  } finally {
    for (const k of keys) before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]);
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the producer writes the progress time once: a branch seen again never moves it", () => {
  assert.deepEqual(firstProgressPatch(null, "2026-10-19T12:00:00.000Z"), { last_progress_at: "2026-10-19T12:00:00.000Z" });
  assert.deepEqual(firstProgressPatch(undefined, "2026-10-19T12:00:00.000Z"), { last_progress_at: "2026-10-19T12:00:00.000Z" });
  assert.deepEqual(firstProgressPatch("2026-10-19T11:00:00.000Z", "2026-10-19T12:00:00.000Z"), {}, "an existing event is kept");
});

test("the lesson counts the urgent idle alert but not the calm, expected line the doctor logs when the cause is known", () => {
  const at = "2026-12-01T00:00:00.000Z";
  const repeats = (line: string) => scanLogLines([`${at} ${line}`], loadLessons(), {}).hits["L-022"]?.repeats ?? 0;
  assert.equal(repeats("No progress for 60 minutes, and that is expected: Cursor is out of credits."), 0);
  assert.equal(repeats("Rick alert: no worker is running and no approval is waiting. The loop has made no progress for 60 minutes."), 1);
});
