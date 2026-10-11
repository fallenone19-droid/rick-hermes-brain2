import assert from "node:assert/strict";
import { matchLandedGate } from "../src/lib/rick-worker-orchestrator/landed-job-close";

const job = {
  worker_job_id: "wj_1120a4267fa2",
  task_id: "rt_fd394d4eadaa",
  roadmap_item: "income-audit-market-analysis",
  state: "RUNNING",
  result_metadata: null,
  worker_agent_id: null,
  provider_run_id: null,
};
const consumed = {
  status: "CONSUMED",
  gate_type: "PR_MERGE",
  pr_number: 484,
  branch: "cursor/rick-income-audit-market-analysis-7eed",
  task_id: "rt_fd394d4eadaa",
  roadmap_item: "income-audit-market-analysis",
  gate_id: "dhg_8b1486113d286887",
};
const stale = { ...consumed, status: "STALE", gate_id: "dhg_b5abe5cf2a5e7735" };
assert.equal(matchLandedGate(job, [stale]), null);
assert.equal(matchLandedGate(job, [stale, consumed])?.pr_number, 484);
const withPr = { ...job, result_metadata: { pr_number: 484 } };
assert.equal(matchLandedGate(withPr, [consumed])?.gate_id, consumed.gate_id);
const other = { ...job, task_id: "rt_other", roadmap_item: "other" };
assert.equal(matchLandedGate(other, [consumed]), null);
console.log("LANDED_JOB_CLOSE_SMOKE=PASS");
