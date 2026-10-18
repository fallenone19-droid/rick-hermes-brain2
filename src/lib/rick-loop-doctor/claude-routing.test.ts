import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { closeLandedClaudeTasks, completeClaudeTask, cursorMayTake, FOR_CLAUDE_REASON, landedClaudeTasks, parkLoopTasksForClaude, readClaudeQueue, routedLaunchFilter, routesToClaude, tasksToPark, writeClaudeQueueFile } from "./claude-routing";
import { canTransition, createRoadmapTask, loadTaskLedger, transitionTask } from "../rick-worker-orchestrator/task-state";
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

  it("the doctor's composed launch filter rejects a loop task, still applies the clash rules to the rest, and the parking moves are legal state-machine moves", () => {
    const clashRefusesIncomeB = (t: { roadmap_item: string }) => t.roadmap_item !== "michael-income-b";
    const f = routedLaunchFilter(clashRefusesIncomeB);
    assert.equal(f({ roadmap_item: "loop-x", title: "t" }), false, "a loop task never goes to Cursor");
    assert.equal(f({ roadmap_item: "michael-income-a", title: "t" }), true);
    assert.equal(f({ roadmap_item: "michael-income-b", title: "t" }), false, "the clash filter still runs for income tasks");
    assert.equal(canTransition("READY", "PARKED_AWAITING_HUMAN"), true);
    assert.equal(canTransition("FAILED_RETRYABLE", "PARKED_AWAITING_HUMAN"), true);
    assert.equal(canTransition("PARKED_AWAITING_HUMAN", "DONE"), true);
    assert.equal(canTransition("RUNNING", "PARKED_AWAITING_HUMAN"), false, "running work is never parked");
  });
  it("a parked task is closed by the doctor when a gate with its roadmap item has landed (CONSUMED)", async () => {
    sandbox();
    const a = await createRoadmapTask({ roadmap_item: "loop-fix-demo", title: "t", priority: 1, state: "READY" });
    await parkLoopTasksForClaude();
    const queue = await readClaudeQueue();
    assert.deepEqual(landedClaudeTasks(queue, [{ roadmap_item: "loop-fix-demo", status: "PENDING", pr_number: 5 }]), [], "a pending gate is not landed");
    const later = new Date(Date.now() + 60_000).toISOString();
    assert.deepEqual(await closeLandedClaudeTasks([{ roadmap_item: "loop-fix-demo", status: "CONSUMED", pr_number: 5, consumed_at: later }]), [{ roadmap_item: "loop-fix-demo", pr: 5 }]);
    assert.equal((await loadTaskLedger()).tasks.find((x) => x.task_id === a.task_id)!.state, "DONE");
    assert.deepEqual(await closeLandedClaudeTasks([{ roadmap_item: "loop-fix-demo", status: "CONSUMED", pr_number: 5, consumed_at: later }]), [], "closing twice does nothing");
  });

  it("a gate that landed BEFORE the task was parked (an earlier Cursor PR, a task the report card reopened) never closes it; one that landed after does", async () => {
    sandbox();
    const a = await createRoadmapTask({ roadmap_item: "loop-reopened-demo", title: "t", priority: 1, state: "READY" });
    await parkLoopTasksForClaude();
    const parkedAt = (await readClaudeQueue())[0].since!;
    const before = new Date(Date.parse(parkedAt) - 3_600_000).toISOString();
    const after = new Date(Date.parse(parkedAt) + 60_000).toISOString();
    assert.deepEqual(await closeLandedClaudeTasks([{ roadmap_item: "loop-reopened-demo", status: "CONSUMED", pr_number: 700, consumed_at: before }]), [], "an earlier landing does not count");
    assert.equal((await loadTaskLedger()).tasks.find((x) => x.task_id === a.task_id)!.state, "PARKED_AWAITING_HUMAN", "still parked, waiting for Claude Code");
    assert.deepEqual(await closeLandedClaudeTasks([{ roadmap_item: "loop-reopened-demo", status: "CONSUMED", pr_number: 700 }]), [], "a landed gate with no landing time never counts");
    assert.equal((await closeLandedClaudeTasks([{ roadmap_item: "loop-reopened-demo", status: "CONSUMED", pr_number: 701, consumed_at: after }])).length, 1, "a landing after parking closes it");
  });

  it("the queue file points Claude Code at the plan (Level 1) and says whether the plan file exists", async () => {
    const root = sandbox();
    await createRoadmapTask({ roadmap_item: "loop-planned-demo", title: "t", priority: 1, state: "READY" });
    await parkLoopTasksForClaude();
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "route-repo-"));
    made.push(repo);
    let q = await writeClaudeQueueFile(root, new Date(), repo);
    assert.deepEqual([q[0].plan, q[0].planReady], ["rick/plans/loop-planned-demo.md", false]);
    fs.mkdirSync(path.join(repo, "rick", "plans"), { recursive: true });
    fs.writeFileSync(path.join(repo, "rick", "plans", "loop-planned-demo.md"), "# plan");
    q = await writeClaudeQueueFile(root, new Date(), repo);
    assert.equal(q[0].planReady, true);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, "rick-loop-doctor", "for-claude-code.json"), "utf8")).queue[0].plan, "rick/plans/loop-planned-demo.md");
  });
});

import { BUCKET_PARK_MAX, tasksToParkForBucket } from "./claude-routing";
import { test } from "node:test";

test("a full Cursor bucket parks only the next few ready tasks for Claude, lowest priority number first, never flooding the queue", () => {
  const t = (id: string, priority: number, state = "READY") => ({ roadmap_item: id, title: id, state, blocked_reason: null, priority }) as never;
  const tasks = [t("c", 3), t("a", 1), t("b", 2), t("d", 4), t("running", 0, "RUNNING"), t("done", 0, "DONE")];
  assert.deepEqual(tasksToParkForBucket(tasks, 0).map((x: { roadmap_item: string }) => x.roadmap_item), ["a", "b", "c"]);
  assert.equal(BUCKET_PARK_MAX, 3);
  assert.deepEqual(tasksToParkForBucket(tasks, 2).map((x: { roadmap_item: string }) => x.roadmap_item), ["a"], "room for one more");
  assert.deepEqual(tasksToParkForBucket(tasks, 3), [], "the queue is already full");
});
