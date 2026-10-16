import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildWorkerLaunchPrompt } from "./worker-launch-prompt";
import { loadTaskLedger, reopenForQuality, saveTaskLedger } from "./task-state";
import type { RoadmapTask } from "./types";

const task = (over: Partial<RoadmapTask>): RoadmapTask => ({ schemaVersion: 1, kind: "roadmap_task_v1", task_id: "rt_q", roadmap_item: "income-x", title: "Make the product", state: "DONE", priority: 1, depends_on: [], blocked_reason: null, active_worker_job_id: null, gate_id: null, repair_cycles: 0, input_hash: null, assigned_permanent_ai_id: null, created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-01T00:00:00Z", finished_at: "2026-10-02T00:00:00Z", last_error: null, idempotency_key: null, ...over });

test("work below a C reopens the task with notes, counts the redo, and escalates when told to; superseded and unfinished tasks are untouched", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rc-ledger-"));
  const prev = process.env.RICK_ROADMAP_TASKS_PATH;
  process.env.RICK_ROADMAP_TASKS_PATH = path.join(dir, "ROADMAP_TASKS.json");
  try {
    const ledger = await loadTaskLedger();
    ledger.tasks = [task({}), task({ task_id: "rt_s", last_error: "SUPERSEDED" }), task({ task_id: "rt_r", state: "READY", finished_at: null })];
    await saveTaskLedger(ledger);
    const r = await reopenForQuality("rt_q", "QUALITY REDO, round 1 of 2: fix X.", "reopen");
    assert.equal(r!.state, "READY");
    assert.equal(r!.quality_redos, 1);
    assert.equal(r!.finished_at, null);
    assert.match(r!.title, /QUALITY REDO, round 1 of 2: fix X\.$/);
    // A second reopen replaces the notes instead of stacking them.
    await saveTaskLedger({ ...(await loadTaskLedger()), tasks: (await loadTaskLedger()).tasks.map((t) => (t.task_id === "rt_q" ? { ...t, state: "DONE" as const } : t)) });
    const r2 = await reopenForQuality("rt_q", "QUALITY REDO, round 2 of 2: fix Y.", "reopen");
    assert.equal(r2!.quality_redos, 2);
    assert.equal((r2!.title.match(/QUALITY REDO/g) || []).length, 1);
    await saveTaskLedger({ ...(await loadTaskLedger()), tasks: (await loadTaskLedger()).tasks.map((t) => (t.task_id === "rt_q" ? { ...t, state: "DONE" as const } : t)) });
    const e = await reopenForQuality("rt_q", "needs a person", "escalate");
    assert.equal(e!.state, "ESCALATED");
    assert.equal((await reopenForQuality("rt_s", "x", "reopen"))!.state, "DONE");
    assert.equal((await reopenForQuality("rt_r", "x", "reopen"))!.state, "READY");
  } finally {
    if (prev === undefined) delete process.env.RICK_ROADMAP_TASKS_PATH;
    else process.env.RICK_ROADMAP_TASKS_PATH = prev;
  }
});

test("every worker prompt carries the quality rule", () => {
  assert.match(buildWorkerLaunchPrompt({ title: "t", roadmap_item: "income-x", task_id: "rt_1" }), /Quality rule \(Michael, standing\): quality over speed/);
});
