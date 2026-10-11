/**
 * Insert real-market-data after the money ledger and before manager wiring.
 * Etsy, KDP, and shorts research also wait on it.
 */
import { createRoadmapTask, loadTaskLedger, saveTaskLedger, refreshDependencyStates } from "../src/lib/rick-worker-orchestrator/task-state";

const TASK_ID = "rt_a11ce0da7a01";
const created = await createRoadmapTask({
  task_id: TASK_ID,
  roadmap_item: "real-market-data",
  title: "Real market data: YouTube, Etsy, Trends, and a Market page",
  priority: 35,
  depends_on: ["rt_d873873a7a6a"],
  idempotency_key: "roadmap:real-market-data",
});

const ledger = await loadTaskLedger();
const rewires: Record<string, string[]> = {
  rt_61784f6f5041: [TASK_ID],
  rt_3ed1c49dff26: ["rt_fb5b5b0483aa", TASK_ID],
  rt_ee6a76587a76: ["rt_6667ed33de12", TASK_ID],
  rt_9ff91f478877: ["rt_db1ff3962e65", TASK_ID],
};
for (const task of ledger.tasks) {
  const deps = rewires[task.task_id];
  if (!deps) continue;
  task.depends_on = deps;
  task.blocked_reason = `depends_on=${deps.join(",")}`;
  if (task.state !== "DONE" && task.state !== "RUNNING") task.state = "BLOCKED_DEPENDENCY";
  task.updated_at = new Date().toISOString();
}
await saveTaskLedger(ledger);
await refreshDependencyStates();
console.log(`REAL_MARKET_TASK=${created.task_id} state=${created.state} priority=${created.priority}`);
