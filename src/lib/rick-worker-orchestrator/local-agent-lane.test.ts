import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { appendEscalation } from "@/lib/rick-local-worker/joblog";
import { clearWorkerAdaptersForTests, registerWorkerAdapter, type WorkerAdapter } from "./worker-adapter";
import { tickWorkerOrchestratorScheduler } from "./scheduler";
import { createRoadmapTask } from "./task-state";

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
const tick = () => tickWorkerOrchestratorScheduler({ allowMockFallback: false, allowLocalProcess: false });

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

// The doctor is a script, not a module, so its three local-job hooks are pinned by reading it: if one is removed, a Stop press or a finished local job is
// handled as a Cursor run (the Cursor stop call does nothing for a local runner, and its status would stay UNKNOWN until the job times out).
test("the doctor reads local jobs from the runner's result and ends them with the runner, not the Cursor API", () => {
  const src = fs.readFileSync(path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../../scripts/rick-loop-doctor.mts"), "utf8");
  assert.match(src, /async function stopAgent\([^)]*\)[^{]*\{\s*if \(isLocalAgentId\(agentId\)\) return runId \? stopLocalRun\(runId\) : false;/);
  assert.match(src, /async function fetchRunStatus[\s\S]{0,200}if \(isLocalAgentId\(agentId\)\) return localRunStatus\(runId\);/);
  assert.match(src, /if \(isLocalAgentId\(job\.worker_agent_id\)\) \{[\s\S]{0,400}localRunForDoctor\(job, adapter\)/);
});
