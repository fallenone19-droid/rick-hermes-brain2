import assert from "node:assert/strict";
import test from "node:test";
import { heldPrNumber, tasksToCloseAfterLanding } from "./held-task-close";

const held = (id: string, pr: number) => ({ task_id: id, roadmap_item: `item-${id}`, state: "ESCALATED", last_error: `Pull request ${pr} finished but the Supervisor did not approve it; Michael decides.` });

test("the pull request number is read from the parked task's reason", () => {
  assert.equal(heldPrNumber("Pull request 591 finished but the Supervisor did not approve it; Michael decides."), 591);
  assert.equal(heldPrNumber("PR 584 is gated (dhg_x); waiting for Michael. Do not retry."), null);
  assert.equal(heldPrNumber("Pull request 584 is gated (dhg_x); waiting for Michael."), 584);
  assert.equal(heldPrNumber("REBASE_CONFLICT"), null);
  assert.equal(heldPrNumber(null), null);
});

test("only a parked task whose pull request landed is closed", () => {
  const tasks = [held("a", 591), held("b", 592), { ...held("c", 593), state: "DONE" }, { task_id: "d", state: "ESCALATED", last_error: "STALL_DRILL_RECOVERED" }, { task_id: "e", state: "READY", last_error: "Pull request 591 finished" }];
  const gates = [{ pr_number: 591, status: "CONSUMED" }, { pr_number: 592, status: "PENDING" }, { pr_number: 593, status: "CONSUMED" }];
  assert.deepEqual(tasksToCloseAfterLanding(tasks, gates), [{ task_id: "a", roadmap_item: "item-a", pr: 591 }]);
  assert.deepEqual(tasksToCloseAfterLanding(tasks, []), []);
});
