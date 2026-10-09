/**
 * Seed Phase 9 Opportunity Engine roadmap tasks (replaces coding-proof stubs).
 *
 * History note (PR435): selectOnly is ONLY for the seed/selection smoke script
 * (`scripts/rick-seed-roadmap-selection-tasks.ts`). The live controller wake path
 * calls `tickWorkerOrchestratorScheduler({})` WITHOUT selectOnly and launches a
 * coding worker via the provider chain (Cursor → Claude → Ollama).
 *
 * Idempotent via idempotency_key.
 * PASS PHASE9_OPPORTUNITY_SEED
 */
import { createRoadmapTask, loadTaskLedger, type TaskLedger } from "./task-state";
import type { RoadmapTask } from "./types";

export const SEED_ROADMAP_SLICE = "phase9-opportunity-next-v1" as const;

/** Legacy selectOnly seed slice — kept for smoke that still proves SELECTED_ONLY. */
export const SELECTION_ONLY_SEED_SLICE = "pc-roadmap-selection-seed-v1" as const;

export const SEED_TASK_SPECS = [
  {
    idempotency_key: `${SEED_ROADMAP_SLICE}:scan-receipt-hardening`,
    roadmap_item: "phase9-scan-receipt-hardening",
    title:
      "Phase 9: harden opportunity scan receipts (HEURISTIC_ONLY label + durable store path)",
    priority: 10,
  },
  {
    idempotency_key: `${SEED_ROADMAP_SLICE}:ranked-dashboard-live`,
    roadmap_item: "phase9-ranked-dashboard-live-path",
    title:
      "Phase 9: ranked opportunity dashboard live-data path (fixture never presented as live)",
    priority: 20,
  },
  {
    idempotency_key: `${SEED_ROADMAP_SLICE}:cc-task-conversion-gate`,
    roadmap_item: "phase9-cc-opportunity-to-roadmap-gate",
    title:
      "Phase 9: Control Center opportunity->roadmap task conversion under human-gate policy (no spend/publish)",
    priority: 30,
  },
] as const;

/** Legacy 3-task selectOnly specs (smoke-only). */
export const SELECTION_ONLY_TASK_SPECS = [
  {
    idempotency_key: `${SELECTION_ONLY_SEED_SLICE}:inventory-read`,
    roadmap_item: "seed-inventory-read",
    title: "Seed: read-only roadmap inventory (selection root)",
    priority: 10,
  },
  {
    idempotency_key: `${SELECTION_ONLY_SEED_SLICE}:deps-refresh`,
    roadmap_item: "seed-deps-refresh",
    title: "Seed: refresh dependency states after inventory",
    priority: 20,
  },
  {
    idempotency_key: `${SELECTION_ONLY_SEED_SLICE}:selection-proof`,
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
 * Ensure Phase 9 opportunity tasks exist with dependency chain:
 * scan-receipt (READY) → ranked-dashboard (BLOCKED) → cc-opportunity-gate (BLOCKED).
 */
export async function seedRoadmapSelectionTasks(): Promise<SeedRoadmapResult> {
  return seedCodingWorkerProofTasks();
}

/** Phase 9 opportunity next tasks for the coding-worker fallback chain. */
export async function seedCodingWorkerProofTasks(): Promise<SeedRoadmapResult> {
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
    detail: `PHASE9_SEED_OK root=${t1.task_id} blocked=${t2.task_id},${t3.task_id}`,
  };
}

/**
 * Legacy selectOnly seed (3 tasks). Used only by selection smokes — does NOT
 * claim the live controller will stay selectOnly (it will not).
 */
export async function seedSelectionOnlyProofTasks(): Promise<SeedRoadmapResult> {
  const t1 = await createRoadmapTask({
    roadmap_item: SELECTION_ONLY_TASK_SPECS[0].roadmap_item,
    title: SELECTION_ONLY_TASK_SPECS[0].title,
    priority: SELECTION_ONLY_TASK_SPECS[0].priority,
    idempotency_key: SELECTION_ONLY_TASK_SPECS[0].idempotency_key,
    state: "READY",
  });
  const t2 = await createRoadmapTask({
    roadmap_item: SELECTION_ONLY_TASK_SPECS[1].roadmap_item,
    title: SELECTION_ONLY_TASK_SPECS[1].title,
    priority: SELECTION_ONLY_TASK_SPECS[1].priority,
    idempotency_key: SELECTION_ONLY_TASK_SPECS[1].idempotency_key,
    depends_on: [t1.task_id],
  });
  const t3 = await createRoadmapTask({
    roadmap_item: SELECTION_ONLY_TASK_SPECS[2].roadmap_item,
    title: SELECTION_ONLY_TASK_SPECS[2].title,
    priority: SELECTION_ONLY_TASK_SPECS[2].priority,
    idempotency_key: SELECTION_ONLY_TASK_SPECS[2].idempotency_key,
    depends_on: [t2.task_id],
  });
  const ledger = await loadTaskLedger();
  return {
    seeded: [t1, t2, t3],
    ledger,
    ready_root_task_id: t1.task_id,
    detail: `SELECTION_ONLY_SEED_OK root=${t1.task_id} blocked=${t2.task_id},${t3.task_id}`,
  };
}
