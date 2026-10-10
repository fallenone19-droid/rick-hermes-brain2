import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  answerWorkingOn,
  buildWorkerStatus,
  displayState,
  formatElapsed,
  prUrl,
} from "../lib/worker-status.js";

const now = new Date("2026-10-10T23:40:00.000Z");

describe("worker status", () => {
  it("shows the running job, elapsed time, and the next three tasks", () => {
    const status = buildWorkerStatus(
      [
        {
          task_id: "rt_run",
          title: "Market analysis",
          roadmap_item: "income-audit-market-analysis",
          state: "RUNNING",
          priority: 16,
          active_worker_job_id: "wj_1120a4267fa2",
        },
        {
          task_id: "rt_a",
          title: "Survive reboots",
          roadmap_item: "rick-survive-reboots",
          state: "BLOCKED_DEPENDENCY",
          priority: 11,
        },
        {
          task_id: "rt_b",
          title: "Phone alerts",
          roadmap_item: "rick-phone-alerts",
          state: "READY",
          priority: 12,
        },
        {
          task_id: "rt_c",
          title: "Morning summary",
          roadmap_item: "rick-morning-summary",
          state: "READY",
          priority: 13,
        },
        {
          task_id: "rt_d",
          title: "Cost control",
          roadmap_item: "rick-cost-control",
          state: "READY",
          priority: 14,
        },
      ],
      [
        {
          worker_job_id: "wj_1120a4267fa2",
          task_id: "rt_run",
          roadmap_item: "income-audit-market-analysis",
          state: "RUNNING",
          started_at: "2026-10-10T23:10:00.000Z",
        },
      ],
      [],
      now,
    );
    assert.equal(status.active.taskName, "Market analysis");
    assert.equal(status.active.jobId, "wj_1120a4267fa2");
    assert.equal(status.active.elapsed, "30m");
    assert.equal(status.active.state, "running");
    assert.equal(status.active.prUrl, "");
    assert.deepEqual(
      status.queued.map((t) => t.title),
      ["Survive reboots", "Phone alerts", "Morning summary"],
    );
  });

  it("names a posted gate and links the pull request", () => {
    const gate = {
      gate_id: "dhg_b5abe5cf2a5e7735",
      roadmap_item: "income-audit-market-analysis",
      status: "PENDING",
      pr_number: 484,
    };
    const job = { state: "RUNNING", roadmap_item: "income-audit-market-analysis" };
    assert.equal(displayState(job, gate), "gate posted");
    assert.equal(prUrl(484), "https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/484");
    const status = buildWorkerStatus(
      [
        {
          task_id: "rt_run",
          title: "Market analysis",
          roadmap_item: "income-audit-market-analysis",
          state: "RUNNING",
          active_worker_job_id: "wj_1",
          priority: 1,
        },
      ],
      [
        {
          worker_job_id: "wj_1",
          task_id: "rt_run",
          roadmap_item: "income-audit-market-analysis",
          state: "RUNNING",
          started_at: "2026-10-10T22:00:00.000Z",
        },
      ],
      [gate],
      now,
    );
    assert.equal(status.active.state, "gate posted");
    assert.equal(status.active.prNumber, 484);
  });

  it("marks a failed job and answers the chat question from the same snapshot", () => {
    const status = buildWorkerStatus(
      [
        {
          task_id: "rt_f",
          title: "Backups",
          roadmap_item: "rick-backups",
          state: "RUNNING",
          active_worker_job_id: "wj_f",
          priority: 1,
        },
      ],
      [
        {
          worker_job_id: "wj_f",
          task_id: "rt_f",
          roadmap_item: "rick-backups",
          state: "FAILED_TERMINAL",
          started_at: "2026-10-10T23:00:00.000Z",
          result_metadata: { summary: "PR 481 opened" },
        },
      ],
      [],
      now,
    );
    assert.equal(status.active.state, "failed");
    assert.equal(formatElapsed("2026-10-10T21:10:00.000Z", now), "2h 30m");
    const answer = answerWorkingOn("what are you working on?", status);
    assert.match(answer, /Backups/);
    assert.match(answer, /wj_f/);
    assert.match(answer, /failed/);
    assert.equal(answerWorkingOn("what landed today", status), null);
  });
});
