/**
 * The real scheduler (temp ledger, no network): the model the launch request carries is the one the ladder says, for both ladders, all three
 * tries and routing OFF. A fake Cursor adapter records launchReq.cursor_model, so disconnecting routing at the launch call site fails here.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { clearWorkerAdaptersForTests, registerWorkerAdapter, type WorkerAdapter } from "./worker-adapter";
import { tickWorkerOrchestratorScheduler } from "./scheduler";
import { createRoadmapTask, sendBackAfterInspection } from "./task-state";

const KEYS = ["RICK_ROADMAP_TASKS_PATH", "RICK_WORKER_JOBS_DIR", "RICK_SCHEDULER_EVENTS_DIR", "RICK_WORKER_LAUNCH_RECORDS_DIR", "RICK_WORKER_RESULTS_DIR", "RICK_WORKER_RUN_LOG_DIR", "RICK_CODING_WORKER_PROVIDER_ORDER", "RICK_WORKER_WAKE_TRIGGER", "HERMES_HOME"];

async function launchedModel(opts: { item: string; title: string; sentBack: number; routing: boolean; otherModelsPct?: number }): Promise<{ id?: string; params?: unknown } | null> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "route-sched-"));
  const before = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  const hermes = path.join(root, "hermes");
  fs.mkdirSync(path.join(hermes, "rick-spend"), { recursive: true });
  fs.writeFileSync(path.join(hermes, "RICK_MODEL_ROUTING.json"), JSON.stringify({ enabled: opts.routing }));
  fs.writeFileSync(path.join(hermes, "rick-spend", "BUCKETS.json"), JSON.stringify({ updated_at: new Date().toISOString(), buckets: [{ id: "other_models", pct: opts.otherModelsPct ?? 100 }] }));
  Object.assign(process.env, {
    RICK_ROADMAP_TASKS_PATH: path.join(root, "T.json"), RICK_WORKER_JOBS_DIR: path.join(root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(root, "ev"),
    RICK_WORKER_LAUNCH_RECORDS_DIR: path.join(root, "launches"), RICK_WORKER_RESULTS_DIR: path.join(root, "results"), RICK_WORKER_RUN_LOG_DIR: path.join(root, "run-log"),
    RICK_CODING_WORKER_PROVIDER_ORDER: "cursor-cloud", RICK_WORKER_WAKE_TRIGGER: "0", HERMES_HOME: hermes,
  });
  clearWorkerAdaptersForTests();
  let seen: { id?: string; params?: unknown } | null = null;
  const adapter = {
    id: "cursor-cloud", provider: "cursor-cloud", canHandle: () => true,
    async launch(req: { cursor_model?: { id?: string; params?: unknown } }) { seen = req.cursor_model ?? null; return { ok: true, worker_agent_id: "a", provider_run_id: "r", state: "RUNNING", error_type: null, error_message: null, raw_status: "RUNNING" }; },
    async observe() { return { ok: true, terminal: false, succeeded: false, provider_status: "RUNNING", worker_agent_id: null, provider_run_id: null, error_type: null, error_message: null, metadata: {} }; },
    async reconcile() { return { ok: true, terminal: false, succeeded: false, provider_status: "RUNNING", worker_agent_id: null, provider_run_id: null, error_type: null, error_message: null, metadata: {} }; },
    normalizeResult: () => ({}) as never,
  } as unknown as WorkerAdapter;
  registerWorkerAdapter(adapter);
  try {
    const t = await createRoadmapTask({ roadmap_item: opts.item, title: opts.title, priority: 1, state: "READY" });
    for (let i = 0; i < opts.sentBack; i++) await sendBackAfterInspection(t.task_id, `notes ${i}`, 3);
    await tickWorkerOrchestratorScheduler({ allowMockFallback: false, allowLocalProcess: false });
    return seen;
  } finally {
    clearWorkerAdaptersForTests();
    for (const k of KEYS) (before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const CODE = { item: "michael-income-activity-book-pipeline", title: "Activity book pipeline" };
const SMALL = { item: "fix-readme-typo", title: "typo in the readme" };

test("routing ON, Other Models used up: the launch request carries the ladder's model for both ladders and all three tries", async () => {
  const ids = async (job: { item: string; title: string }) => {
    const out: Array<string | undefined> = [];
    for (const sentBack of [0, 1, 2]) out.push((await launchedModel({ ...job, sentBack, routing: true }))?.id);
    return out;
  };
  assert.deepEqual(await ids(CODE), ["grok-4.6", "grok-4.7", "composer-2.5"]);
  assert.deepEqual(await ids(SMALL), ["composer-2.5", "grok-4.6", "grok-4.7"]);
});

test("routing ON: the exact parameters Cursor is asked for (Grok 4.6 Medium not Fast, Composer Fast)", async () => {
  assert.deepEqual((await launchedModel({ ...CODE, sentBack: 0, routing: true }))?.params, [{ id: "effort", value: "medium" }, { id: "fast", value: "false" }]);
  assert.deepEqual((await launchedModel({ ...SMALL, sentBack: 0, routing: true }))?.params, [{ id: "fast", value: "true" }]);
});

test("routing ON with the Other Models level missing from BUCKETS.json or low: still nothing on Other Models before the Nov 15 reset", async () => {
  for (const pct of [0, 48, 84.9]) for (const sentBack of [0, 1, 2]) {
    const id = (await launchedModel({ ...CODE, sentBack, routing: true, otherModelsPct: pct }))?.id ?? "";
    assert.ok(["grok-4.6", "grok-4.7", "composer-2.5"].includes(id), `${pct}% try ${sentBack + 1}: ${id}`);
  }
});

test("routing OFF: every first try is Composer 2.5 (not Fast), whatever the job", async () => {
  for (const job of [CODE, SMALL]) {
    const m = await launchedModel({ ...job, sentBack: 0, routing: false });
    assert.equal(m?.id, "composer-2.5");
    assert.deepEqual(m?.params, [{ id: "fast", value: "false" }]);
  }
});
