/**
 * Offline loop: fake worker, its own pull request, supervisor approve,
 * gate, simulated approve, merged job, next launch. Also stall, false close, and stale gate.
 */
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gatesNeedingRefresh, invariantHolds, planDoctorPass, type DoctorJob } from "../src/lib/rick-loop-doctor/decide";
import { matchLandedGate } from "../src/lib/rick-worker-orchestrator/landed-job-close";
import { refreshDependencyStates } from "../src/lib/rick-worker-orchestrator/task-state";

const now = new Date("2026-10-11T13:00:00.000Z");
const finished: DoctorJob = {
  id: "wj_fake",
  taskId: "rt_fake",
  roadmapItem: "loop-v2-e2e",
  startedAt: "2026-10-11T12:00:00.000Z",
  doctorRetries: 0,
  runStatus: "FINISHED",
  prNumber: 600,
  prAlreadyGated: false,
};
const publish = planDoctorPass({
  now,
  jobs: [finished],
  runnableTaskCount: 0,
  waitingGateCount: 0,
  launchesToday: 0,
  lastProgressAt: now.toISOString(),
  idleAlertOpen: false,
  heals: [],
});
assert.equal(publish.some((action) => action.kind === "publish_gate" && action.prNumber === 600), true);

const waiting = planDoctorPass({
  now,
  jobs: [],
  runnableTaskCount: 1,
  waitingGateCount: 1,
  launchesToday: 0,
  lastProgressAt: now.toISOString(),
  idleAlertOpen: false,
  heals: [],
});
assert.equal(invariantHolds({ workerRunning: false, gateWaiting: true, queueEmpty: false }), true);
assert.equal(waiting.some((action) => action.kind === "launch_next"), true);

const stalled: DoctorJob = { ...finished, runStatus: "RUNNING", prNumber: null, startedAt: "2026-10-11T10:00:00.000Z" };
const stall = planDoctorPass({
  now,
  jobs: [stalled],
  runnableTaskCount: 1,
  waitingGateCount: 0,
  launchesToday: 0,
  lastProgressAt: now.toISOString(),
  idleAlertOpen: false,
  heals: [],
});
assert.equal(stall.some((action) => action.kind === "fail_job"), true);

const job = {
  state: "RUNNING",
  task_id: "rt_ledger",
  roadmap_item: "income-money-ledger",
  result_metadata: { source: "cursor_api", pr_number: 500 },
} as never;
const wrong = { status: "CONSUMED", gate_type: "PR_MERGE", pr_number: 498, branch: "cursor/other", task_id: "rt_ledger" } as never;
assert.equal(matchLandedGate(job, [wrong]), null);

const stale = gatesNeedingRefresh(
  [{ gate_id: "dhg_old", status: "STALE", stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN", pr_number: 455, branch: "cursor/old", created_at: "2026-10-09T00:00:00.000Z" }],
  new Set([455]),
  now,
);
assert.equal(stale.length, 0);

const dir = mkdtempSync(path.join(tmpdir(), "rick-loop-v2-"));
process.env.RICK_ROADMAP_TASKS_PATH = path.join(dir, "ROADMAP_TASKS.json");
function row(id: string, item: string, state: string, depends: string[]) {
  return {
    schemaVersion: 1, kind: "roadmap_task_v1", task_id: id, roadmap_item: item, title: item, state, priority: 1,
    depends_on: depends, blocked_reason: null, active_worker_job_id: null, gate_id: null, repair_cycles: 0,
    input_hash: null, assigned_permanent_ai_id: null, created_at: now.toISOString(), updated_at: now.toISOString(),
    finished_at: state === "DONE" ? now.toISOString() : null, last_error: null, idempotency_key: null,
  };
}
writeFileSync(process.env.RICK_ROADMAP_TASKS_PATH, JSON.stringify({
  schemaVersion: 1, kind: "roadmap_task_ledger_v1",
  tasks: [row("rt_a", "done-task", "DONE", []), row("rt_b", "next-task", "BLOCKED_DEPENDENCY", ["rt_a"])],
  hourly_unattended_polling: "OFF", liveness_invariant_enforced: "YES", updated_at: now.toISOString(),
}));
const next = await refreshDependencyStates();
assert.equal(next.find((task) => task.task_id === "rt_b")?.state, "READY");
assert.equal(invariantHolds({ workerRunning: false, gateWaiting: false, queueEmpty: false }), false);

console.log("LOOP_V2_E2E_SMOKE=PASS");
