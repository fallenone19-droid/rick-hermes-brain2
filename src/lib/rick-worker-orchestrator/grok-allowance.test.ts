/**
 * The real scheduler on a temp ledger: no try is held for a daily Grok limit (Grok is first-line since 2026-10-18). And a task that failed twice goes back twice, then to Michael.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { createRoadmapTask, sendBackAfterInspection } from "./task-state";
import { createWorkerJob, saveWorkerJob } from "./worker-job-store";
import { tickWorkerOrchestratorScheduler } from "./scheduler";

const KEYS = ["RICK_ROADMAP_TASKS_PATH", "RICK_WORKER_JOBS_DIR", "RICK_SCHEDULER_EVENTS_DIR", "RICK_WORKER_WAKE_TRIGGER", "HERMES_HOME", "RICK_WORKER_LAUNCH_RECORDS_DIR", "RICK_WORKER_RESULTS_DIR", "RICK_WORKER_RUN_LOG_DIR"];

async function withSandbox(fn: (ctx: { hermes: string }) => Promise<void>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "grok-allow-"));
  const hermes = path.join(root, "hermes");
  fs.mkdirSync(hermes, { recursive: true });
  const before = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { RICK_ROADMAP_TASKS_PATH: path.join(root, "T.json"), RICK_WORKER_JOBS_DIR: path.join(root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(root, "ev"), RICK_WORKER_WAKE_TRIGGER: "0", HERMES_HOME: hermes, RICK_WORKER_LAUNCH_RECORDS_DIR: path.join(root, "l"), RICK_WORKER_RESULTS_DIR: path.join(root, "r"), RICK_WORKER_RUN_LOG_DIR: path.join(root, "rl") });
  try {
    await fn({ hermes });
  } finally {
    for (const k of KEYS) (before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const tick = () => tickWorkerOrchestratorScheduler({ selectOnly: true } as never);

async function grokJobs(n: number, taskId: string) {
  for (let i = 0; i < n; i++) {
    const job = await createWorkerJob({ task_id: taskId, roadmap_item: "other-task", worker_adapter: "cursor-cloud", worker_provider: "cursor", idempotency_key: `k${i}-${Math.random()}`, result_metadata: { cursor_model: "grok-4.7" } });
    // Finished launches (an unfinished one would itself hold the single worker slot).
    await saveWorkerJob({ ...job, state: "SUCCEEDED", started_at: job.created_at, finished_at: job.created_at });
  }
}

describe("no daily Grok limit in the real scheduler", () => {
  it("a task on its third try is NOT held for a daily Grok limit any more, however many Grok launches were made today", async () => {
    await withSandbox(async ({ hermes }) => {
      fs.writeFileSync(path.join(hermes, "RICK_MODEL_ROUTING.json"), JSON.stringify({ enabled: true }));
      const t = await createRoadmapTask({ roadmap_item: "michael-income-activity-book-pipeline", title: "Activity book pipeline", priority: 1, state: "READY" });
      await sendBackAfterInspection(t.task_id, "notes one", 2);
      await sendBackAfterInspection(t.task_id, "notes two", 2); // now on its third try (quality_redos 2), READY
      await grokJobs(6, "someone-else");
      const go = await tick();
      assert.equal(go.selected_task_id, t.task_id, "Grok is the first-line model now: nothing waits for tomorrow");
    });
  });

  it("a second try and a first try are never held, and routing OFF holds nothing", async () => {
    await withSandbox(async ({ hermes }) => {
      fs.writeFileSync(path.join(hermes, "RICK_MODEL_ROUTING.json"), JSON.stringify({ enabled: true }));
      const t = await createRoadmapTask({ roadmap_item: "michael-income-activity-book-pipeline", title: "Activity book pipeline", priority: 1, state: "READY" });
      await sendBackAfterInspection(t.task_id, "notes one", 2); // second try
      await grokJobs(3, "someone-else");
      assert.equal((await tick()).selected_task_id, t.task_id, "try 2 goes whatever Grok used today");
      await sendBackAfterInspection(t.task_id, "notes two", 2); // third try
      fs.writeFileSync(path.join(hermes, "RICK_MODEL_ROUTING.json"), JSON.stringify({ enabled: false }));
      assert.equal((await tick()).selected_task_id, t.task_id, "routing off: nothing is held");
    });
  });

  it("with routing ON a task goes back twice and the third failure escalates to Michael", async () => {
    await withSandbox(async () => {
      const t = await createRoadmapTask({ roadmap_item: "michael-income-x", title: "x", priority: 1, state: "READY" });
      const one = await sendBackAfterInspection(t.task_id, "n1", 2);
      const two = await sendBackAfterInspection(t.task_id, "n2", 2);
      const three = await sendBackAfterInspection(t.task_id, "n3", 2);
      assert.deepEqual([one.escalated, one.task?.state, one.task?.quality_redos], [false, "READY", 1]);
      assert.deepEqual([two.escalated, two.task?.state, two.task?.quality_redos], [false, "READY", 2]);
      assert.deepEqual([three.escalated, three.task?.state], [true, "ESCALATED"]);
    });
  });
});
