import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { appendEscalation } from "@/lib/rick-local-worker/joblog";
import { clearWorkerAdaptersForTests, registerWorkerAdapter, type WorkerAdapter } from "./worker-adapter";
import { tickWorkerOrchestratorScheduler } from "./scheduler";
import { createRoadmapTask, getTask, transitionTask } from "./task-state";
import { createWorkerJob, loadWorkerJob } from "./worker-job-store";
import { ingestWorkerObservation } from "./result-ingest";

function tempEnv(localCfg: Record<string, unknown> | null) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "local-lane-"));
  const home = path.join(root, "hermes");
  fs.mkdirSync(home);
  if (localCfg) fs.writeFileSync(path.join(home, "RICK_LOCAL_WORKERS.json"), JSON.stringify(localCfg));
  Object.assign(process.env, {
    HERMES_HOME: home,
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
  return home;
}

function fake(id: string, can = true): WorkerAdapter & { launches: number } {
  const idle = { ok: true, terminal: false, succeeded: false, provider_status: "RUNNING", worker_agent_id: null, provider_run_id: null, error_type: null, error_message: null, metadata: {} };
  const a = {
    id, provider: id, launches: 0,
    canHandle: () => can,
    async launch() { a.launches++; return { ok: true, worker_agent_id: `agent_${id}`, provider_run_id: `run_${id}`, state: "RUNNING", error_type: null, error_message: null, raw_status: "RUNNING" }; },
    async observe() { return idle; },
    async reconcile() { return idle; },
    normalizeResult: () => ({}) as never,
  };
  return a as never;
}

async function setup(cfg: Record<string, unknown> | null, task: { item: string; title: string }, opts: { localCan?: boolean } = {}) {
  const home = tempEnv(cfg);
  const lanes = { local: fake("local-agent", opts.localCan ?? true), cursor: fake("cursor-cloud"), claude: fake("claude-code") };
  for (const a of Object.values(lanes)) registerWorkerAdapter(a);
  await createRoadmapTask({ roadmap_item: task.item, title: task.title, priority: 10, state: "READY", idempotency_key: task.item });
  return { home, ...lanes };
}
const tick = (only?: string[]) => tickWorkerOrchestratorScheduler({ allowMockFallback: false, allowLocalProcess: false, ...(only ? { onlyAdapters: only } : {}) });

test("a tagged task goes to the local lane first, even when Cursor could take it", async () => {
  const s = await setup({ enabled: true }, { item: "demo-site-bakery", title: "demo-site: one page bakery" });
  await tick();
  assert.deepEqual([s.local.launches, s.cursor.launches, s.claude.launches], [1, 0, 0]);
});

test("an untagged task never goes local, even when the lane is on and ready", async () => {
  const s = await setup({ enabled: true }, { item: "income-websites", title: "Build the shop page" });
  await tick();
  assert.deepEqual([s.local.launches, s.cursor.launches], [0, 1]);
});

test("with the lane off (no settings file) a tagged task takes the old route", async () => {
  const s = await setup(null, { item: "demo-site-bakery", title: "demo-site: one page bakery" });
  await tick();
  assert.deepEqual([s.local.launches, s.cursor.launches], [0, 1]);
});

test("a loop task that mentions a tag still never goes local", async () => {
  const s = await setup({ enabled: true }, { item: "loop-demo-site-fix", title: "demo-site fix in the loop" });
  await tick();
  assert.equal(s.local.launches, 0);
});

test("once the lane handed a task to Claude Code, Claude Code is tried before Cursor", async () => {
  const home = tempEnv({ enabled: true });
  const local = fake("local-agent", false), cursor = fake("cursor-cloud"), claude = fake("claude-code");
  for (const a of [local, cursor, claude]) registerWorkerAdapter(a);
  const t = await createRoadmapTask({ roadmap_item: "demo-site-bakery", title: "demo-site: one page bakery", priority: 10, state: "READY", idempotency_key: "x" });
  appendEscalation(home, { taskId: t.task_id, roadmapItem: "demo-site-bakery", title: "t", at: new Date().toISOString(), failures: 2, reason: "x" } as never);
  await tick();
  assert.deepEqual([local.launches, claude.launches, cursor.launches], [0, 1, 0]);
});

test("the local lane is not a fallback: when Cursor and Claude cannot run an untagged task, it does not start", async () => {
  const home = tempEnv({ enabled: true });
  const local = fake("local-agent", true);
  for (const a of [local, fake("cursor-cloud", false), fake("claude-code", false)]) registerWorkerAdapter(a);
  await createRoadmapTask({ roadmap_item: "income-websites", title: "Build the shop page", priority: 10, state: "READY", idempotency_key: "y" });
  const r = await tick();
  assert.equal(local.launches, 0);
  assert.match(String(r.next_action), /NO_COMPATIBLE_WORKER/);
  assert.ok(home);
});

// The doctor script only calls the helpers in src/lib/rick-loop-doctor/local-jobs.ts (tested there); this pins that it still does.
test("the doctor calls the local-job helpers for reading, stopping and re-reading a run", () => {
  const src = fs.readFileSync(path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../../scripts/rick-loop-doctor.mts"), "utf8");
  assert.match(src, /return stopRun\(agentId, runId,/);
  assert.match(src, /return runStatusAfterStop\(agentId, runId,/);
  assert.match(src, /await jobRunView\(job, getWorkerAdapter\("local-agent"\)/);
});

test("paused with the local lane allowed: a tagged task launches locally, an untagged one launches nothing (Cursor and Claude Code never start)", async () => {
  const s = await setup({ enabled: true }, { item: "pilot-demo-site-bakery", title: "pilot-demo-site: one page bakery" });
  await tick(["local-agent"]);
  assert.deepEqual([s.local.launches, s.cursor.launches, s.claude.launches], [1, 0, 0]);
  const u = await setup({ enabled: true }, { item: "income-websites", title: "Build the shop page" });
  const r = await tick(["local-agent"]);
  assert.deepEqual([u.local.launches, u.cursor.launches, u.claude.launches], [0, 0, 0]);
  assert.match(String(r.next_action), /NO_COMPATIBLE_WORKER/);
});

// The doctor script is not a module, so its three allow-list hooks are pinned by reading it. The logic they call is tested above and in pause-switch.test.ts.
test("the doctor lets only the local lane through a Pause, never the Stop button, and limits the launch to local-routed tasks", () => {
  const src = fs.readFileSync(path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../../scripts/rick-loop-doctor.mts"), "utf8");
  assert.match(src, /pauseAllows: stopped \? \[\] : \(readPause\(process\.env\)\.allow as string\[\]\)\.filter\(\(id\) => id === "local-agent"\)/);
  assert.match(src, /\.\.\.\(only \? \{ onlyAdapters: only \} : \{\}\)/);
  assert.match(src, /localRouting\(task, hermes\) === "local" && base\(task\)/);
  assert.match(src, /if \(!only\) process\.env\.RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED = "1"/);
});

test("a local launch records the local model and no Cursor model on the job", async () => {
  const s = await setup({ enabled: true }, { item: "demo-site-bakery", title: "demo-site: one page bakery" });
  await tick();
  assert.equal(s.local.launches, 1);
  const { listWorkerJobs } = await import("./worker-job-store");
  const jobs = await listWorkerJobs();
  const m = (jobs.find((j) => j.worker_adapter === "local-agent")?.result_metadata ?? {}) as Record<string, unknown>;
  assert.equal(m.local_model, "gpt-oss-20b-q via Ollama on rick-3090");
  assert.equal(m.cursor_model, undefined);
});

test("a local lane whose model server is not ready makes no job, no failure and no fallback; when it is ready again the job starts", async () => {
  const s = await setup({ enabled: true }, { item: "demo-site-bakery", title: "demo-site: one page bakery" });
  let ready = false;
  (s.local as WorkerAdapter).readiness = async () => (ready ? { ok: true } : { ok: false, reason: "the model server on rick-3090 does not answer" });
  const o = await tick();
  assert.equal(o.next_action, "WAITING_MODEL_SERVER");
  assert.match(o.detail, /does not answer/);
  assert.equal(o.launched_job_id, null);
  assert.deepEqual([s.local.launches, s.cursor.launches, s.claude.launches], [0, 0, 0], "Cursor and Claude Code are not tried instead");
  const { listWorkerJobs } = await import("./worker-job-store");
  assert.equal((await listWorkerJobs()).length, 0, "no job record, so nothing counts as a failed try");
  ready = true;
  await tick();
  assert.equal(s.local.launches, 1);
});

test("a local job that only waited for the model server is cancelled and its task goes back to READY, with no repair cycle", async () => {
  tempEnv({ enabled: true });
  const t = await createRoadmapTask({ roadmap_item: "demo-site-bakery", title: "demo-site: one page bakery", priority: 10, state: "READY", idempotency_key: "w1" });
  await transitionTask(t.task_id, "RUNNING", { active_worker_job_id: null });
  const j = await createWorkerJob({ task_id: t.task_id, roadmap_item: t.roadmap_item, worker_adapter: "local-agent", worker_provider: "local-agent", idempotency_key: "k1", input_hash: t.input_hash, task_bind: t.task_id, attempt: 1 });
  await ingestWorkerObservation({ worker_job_id: j.worker_job_id, observe: { ok: true, worker_agent_id: null, provider_run_id: null, provider_status: "ERROR", terminal: true, succeeded: false, error_type: "LOCAL_AGENT_WAITING", error_message: "WAITING: the model server does not answer", metadata: { local_waiting: true } } });
  const after = await getTask(t.task_id);
  assert.equal(after?.state, "READY");
  assert.equal(after?.repair_cycles, 0);
  assert.equal((await loadWorkerJob(j.worker_job_id))?.state, "CANCELLED");
});

test("an ordinary failed local job still counts a repair cycle", async () => {
  tempEnv({ enabled: true });
  const t = await createRoadmapTask({ roadmap_item: "demo-site-bakery", title: "demo-site: one page bakery", priority: 10, state: "READY", idempotency_key: "w2" });
  await transitionTask(t.task_id, "RUNNING", { active_worker_job_id: null });
  const j = await createWorkerJob({ task_id: t.task_id, roadmap_item: t.roadmap_item, worker_adapter: "local-agent", worker_provider: "local-agent", idempotency_key: "k2", input_hash: t.input_hash, task_bind: t.task_id, attempt: 1 });
  await ingestWorkerObservation({ worker_job_id: j.worker_job_id, observe: { ok: true, worker_agent_id: null, provider_run_id: null, provider_status: "ERROR", terminal: true, succeeded: false, error_type: "LOCAL_AGENT_FAILED", error_message: "FAILED: pre-check", metadata: {} } });
  assert.equal((await getTask(t.task_id))?.repair_cycles, 1);
});

test("a local task that has to wait does not hold up the tasks behind it", async () => {
  const s = await setup({ enabled: true }, { item: "demo-site-bakery", title: "demo-site: one page bakery" });
  await createRoadmapTask({ roadmap_item: "income-websites", title: "Build the shop page", priority: 20, state: "READY", idempotency_key: "behind" });
  (s.local as WorkerAdapter).readiness = async () => ({ ok: false, reason: "the model server on rick-3090 does not answer" });
  await tick();
  assert.deepEqual([s.local.launches, s.cursor.launches], [0, 1], "the task behind it went to its own lane");
});

test("the auto chain ends its pass at once when the model server is not ready", async () => {
  const s = await setup({ enabled: true }, { item: "demo-site-bakery", title: "demo-site: one page bakery" });
  (s.local as WorkerAdapter).readiness = async () => ({ ok: false, reason: "the model server on rick-3090 does not answer" });
  const { runAutoChain } = await import("./scheduler");
  const outcomes = await runAutoChain({ allowMockFallback: false, allowLocalProcess: false } as never);
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0]!.next_action, "WAITING_MODEL_SERVER");
});

test("a local task whose attempts for today are used waits: no job, no fallback to Cursor or Claude Code; tomorrow it starts", async () => {
  const s = await setup({ enabled: true }, { item: "demo-site-bakery", title: "demo-site: one page bakery" });
  let blocked: string | null = "TASK_ATTEMPTS_TODAY";
  (s.local as WorkerAdapter).taskReadiness = () => (blocked ? { ok: false, reason: blocked } : { ok: true });
  const o = await tick();
  assert.equal(o.next_action, "WAITING_LOCAL_LIMIT");
  assert.equal(o.detail, "TASK_ATTEMPTS_TODAY");
  assert.deepEqual([s.local.launches, s.cursor.launches, s.claude.launches], [0, 0, 0]);
  const { listWorkerJobs } = await import("./worker-job-store");
  assert.equal((await listWorkerJobs()).length, 0, "no job record, so nothing counts as a failed try");
  blocked = null;
  await tick();
  assert.equal(s.local.launches, 1);
});

test("a task blocked for today does not hold up the other local tasks or the tasks behind it", async () => {
  const s = await setup({ enabled: true }, { item: "demo-site-bakery", title: "demo-site: one page bakery" });
  await createRoadmapTask({ roadmap_item: "demo-site-florist", title: "demo-site: one page florist", priority: 20, state: "READY", idempotency_key: "second" });
  (s.local as WorkerAdapter).taskReadiness = (t) => (t.roadmap_item === "demo-site-bakery" ? { ok: false, reason: "TASK_ATTEMPTS_TODAY" } : { ok: true });
  await tick();
  assert.equal(s.local.launches, 1, "the florist task started");
  const { listWorkerJobs } = await import("./worker-job-store");
  assert.deepEqual((await listWorkerJobs()).map((j) => j.roadmap_item), ["demo-site-florist"]);
  assert.deepEqual([s.cursor.launches, s.claude.launches], [0, 0]);
});

test("the auto chain ends its pass at once when every local task is waiting for its limit", async () => {
  const s = await setup({ enabled: true }, { item: "demo-site-bakery", title: "demo-site: one page bakery" });
  (s.local as WorkerAdapter).taskReadiness = () => ({ ok: false, reason: "GPU_SHARE" });
  const { runAutoChain } = await import("./scheduler");
  const outcomes = await runAutoChain({ allowMockFallback: false, allowLocalProcess: false } as never);
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0]!.next_action, "WAITING_LOCAL_LIMIT");
});
