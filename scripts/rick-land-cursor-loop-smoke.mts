/**
 * Proves the after-land loop on a temp ledger: one launch, a second tick waits,
 * two failures stop that task, and the daily cap blocks another launch.
 */
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = await mkdtemp(path.join(tmpdir(), "rick-cursor-loop-"));
process.env.RICK_ROADMAP_TASKS_PATH = path.join(root, "ROADMAP_TASKS.json");
process.env.RICK_WORKER_JOBS_DIR = path.join(root, "jobs");
process.env.RICK_SCHEDULER_EVENTS_DIR = path.join(root, "events");
process.env.RICK_CURSOR_LOOP_STATUS = path.join(root, "STATUS.json");
process.env.RICK_DISCORD_HUMAN_GATE_DIR = path.join(root, "gates");
process.env.RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED = "0";
delete process.env.CURSOR_API_KEY;
delete process.env.RICK_GLOBAL_SAFETY_STOP;
delete process.env.RICK_WORKER_ORCHESTRATOR_SAFETY_STOP;

const { runLandCursorLoop, LAND_LOOP_DAILY_LAUNCH_CAP } = await import(
  "../src/lib/rick-worker-orchestrator/land-cursor-loop.ts"
);
const { clearWorkerAdaptersForTests } = await import(
  "../src/lib/rick-worker-orchestrator/worker-adapter.ts"
);
const { createWorkerJob, listWorkerJobs, updateWorkerJob } = await import(
  "../src/lib/rick-worker-orchestrator/worker-job-store.ts"
);
const { getTask, transitionTask, loadTaskLedger } = await import(
  "../src/lib/rick-worker-orchestrator/task-state.ts"
);

clearWorkerAdaptersForTests();
const first = await runLandCursorLoop({ proveWithMock: true });
assert.equal(first.note, "LAUNCHED");
assert.equal(first.launched, true);
assert.equal(first.roadmap_item, "cc-nav-coming-soon");
const jobs = await listWorkerJobs();
assert.equal(jobs.length, 1);
assert.equal(jobs[0].roadmap_item, "cc-nav-coming-soon");

await createWorkerJob({
  task_id: jobs[0].task_id,
  roadmap_item: "cc-nav-coming-soon",
  worker_adapter: "local-mock",
  worker_provider: "local-mock",
  idempotency_key: "hold-one-worker",
});
clearWorkerAdaptersForTests();
const second = await runLandCursorLoop({ proveWithMock: true });
assert.equal(second.note, "WAITING_ACTIVE_WORKER");
assert.equal(second.launched, false);
assert.equal((await listWorkerJobs()).length, 2);

const roadmap = (await loadTaskLedger()).tasks.find(
  (task) => task.roadmap_item === "cc-roadmap-view",
);
assert.ok(roadmap);
await transitionTask(roadmap.task_id, "READY", { repair_cycles: 2 });
clearWorkerAdaptersForTests();
const stopped = await runLandCursorLoop({ proveWithMock: true });
const stoppedRoadmap = await getTask(roadmap.task_id);
assert.equal(stoppedRoadmap?.state, "ESCALATED");
assert.notEqual(stopped.roadmap_item, "cc-roadmap-view");

for (let i = 0; i < LAND_LOOP_DAILY_LAUNCH_CAP + 3; i += 1) {
  await createWorkerJob({
    task_id: jobs[0].task_id,
    roadmap_item: "cc-nav-coming-soon",
    worker_adapter: "cursor-cloud",
    worker_provider: "cursor",
    idempotency_key: `cap-${i}`,
  });
}
clearWorkerAdaptersForTests();
const capped = await runLandCursorLoop({ proveWithMock: true });
assert.equal(capped.note, "SKIP_DAILY_CAP");
assert.equal(capped.launched, false);

const status = JSON.parse(await readFile(process.env.RICK_CURSOR_LOOP_STATUS, "utf8"));
assert.equal(status.key_present, "NO");
assert.equal(status.daily_launch_cap, LAND_LOOP_DAILY_LAUNCH_CAP);
assert.equal(status.stop_after_failures, 2);
assert.equal(status.one_worker, true);
const { readCursorLoopStatus } = await import("../control-center/lib/cursor-loop-status.js");
const view = readCursorLoopStatus(process.env.RICK_CURSOR_LOOP_STATUS);
assert.ok(view.launchesToday >= 4);
assert.equal(view.spendCapUsd, 20);
assert.equal(view.keyPresent, "NO");
assert.ok(!JSON.stringify(status).includes("cursor-test-key"));

const keyHome = path.join(root, "hermes");
await mkdir(keyHome, { recursive: true });
const keyRun = spawnSync(
  "powershell.exe",
  [
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    "scripts/set-cursor-key.ps1",
    "-SelfTest",
    "-HermesHome",
    keyHome,
  ],
  { encoding: "utf8" },
);
assert.equal(keyRun.status, 0, keyRun.stderr);
assert.match(keyRun.stdout, /CURSOR_API_KEY=PRESENT/);
assert.equal(keyRun.stdout.includes("cursor-test-key-not-real"), false);
const envText = await readFile(path.join(keyHome, ".env"), "utf8");
assert.match(envText, /^CURSOR_API_KEY=cursor-test-key-not-real\r?$/m);

console.log("LAND_CURSOR_LOOP_SMOKE=PASS");
console.log("PROVED_TASK=cc-nav-coming-soon");
console.log("ONE_WORKER=YES");
console.log("STOP_AFTER_2=YES");
