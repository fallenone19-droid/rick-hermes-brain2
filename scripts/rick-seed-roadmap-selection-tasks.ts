#!/usr/bin/env npx tsx
/**
 * SMOKE ONLY: seed the legacy 3-task selectOnly chain and prove
 * tickWorkerOrchestratorScheduler({ selectOnly: true }) picks READY root
 * with no worker launch.
 *
 * IMPORTANT (docs correction vs PR435):
 * - selectOnly is for THIS smoke / selection proof ONLY.
 * - The live controller wake path calls tickWorkerOrchestratorScheduler({})
 *   WITHOUT selectOnly and WILL launch a coding worker (Cursor→Claude→Ollama).
 * - Do not expect production wakes to stay selection-only.
 *
 * Real Phase 9 seeds: seedCodingWorkerProofTasks() (3 tasks, phase9-opportunity-next-v1).
 *
 * Run from the canonical Linux git repo only (never Desktop destination).
 */
import {
  seedSelectionOnlyProofTasks,
  SELECTION_ONLY_SEED_SLICE,
} from "../src/lib/rick-worker-orchestrator/seed-roadmap-tasks";
import { tickWorkerOrchestratorScheduler } from "../src/lib/rick-worker-orchestrator/scheduler";
import { resolveRoadmapTasksPath } from "../src/lib/rick-worker-orchestrator/hermes-fac-paths";
import { selectRunnableTasks, loadTaskLedger } from "../src/lib/rick-worker-orchestrator/task-state";

async function main(): Promise<void> {
  // Never enable Cursor for this proof.
  delete process.env.RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED;
  process.env.RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED = "";

  const seed = await seedSelectionOnlyProofTasks();
  const path = resolveRoadmapTasksPath();
  const ledger = await loadTaskLedger();
  const runnable = selectRunnableTasks(ledger.tasks);
  const tick = await tickWorkerOrchestratorScheduler({
    selectOnly: true,
    cursorEnabled: false,
    allowMockFallback: false,
    allowLocalProcess: false,
  });

  const ok =
    tick.next_action === "SELECTED_ONLY" &&
    tick.selected_task_id === seed.ready_root_task_id &&
    tick.launched_job_id === null &&
    runnable[0]?.task_id === seed.ready_root_task_id;

  const out = {
    ok,
    SEED_ROADMAP_SLICE: SELECTION_ONLY_SEED_SLICE,
    NOTE: "selectOnly is smoke-only; live wake launches coding workers",
    RICK_ROADMAP_TASKS_PATH: path,
    ready_root_task_id: seed.ready_root_task_id,
    seeded_task_ids: seed.seeded.map((t) => t.task_id),
    seeded_states: seed.seeded.map((t) => ({
      task_id: t.task_id,
      state: t.state,
      depends_on: t.depends_on,
    })),
    runnable_task_ids: runnable.map((t) => t.task_id),
    tick: {
      next_action: tick.next_action,
      selected_task_id: tick.selected_task_id,
      launched_job_id: tick.launched_job_id,
      detail: tick.detail,
    },
    CURSOR_LAUNCH: "DISABLED",
    WORKER_LAUNCH: "NO",
    HOURLY_UNATTENDED_POLLING: "OFF",
  };
  console.log(JSON.stringify(out, null, 2));
  console.log(
    ok
      ? "PASS ROADMAP_SELECTION_ONLY_SEED"
      : "FAIL ROADMAP_SELECTION_ONLY_SEED",
  );
  if (!ok) process.exit(2);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
