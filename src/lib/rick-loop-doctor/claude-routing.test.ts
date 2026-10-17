import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { completeClaudeTask, cursorMayTake, FOR_CLAUDE_REASON, parkLoopTasksForClaude, readClaudeQueue, routesToClaude, tasksToPark, writeClaudeQueueFile } from "./claude-routing";
import { createRoadmapTask, loadTaskLedger, transitionTask } from "../rick-worker-orchestrator/task-state";
import { tickWorkerOrchestratorScheduler } from "../rick-worker-orchestrator/scheduler";

const made: string[] = [];
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "route-"));
  made.push(root);
  Object.assign(process.env, { RICK_ROADMAP_TASKS_PATH: path.join(root, "ROADMAP_TASKS.json"), RICK_WORKER_JOBS_DIR: path.join(root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(root, "events"), RICK_WORKER_WAKE_TRIGGER: "0", RICK_WORKER_LAUNCH_RECORDS_DIR: path.join(root, "launches"), RICK_WORKER_RESULTS_DIR: path.join(root, "results"), RICK_WORKER_RUN_LOG_DIR: path.join(root, "run-log") });
  return root;
}

describe("loop and security work goes to Claude Code, not to a Cursor worker", () => {
  it("routes loop-, loop-repair-, security and core-loop-file tasks to Claude; income, product and research stay on Cursor", () => {
    for (const item of ["loop-repair-rick-morning-summary", "loop-lesson-fix-l-004", "loop-x", "rick-sec-approvals", "income-security-scan"]) assert.equal(routesToClaude({ roadmap_item: item, title: "t" }), true, item);
    assert.equal(routesToClaude({ roadmap_item: "michael-income-x", title: "Change scripts/rick-loop-doctor.mts to stop X" }), true, "touches a core loop file");
    assert.equal(routesToClaude({ roadmap_item: "michael-income-x", title: "A security review of the funnel" }), true);
    for (const item of ["michael-income-activity-book", "cc-health-fix-button", "market-research-note"]) {
      assert.equal(routesToClaude({ roadmap_item: item, title: "Build a thing" }), false, item);
      assert.equal(cursorMayTake({ roadmap_item: item, title: "Build a thing" }), true);
    }
  });
  it("only ready or retryable tasks are parked; running, done and escalated work is never touched", () => {
    const t = (state: string, item = "loop-a") => ({ roadmap_item: item, title: "t", state, blocked_reason: null }) as never;
    const park = tasksToPark([t("READY"), t("FAILED_RETRYABLE", "loop-b"), t("RUNNING", "loop-c"), t("DONE", "loop-d"), t("ESCALATED", "loop-e"), t("READY", "income-x")]);
    assert.deepEqual(park.map((x) => (x as { roadmap_item: string }).roadmap_item), ["loop-a", "loop-b"]);
  });
  it("parks on the real ledger, lists them for Claude Code, and the scheduler never launches them", async () => {
    const root = sandbox();
    const a = await createRoadmapTask({ roadmap_item: "loop-repair-demo", title: "fix the doctor", priority: 1, state: "READY" });
    const b = await createRoadmapTask({ roadmap_item: "michael-income-demo", title: "make a book", priority: 2, state: "READY" });
    // even without the doctor's park step, the scheduler does not select the loop task
    const tick = await tickWorkerOrchestratorScheduler({ allowMockFallback: true, allowLocalProcess: false, preferMock: true } as never);
    assert.notEqual(tick.selected_task_id, a.task_id, "the loop task is not selected");
    const parked = await parkLoopTasksForClaude(new Date("2026-10-17T16:00:00Z"));
    assert.deepEqual(parked, ["loop-repair-demo"]);
    const ledger = await loadTaskLedger();
    const pa = ledger.tasks.find((x) => x.task_id === a.task_id)!;
    assert.equal(pa.state, "PARKED_AWAITING_HUMAN");
    assert.equal(pa.blocked_reason, FOR_CLAUDE_REASON);
    assert.notEqual(ledger.tasks.find((x) => x.task_id === b.task_id)!.state, "PARKED_AWAITING_HUMAN", "the income task is untouched");
    assert.deepEqual(await parkLoopTasksForClaude(), [], "parking twice adds nothing");
    const q = await writeClaudeQueueFile(root, new Date("2026-10-17T16:00:00Z"));
    assert.deepEqual(q.map((e) => e.roadmap_item), ["loop-repair-demo"]);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, "rick-loop-doctor", "for-claude-code.json"), "utf8")).count, 1);
  });
  it("Claude Code closes a task it finished; only a task parked FOR_CLAUDE_CODE can be closed that way", async () => {
    sandbox();
    const a = await createRoadmapTask({ roadmap_item: "loop-x", title: "t", priority: 1, state: "READY" });
    const income = await createRoadmapTask({ roadmap_item: "michael-income-y", title: "t", priority: 2, state: "READY" });
    await parkLoopTasksForClaude();
    assert.equal(await completeClaudeTask(income.task_id, "no"), false, "an income task cannot be closed this way");
    assert.equal(await completeClaudeTask(a.task_id, "PR 750 landed"), true);
    assert.equal((await loadTaskLedger()).tasks.find((x) => x.task_id === a.task_id)!.state, "DONE");
    assert.deepEqual(await readClaudeQueue(), []);
    await transitionTask(income.task_id, "RUNNING", {});
  });
});
