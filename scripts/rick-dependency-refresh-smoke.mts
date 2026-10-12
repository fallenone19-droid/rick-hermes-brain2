/**
 * A finished dependency makes the next task READY on the following pass.
 */
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { refreshDependencyStates } from "../src/lib/rick-worker-orchestrator/task-state";

const dir = mkdtempSync(path.join(tmpdir(), "rick-deps-"));
const ledgerPath = path.join(dir, "ROADMAP_TASKS.json");
process.env.RICK_ROADMAP_TASKS_PATH = ledgerPath;

function task(id: string, item: string, state: string, depends: string[]) {
  return {
    schemaVersion: 1,
    kind: "roadmap_task_v1",
    task_id: id,
    roadmap_item: item,
    title: item,
    state,
    priority: 3,
    depends_on: depends,
    blocked_reason: state === "BLOCKED_DEPENDENCY" ? "dependency" : null,
    active_worker_job_id: null,
    gate_id: null,
    repair_cycles: 0,
    input_hash: null,
    assigned_permanent_ai_id: null,
    created_at: "2026-10-11T12:00:00.000Z",
    updated_at: "2026-10-11T12:00:00.000Z",
    finished_at: state === "DONE" ? "2026-10-11T12:40:00.000Z" : null,
    last_error: null,
    idempotency_key: null,
  };
}

writeFileSync(
  ledgerPath,
  JSON.stringify({
    schemaVersion: 1,
    kind: "roadmap_task_ledger_v1",
    tasks: [
      task("rt_health", "cc-health-fix-button", "DONE", []),
      task("rt_road", "cc-roadmap-view", "BLOCKED_DEPENDENCY", ["rt_health"]),
      task("rt_bak", "cc-bak-cleanup", "BLOCKED_DEPENDENCY", ["rt_road"]),
    ],
    hourly_unattended_polling: "OFF",
    liveness_invariant_enforced: "YES",
    updated_at: "2026-10-11T12:40:00.000Z",
  }),
);

const next = await refreshDependencyStates();
assert.equal(next.find((item) => item.task_id === "rt_road")?.state, "READY");
assert.equal(next.find((item) => item.task_id === "rt_bak")?.state, "BLOCKED_DEPENDENCY");

console.log("DEPENDENCY_REFRESH_SMOKE=PASS");
