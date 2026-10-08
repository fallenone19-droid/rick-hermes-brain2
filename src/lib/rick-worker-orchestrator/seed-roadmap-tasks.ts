/**
 * Seed 1–3 small, safe, dependency-ordered roadmap tasks for selection-only proof.
 * Idempotent via idempotency_key. No worker launch. No Cursor.
 */
import { createRoadmapTask, loadTaskLedger, type TaskLedger } from "./task-state";
import type { RoadmapTask } from "./types";

export const SEED_ROADMAP_SLICE = "pc-roadmap-selection-seed-v1" as const;

export const SEED_TASK_SPECS = [
  {
    idempotency_key: `${SEED_ROADMAP_SLICE}:inventory-read`,
    roadmap_item: "seed-inventory-read",
    title: "Seed: read-only roadmap inventory (selection root)",
    priority: 10,
  },
  {
    idempotency_key: `${SEED_ROADMAP_SLICE}:deps-refresh`,
    roadmap_item: "seed-deps-refresh",
    title: "Seed: refresh dependency states after inventory",
    priority: 20,
  },
  {
    idempotency_key: `${SEED_ROADMAP_SLICE}:selection-proof`,
    roadmap_item: "seed-selection-proof",
    title: "Seed: prove scheduler selectOnly picks READY root",
    priority: 30,
  },
] as const;

export type SeedRoadmapResult = {
  seeded: RoadmapTask[];
  ledger: TaskLedger;
  ready_root_task_id: string;
  detail: string;
};

/**
 * Ensure the three seed tasks exist with dependency order:
 * inventory-read (READY) → deps-refresh (BLOCKED) → selection-proof (BLOCKED).
 */
export async function seedRoadmapSelectionTasks(): Promise<SeedRoadmapResult> {
  const t1 = await createRoadmapTask({
    roadmap_item: SEED_TASK_SPECS[0].roadmap_item,
    title: SEED_TASK_SPECS[0].title,
    priority: SEED_TASK_SPECS[0].priority,
    idempotency_key: SEED_TASK_SPECS[0].idempotency_key,
    state: "READY",
  });
  const t2 = await createRoadmapTask({
    roadmap_item: SEED_TASK_SPECS[1].roadmap_item,
    title: SEED_TASK_SPECS[1].title,
    priority: SEED_TASK_SPECS[1].priority,
    idempotency_key: SEED_TASK_SPECS[1].idempotency_key,
    depends_on: [t1.task_id],
  });
  const t3 = await createRoadmapTask({
    roadmap_item: SEED_TASK_SPECS[2].roadmap_item,
    title: SEED_TASK_SPECS[2].title,
    priority: SEED_TASK_SPECS[2].priority,
    idempotency_key: SEED_TASK_SPECS[2].idempotency_key,
    depends_on: [t2.task_id],
  });
  const ledger = await loadTaskLedger();
  return {
    seeded: [t1, t2, t3],
    ledger,
    ready_root_task_id: t1.task_id,
    detail: `SEED_OK root=${t1.task_id} blocked=${t2.task_id},${t3.task_id}`,
  };
}
