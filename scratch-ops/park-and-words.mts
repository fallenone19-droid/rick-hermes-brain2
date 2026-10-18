import { loadTaskLedger, saveTaskLedger, transitionTask } from "../src/lib/rick-worker-orchestrator/task-state";
import { FOR_CLAUDE_REASON } from "../src/lib/rick-loop-doctor/claude-routing";
const APPLY = process.argv.includes("--apply");
const ledger = await loadTaskLedger();
// 1. Core brain/learning/costs work goes to the Claude Code queue; Rick's workers take the business side.
const CORE = ["michael-rick-research-eval-spend-cap", "michael-rick-evals-supervisor-grader", "michael-rick-open-source-toolkit", "michael-rick-weekly-learned-card", "michael-rick-hybrid-compute", "michael-rick-amd-gpu-trial"];
for (const t of ledger.tasks.filter((x) => (x.state === "READY" || x.state === "FAILED_RETRYABLE") && CORE.some((c) => x.roadmap_item.startsWith(c)))) {
  console.log(`PARK for Claude Code: ${t.roadmap_item}`);
  if (APPLY) await transitionTask(t.task_id, "PARKED_AWAITING_HUMAN", { blocked_reason: FOR_CLAUDE_REASON, active_worker_job_id: null });
}
// 2. Discord wording -> the Rick app, in open tasks.
const fresh = await loadTaskLedger();
let n = 0;
for (const t of fresh.tasks) {
  if (t.state === "DONE" || !/Discord/.test(String(t.title))) continue;
  const next = String(t.title).replace(/Command Center and Discord report/g, "Command Center and Rick app report").replace(/Discord/g, "the Rick app").replace(/the Rick app and the Rick app/g, "the Rick app");
  console.log(`WORDS ${t.roadmap_item.slice(0, 40)}: ...${String(t.title).split("Discord")[0].slice(-30)}Discord... -> Rick app`);
  if (APPLY) t.title = next;
  n += 1;
}
if (APPLY && n) await saveTaskLedger(fresh);
console.log(APPLY ? "APPLIED" : "DRY RUN", n, "titles");
