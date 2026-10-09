#!/usr/bin/env npx tsx
/**
 * Seed the 3 Phase 9 opportunity roadmap tasks (phase9-opportunity-next-v1).
 * Live wake will launch via Cursor → Claude → Ollama (not selectOnly).
 *
 * Canonical Linux repo only. After land + Windows auto-sync, Michael does not
 * need to run this unless re-seeding a wiped ledger.
 *
 * PASS PHASE9_OPPORTUNITY_SEED
 */
import {
  seedCodingWorkerProofTasks,
  SEED_ROADMAP_SLICE,
} from "../src/lib/rick-worker-orchestrator/seed-roadmap-tasks";
import { resolveRoadmapTasksPath } from "../src/lib/rick-worker-orchestrator/hermes-fac-paths";

async function main(): Promise<void> {
  const seed = await seedCodingWorkerProofTasks();
  console.log(
    JSON.stringify(
      {
        ok: true,
        SEED_ROADMAP_SLICE,
        RICK_ROADMAP_TASKS_PATH: resolveRoadmapTasksPath(),
        ready_root_task_id: seed.ready_root_task_id,
        seeded: seed.seeded.map((t) => ({
          task_id: t.task_id,
          state: t.state,
          roadmap_item: t.roadmap_item,
          depends_on: t.depends_on,
        })),
        detail: seed.detail,
        NOTE: "Live wake launches coding workers (not selectOnly)",
        HOURLY_UNATTENDED_POLLING: "OFF",
      },
      null,
      2,
    ),
  );
  console.log("PASS PHASE9_OPPORTUNITY_SEED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
