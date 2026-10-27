import assert from "node:assert/strict";
import { test } from "node:test";
import { planStaleFailedJobs } from "./stale-failed-jobs";

const now = new Date("2026-10-16T20:00:00.000Z");
const job = (id: string, task: string, item: string, hoursAgo: number, state = "FAILED_RETRYABLE") => ({
  worker_job_id: id,
  task_id: task,
  roadmap_item: item,
  state,
  created_at: new Date(now.getTime() - (hoursAgo + 0.5) * 3600000).toISOString(),
  updated_at: new Date(now.getTime() - hoursAgo * 3600000).toISOString(),
});
const plan = (jobs: ReturnType<typeof job>[], tasks: Array<{ task_id: string; roadmap_item: string; state: string; localPractice?: boolean }>, landed: string[] = []) =>
  planStaleFailedJobs({ jobs, tasks, landedItems: new Set(landed), now });

test("recent failures are left to the scheduler", () => {
  assert.deepEqual(plan([job("wj_1", "rt_1", "a", 0.5)], [{ task_id: "rt_1", roadmap_item: "a", state: "FAILED_RETRYABLE" }]), []);
});

test("an old failure on a task still failing is relaunched, and the old record is closed", () => {
  const a = plan([job("wj_1", "rt_1", "a", 14)], [{ task_id: "rt_1", roadmap_item: "a", state: "FAILED_RETRYABLE" }]);
  assert.deepEqual(a.map((x) => x.kind), ["relaunch_task", "close_job"]);
});

test("work that already landed marks the task done and closes the record", () => {
  const a = plan([job("wj_1", "rt_1", "a", 14)], [{ task_id: "rt_1", roadmap_item: "a", state: "FAILED_RETRYABLE" }], ["a"]);
  assert.deepEqual(a.map((x) => x.kind), ["mark_task_landed", "close_job"]);
});

test("a done or escalated task just has its stale record closed", () => {
  const a = plan([job("wj_1", "rt_1", "a", 20), job("wj_2", "rt_2", "b", 20)], [
    { task_id: "rt_1", roadmap_item: "a", state: "DONE" },
    { task_id: "rt_2", roadmap_item: "b", state: "ESCALATED" },
  ]);
  assert.deepEqual(a.map((x) => x.kind), ["close_job", "close_job"]);
});

test("a newer attempt makes the old record redundant, and three failures escalate instead of relaunching", () => {
  const tasks = [{ task_id: "rt_1", roadmap_item: "a", state: "FAILED_RETRYABLE" }];
  const old = job("wj_1", "rt_1", "a", 20);
  const newer = job("wj_2", "rt_1", "a", 1, "RUNNING");
  assert.deepEqual(plan([old, newer], tasks).map((x) => x.kind), ["close_job"]);
  const three = [job("wj_1", "rt_1", "a", 30), job("wj_2", "rt_1", "a", 20), job("wj_3", "rt_1", "a", 10)];
  const a = plan(three, tasks);
  assert.ok(a.some((x) => x.kind === "escalate_task"));
  assert.ok(!a.some((x) => x.kind === "relaunch_task"));
});

test("one pass does at most five things", () => {
  const jobs = Array.from({ length: 9 }, (_, i) => job(`wj_${i}`, `rt_${i}`, `i${i}`, 20));
  const tasks = jobs.map((j) => ({ task_id: j.task_id, roadmap_item: j.roadmap_item, state: "DONE" }));
  assert.equal(plan(jobs, tasks).length, 5);
});

test("a task failed three times is escalated to a person, but a local practice task is relaunched however often it failed", () => {
  const three = [job("wj_1", "rt_1", "a", 30), job("wj_2", "rt_1", "a", 20), job("wj_3", "rt_1", "a", 14)];
  const other = plan(three, [{ task_id: "rt_1", roadmap_item: "a", state: "FAILED_RETRYABLE" }]);
  assert.ok(other.some((x) => x.kind === "escalate_task"), "control: any other task is escalated");
  const practice = plan(three, [{ task_id: "rt_1", roadmap_item: "a", state: "FAILED_RETRYABLE", localPractice: true }]);
  assert.ok(!practice.some((x) => x.kind === "escalate_task"));
  assert.ok(practice.some((x) => x.kind === "relaunch_task"));
});
