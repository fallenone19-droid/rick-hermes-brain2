import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { clearWorkerAdaptersForTests, registerWorkerAdapter, type WorkerAdapter } from "./worker-adapter";
import { tickWorkerOrchestratorScheduler } from "./scheduler";
import { createRoadmapTask, loadTaskLedger } from "./task-state";
import { listWorkerJobs, updateWorkerJob } from "./worker-job-store";
import { CURSOR_PREMIUM_MODEL_ID, chooseCursorWorkerModel, jobShowsPremiumRefused } from "./cursor-model";
import { launchOutcomeStep } from "../rick-loop-doctor/launch-outcome";

function tempEnv() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "launch-fb-"));
  Object.assign(process.env, {
    RICK_ROADMAP_TASKS_PATH: path.join(root, "ROADMAP_TASKS.json"),
    RICK_WORKER_JOBS_DIR: path.join(root, "jobs"),
    RICK_SCHEDULER_EVENTS_DIR: path.join(root, "events"),
    RICK_WORKER_LAUNCH_RECORDS_DIR: path.join(root, "launches"),
    RICK_WORKER_RESULTS_DIR: path.join(root, "results"),
    RICK_WORKER_RUN_LOG_DIR: path.join(root, "run-log"),
    RICK_CODING_WORKER_PROVIDER_ORDER: "cursor-cloud,claude-code,ollama-cloud",
    RICK_WORKER_WAKE_TRIGGER: "0",
  });
  clearWorkerAdaptersForTests();
}

function fake(id: string, opts: { can: boolean; fail?: { type: string; message: string } }): WorkerAdapter & { launches: number } {
  const a = {
    id,
    provider: id,
    launches: 0,
    canHandle: () => opts.can,
    async launch() {
      a.launches++;
      if (opts.fail) {
        return { ok: false, worker_agent_id: null, provider_run_id: null, state: "FAILED_RETRYABLE", error_type: opts.fail.type, error_message: opts.fail.message, raw_status: null };
      }
      return { ok: true, worker_agent_id: `agent_${id}`, provider_run_id: `run_${id}`, state: "RUNNING", error_type: null, error_message: null, raw_status: "RUNNING" };
    },
    async observe() {
      return { ok: true, terminal: false, succeeded: false, provider_status: "RUNNING", worker_agent_id: null, provider_run_id: null, error_type: null, error_message: null, metadata: {} };
    },
    async reconcile() {
      return { ok: true, terminal: false, succeeded: false, provider_status: "RUNNING", worker_agent_id: null, provider_run_id: null, error_type: null, error_message: null, metadata: {} };
    },
    normalizeResult: () => ({}) as never,
  };
  return a as never;
}

const CREDITS = { type: "HTTP_400", message: "You need to increase your hard limit. Background Agent requires at least $2 remaining until your hard limit." };

async function oneTask() {
  await createRoadmapTask({ roadmap_item: "demo-item", title: "Demo", priority: 10, state: "READY", idempotency_key: "demo" });
}

test("Cursor out of credits: the failed launch is recorded and the same tick says nothing is running", async () => {
  tempEnv();
  const cursor = fake("cursor-cloud", { can: true, fail: CREDITS });
  registerWorkerAdapter(cursor);
  await oneTask();
  const tick = await tickWorkerOrchestratorScheduler({ allowMockFallback: false, allowLocalProcess: false });
  assert.equal(tick.launched_job_id, null);
  assert.equal(tick.next_action, "LAUNCH_FAILED");
  assert.equal(tick.launch_error?.provider, "cursor-cloud");
  assert.match(tick.launch_error?.reason || "", /out of credits/);
  const jobs = await listWorkerJobs();
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0]!.state, "FAILED_RETRYABLE");
});

test("falls back Cursor -> Claude when Claude can run", async () => {
  tempEnv();
  const cursor = fake("cursor-cloud", { can: true, fail: CREDITS });
  const claude = fake("claude-code", { can: true });
  registerWorkerAdapter(cursor);
  registerWorkerAdapter(claude);
  await oneTask();
  await tickWorkerOrchestratorScheduler({ allowMockFallback: false, allowLocalProcess: false });
  const second = await tickWorkerOrchestratorScheduler({ allowMockFallback: false, allowLocalProcess: false });
  assert.equal(second.next_action, "LAUNCHED");
  assert.equal(claude.launches, 1);
  assert.equal(cursor.launches, 1);
});

test("Claude and Ollama not available: Cursor is NOT relaunched, the reason names every provider, 10 ticks", async () => {
  tempEnv();
  const cursor = fake("cursor-cloud", { can: true, fail: CREDITS });
  registerWorkerAdapter(cursor);
  registerWorkerAdapter(fake("claude-code", { can: false }));
  registerWorkerAdapter(fake("ollama-cloud", { can: false }));
  await oneTask();
  await tickWorkerOrchestratorScheduler({ allowMockFallback: false, allowLocalProcess: false });
  for (let i = 0; i < 10; i++) {
    const tick = await tickWorkerOrchestratorScheduler({ allowMockFallback: false, allowLocalProcess: false });
    assert.equal(tick.launched_job_id, null);
    assert.equal(tick.detail, "ALL_PROVIDERS_EXHAUSTED");
    assert.deepEqual(tick.exhausted?.map((p) => p.provider), ["cursor-cloud", "claude-code", "ollama-cloud"]);
    assert.match(tick.exhausted![0]!.reason, /out of credits/);
    assert.equal(tick.exhausted![1]!.reason, "not switched on");
  }
  assert.equal(cursor.launches, 1, "Cursor must not be relaunched while exhausted");
  assert.equal((await listWorkerJobs()).length, 1);
});

test("after the cooldown the failed provider gets one more try", async () => {
  tempEnv();
  const cursor = fake("cursor-cloud", { can: true, fail: CREDITS });
  registerWorkerAdapter(cursor);
  await oneTask();
  await tickWorkerOrchestratorScheduler({ allowMockFallback: false, allowLocalProcess: false });
  const [job] = await listWorkerJobs();
  const old = new Date(Date.now() - 61 * 60 * 1000).toISOString();
  const file = path.join(process.env.RICK_WORKER_JOBS_DIR!, `${job!.worker_job_id}.json`);
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), updated_at: old }));
  const tick = await tickWorkerOrchestratorScheduler({ allowMockFallback: false, allowLocalProcess: false });
  assert.equal(tick.next_action, "LAUNCH_FAILED");
  assert.equal(cursor.launches, 2);
});

test("a launch that never produces a running worker is failed after 5 minutes", async () => {
  tempEnv();
  registerWorkerAdapter(fake("cursor-cloud", { can: true }));
  await oneTask();
  await tickWorkerOrchestratorScheduler({ allowMockFallback: false, allowLocalProcess: false });
  const [job] = await listWorkerJobs();
  await updateWorkerJob(job!.worker_job_id, { state: "LAUNCHING", started_at: null, created_at: new Date(Date.now() - 6 * 60 * 1000).toISOString() } as never);
  await tickWorkerOrchestratorScheduler({ allowMockFallback: false, allowLocalProcess: false });
  const jobs = await listWorkerJobs();
  const stuck = jobs.find((j) => j.worker_job_id === job!.worker_job_id)!;
  assert.equal(stuck.state, "FAILED_RETRYABLE");
  assert.equal((stuck.failure_metadata as { error_type?: string }).error_type, "LAUNCH_TIMEOUT");
  const task = (await loadTaskLedger()).tasks[0]!;
  assert.equal(task.state, "READY");
});

test("once Cursor refuses the premium model it is not asked for again", () => {
  const refused = {
    failure_metadata: { error_message: `Model '${CURSOR_PREMIUM_MODEL_ID}' is not available or invalid.` },
    result_metadata: { cursor_model: CURSOR_PREMIUM_MODEL_ID },
  };
  assert.equal(jobShowsPremiumRefused(refused), true);
  assert.equal(jobShowsPremiumRefused({ failure_metadata: { error_message: "hard limit" }, result_metadata: { cursor_model: "composer-2.5" } }), false);
  const choice = chooseCursorWorkerModel({ roadmapItem: "michael-income-activity-book-pipeline", title: "pipeline", priorFailures: 2, qualityRedos: 1, routing: { enabled: true, refused: new Set([CURSOR_PREMIUM_MODEL_ID]) } });
  assert.notEqual(choice.id, CURSOR_PREMIUM_MODEL_ID, "the refused model is not asked for again; the next valid one in its ladder runs");
});

test("doctor says: failed launch is logged with the reason, exhausted alerts once, launched is progress", () => {
  const failed = launchOutcomeStep(
    { selected_task_id: "rt_1", launched_job_id: null, next_action: "LAUNCH_FAILED", launch_error: { job_id: "wj_1", provider: "cursor-cloud", error_type: "HTTP_400", reason: "out of credits (raise the spend limit)" } },
    "demo-item",
    {},
  );
  assert.equal(failed.kind, "failed");
  assert.match((failed as { message: string }).message, /Launch failed for demo-item \(Cursor: out of credits/);
  const exhaustedOutcome = {
    selected_task_id: "rt_1",
    launched_job_id: null,
    next_action: "NO_COMPATIBLE_WORKER",
    exhausted: [
      { provider: "cursor-cloud", reason: "out of credits (raise the spend limit)" },
      { provider: "claude-code", reason: "not switched on" },
      { provider: "ollama-cloud", reason: "not set up" },
    ],
  };
  const first = launchOutcomeStep(exhaustedOutcome, "demo-item", {});
  assert.equal(first.kind, "alert");
  if (first.kind !== "alert") return;
  assert.match(first.message, /Cursor: out of credits.*Claude: not switched on.*Ollama: not set up/);
  assert.equal(launchOutcomeStep(exhaustedOutcome, "demo-item", { [first.alertKey]: true }).kind, "quiet");
  assert.equal(launchOutcomeStep({ selected_task_id: "rt_1", launched_job_id: "wj_9", next_action: "LAUNCHED" }, null, {}).kind, "launched");
});
