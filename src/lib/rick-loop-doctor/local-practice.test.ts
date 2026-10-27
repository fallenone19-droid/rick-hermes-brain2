import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { planDoctorPass, type DoctorJob } from "./decide";
import { LOCAL_PRACTICE_REDO_LIMIT, redoLimitFor, sendBackWithLimit } from "../rick-inspector/send-back";
import { createRoadmapTask, getTask } from "../rick-worker-orchestrator/task-state";

const now = new Date("2026-10-27T20:00:00.000Z");
const iso = (minAgo: number) => new Date(now.getTime() - minAgo * 60_000).toISOString();
const job = (o: Partial<DoctorJob> = {}): DoctorJob => ({ id: "j", taskId: "rt_j", roadmapItem: "j", startedAt: iso(200), createdAt: iso(200), deadlineAt: iso(1), doctorRetries: 0, runStatus: "RUNNING", prNumber: null, prAlreadyGated: false, ...o });
const base = { now, runnableTaskCount: 3, waitingGateCount: 0, launchesToday: 0, lastProgressAt: null, idleAlertOpen: false, heals: [] };
const failOf = (j: DoctorJob) => planDoctorPass({ ...base, jobs: [j] }).find((a) => a.kind === "fail_job") as { retry: boolean } | undefined;

test("an ordinary job is retried once and then skipped; a local practice job is always retried (never skipped, never escalated)", () => {
  assert.equal(failOf(job({ doctorRetries: 0 }))?.retry, true);
  assert.equal(failOf(job({ doctorRetries: 1 }))?.retry, false, "other lanes: the second failure is final");
  assert.equal(failOf(job({ doctorRetries: 5, localPractice: true }))?.retry, true, "a local practice job fails again tomorrow, for free");
  assert.equal(failOf(job({ doctorRetries: 1, localPractice: false }))?.retry, false);
});

test("a local practice task is sent back after an Inspector fail as often as it fails; others keep the limit", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "practice-"));
  try {
    assert.equal(redoLimitFor(home, true), LOCAL_PRACTICE_REDO_LIMIT);
    assert.ok(redoLimitFor(home, false) <= 2, "the normal limit is 1 or 2");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the doctor marks local-agent jobs as practice and sends local-routed tasks back without a limit", () => {
  const src = fs.readFileSync(path.join(__dirname, "../../../scripts/rick-loop-doctor.mts"), "utf8");
  assert.match(src, /localPractice: job\.worker_adapter === "local-agent",/);
  assert.match(src, /sendBackWithLimit\(inspectedTask\.task_id, notes, hermes, \{ localPractice: localRouting\(inspectedTask, hermes\) === "local" \}\)/);
});

test("sendBackWithLimit passes the local practice option through: such a task is sent back every time, another task escalates at its limit", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "practice-ledger-"));
  const saved = process.env.RICK_ROADMAP_TASKS_PATH;
  try {
    process.env.RICK_ROADMAP_TASKS_PATH = path.join(root, "ROADMAP_TASKS.json");
    const home = path.join(root, "hermes");
    fs.mkdirSync(home);
    const practice = await createRoadmapTask({ roadmap_item: "pilot-demo-site-x", title: "demo-site: x", priority: 10, state: "READY", idempotency_key: "p" });
    const normal = await createRoadmapTask({ roadmap_item: "income-websites", title: "Build the shop page", priority: 20, state: "READY", idempotency_key: "n" });
    for (let i = 0; i < 6; i++) {
      assert.equal((await sendBackWithLimit(practice.task_id, "fix the contrast", home, { localPractice: true })).escalated, false, `send-back ${i + 1}`);
    }
    assert.equal((await getTask(practice.task_id))?.state, "READY");
    let escalatedAt = 0;
    for (let i = 1; i <= 6 && !escalatedAt; i++) if ((await sendBackWithLimit(normal.task_id, "fix it", home)).escalated) escalatedAt = i;
    assert.ok(escalatedAt >= 2 && escalatedAt <= 3, `an ordinary task escalates after its 1 or 2 send-backs (got ${escalatedAt})`);
    assert.equal((await getTask(normal.task_id))?.state, "ESCALATED");
  } finally {
    if (saved === undefined) delete process.env.RICK_ROADMAP_TASKS_PATH;
    else process.env.RICK_ROADMAP_TASKS_PATH = saved;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the doctor still stops and confirms a local job, and only skips the urgent phone alert for it", () => {
  const src = fs.readFileSync(path.join(__dirname, "../../../scripts/rick-loop-doctor.mts"), "utf8");
  assert.match(src, /const isLocalJob = job\?\.worker_adapter === "local-agent";\n\s+if \(!action\.runEnded && job\?\.worker_agent_id\) \{\n\s+stopped = await stopAgent/);
  assert.match(src, /if \(!isLocalJob\) await phone\(env, "Rick alert"/);
  assert.match(src, /state: t\.state, localPractice: localRouting\(t, hermes\) === "local" \}\)\)/);
});
