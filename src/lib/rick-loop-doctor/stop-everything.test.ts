/**
 * Michael's STOP button (RICK_KILL_SWITCH.json, the file the Command Center and the phone write): running workers are ended, nothing new starts, is gated, inspected, planned or landed.
 * The pause switch (RICK_PAUSE.json) is the gentle one: running jobs finish. These tests cover the planner and the REAL doctor pass.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { planDoctorPass, type DoctorJob } from "./decide";
import { createRoadmapTask, getTask, transitionTask } from "../rick-worker-orchestrator/task-state";
import { createWorkerJob, loadWorkerJob, updateWorkerJob } from "../rick-worker-orchestrator/worker-job-store";
import { addAwaiting, readAwaiting } from "./awaiting-inspection";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const NOW = new Date("2026-10-20T18:00:00.000Z");
const job = (over: Partial<DoctorJob> = {}): DoctorJob => ({ id: "j1", taskId: "t1", roadmapItem: "item-a", startedAt: NOW.toISOString(), createdAt: NOW.toISOString(), doctorRetries: 0, runStatus: "RUNNING", prNumber: null, prAlreadyGated: false, deadlineAt: new Date(NOW.getTime() + 3_600_000).toISOString(), ...over });
const base = { now: NOW, runnableTaskCount: 3, waitingGateCount: 0, launchesToday: 0, lastProgressAt: null, idleAlertOpen: false, heals: [] as Array<{ key: string; line: string }> };

test("STOP plans only: end every running job, no launch, no gate, no heal; a finished run is left alone; the pause switch alone still lets running jobs finish", () => {
  const stopped = planDoctorPass({ ...base, stopped: true, jobs: [job(), job({ id: "j2", taskId: "t2", roadmapItem: "item-b", runStatus: "FINISHED", prNumber: 77 }), job({ id: "j3", taskId: "t3", roadmapItem: "item-c", neverBound: true, runStatus: "UNKNOWN" })], refresh: [{ gate_id: "g", pr_number: 5, branch: "b", status: "STALE", stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN", created_at: NOW.toISOString() }], heals: [{ key: "k", line: "heal" }] });
  assert.deepEqual(stopped.map((a) => a.kind), ["stop_job", "stop_job", "no_launch"]);
  assert.deepEqual(stopped.filter((a) => a.kind === "stop_job").map((a) => (a as { jobId: string }).jobId), ["j1", "j3"], "the finished run (j2) is not ended and not gated");
  assert.equal((stopped[1] as { runEnded: boolean }).runEnded, true, "a launch that never got an agent has nothing to stop");
  assert.match((stopped[2] as { reason: string }).reason, /stopped/i);
  const none = planDoctorPass({ ...base, stopped: true, runnableTaskCount: 0, jobs: [] });
  assert.deepEqual(none, [], "stopped with nothing running and nothing waiting: nothing at all (no plan, no idle alert)");
  const normal = planDoctorPass({ ...base, jobs: [job({ id: "j2", runStatus: "FINISHED", prNumber: 77 })] });
  assert.ok(normal.some((a) => a.kind === "publish_gate"), "control: without STOP the finished pull request is gated");
  const paused = planDoctorPass({ ...base, pausedReason: "a pause", jobs: [job()] });
  assert.ok(!paused.some((a) => a.kind === "stop_job" || a.kind === "fail_job"), "control: the pause switch alone ends nothing");
});

// ---- the real doctor pass ----
const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "stop-pass-"));
  const origin = path.join(root, "origin");
  const repo = path.join(root, "repo");
  fs.mkdirSync(origin);
  git(origin, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(origin, "a.txt"), "base\n");
  git(origin, "add", ".");
  git(origin, "commit", "-q", "-m", "base");
  git(root, "clone", "-q", origin, repo);
  const hermes = path.join(root, "hermes");
  const dir = path.join(hermes, "rick-loop-doctor");
  fs.mkdirSync(dir, { recursive: true });
  const at = new Date().toISOString();
  const put = (file: string, body: unknown) => fs.writeFileSync(file, JSON.stringify(body));
  // the doctor's once-a-week and once-a-day steps are marked as just done, so the pass makes no outside call
  put(path.join(dir, "cursor-models.json"), { at, ok: true, count: 0, invalid: [], ids: [] });
  put(path.join(dir, "hidden-tasks-last.json"), { at, ok: true });
  put(path.join(dir, "hidden-launcher-selftest.json"), { at, attemptAt: at, ok: true });
  put(path.join(dir, "supply-chain-last.json"), { at, attemptAt: at, ok: true, checked: 0, findings: 0, needAction: 0, queued: 0 });
  put(path.join(dir, "drill-last.json"), { at, id: 1, name: "seeded", pass: true, failed: [] });
  put(path.join(hermes, "RICK_POLICY_WATCH.json"), { enabled: false });
  put(path.join(hermes, "RICK_NIGHTLY.json"), { enabled: false });
  put(path.join(hermes, "RICK_SUPERVISOR_SHADOW.json"), { enabled: false });
  const calls = path.join(root, "forge-calls.txt");
  const forge = path.join(root, "forge.sh");
  fs.writeFileSync(forge, `#!/bin/sh\necho "$@" >> '${calls}'\nif [ "$1 $2" = "pr list" ]; then echo "#9071  open  x  claude/stale"; fi\nexit 0\n`, { mode: 0o755 });
  const ledgerEnv = { RICK_ROADMAP_TASKS_PATH: path.join(root, "tasks.json"), RICK_WORKER_JOBS_DIR: path.join(root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(root, "events"), RICK_WORKER_WAKE_TRIGGER: "0", RICK_CONTROLLER_WAKE_INBOX: path.join(root, "wake"), RICK_CONTROLLER_WAKE_INBOX_EXCLUSIVE: "1", HERMES_HOME: hermes, RICK_WORKER_RESULTS_DIR: path.join(root, "results"), RICK_WORKER_RUN_LOG_DIR: path.join(root, "run-log"), RICK_WORKER_LAUNCH_RECORDS_DIR: path.join(root, "launches") };
  const env = { HOME: root, PATH: "/usr/bin:/bin", RICK_LOOP_DOCTOR_REPO: repo, RICK_ORIGIN_CLI: forge, RICK_DISCORD_HUMAN_GATE_DIR: path.join(root, "gates"), RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE: "1", ...ledgerEnv } as unknown as NodeJS.ProcessEnv;
  return { root, hermes, calls, env, ledgerEnv, gates: path.join(root, "gates") };
}

async function seed(sb: ReturnType<typeof sandbox>) {
  const keep = Object.fromEntries(Object.keys(sb.ledgerEnv).map((k) => [k, process.env[k]]));
  Object.assign(process.env, sb.ledgerEnv);
  try {
    const running = await createRoadmapTask({ roadmap_item: "item-running", title: "a running task", priority: 5, state: "READY" });
    await transitionTask(running.task_id, "RUNNING", {});
    const j = await createWorkerJob({ task_id: running.task_id, roadmap_item: "item-running", worker_adapter: "a", worker_provider: "p", idempotency_key: "stop-test-1" });
    const started = new Date().toISOString();
    await updateWorkerJob(j.worker_job_id, { state: "RUNNING", started_at: started, deadline_at: new Date(Date.now() + 3_600_000).toISOString() });
    await createRoadmapTask({ roadmap_item: "item-waiting", title: "a ready task", priority: 6, state: "READY" });
    return { taskId: running.task_id, jobId: j.worker_job_id };
  } finally {
    for (const [k, v] of Object.entries(keep)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  }
}

const runPass = (sb: ReturnType<typeof sandbox>): Promise<void> =>
  new Promise((resolve) => {
    const child = spawn(path.join(REPO_ROOT, "node_modules", ".bin", "tsx"), ["--tsconfig", path.join(REPO_ROOT, "tsconfig.json"), path.join(REPO_ROOT, "scripts", "rick-loop-doctor.mts")], { cwd: sb.root, env: sb.env, stdio: "ignore" });
    const timer = setTimeout(() => child.kill("SIGKILL"), 170_000);
    child.on("close", () => { clearTimeout(timer); resolve(); });
  });
const lines = (sb: ReturnType<typeof sandbox>): string[] => fs.readFileSync(path.join(sb.hermes, "rick-loop-doctor", "LOG.txt"), "utf8").split("\n").filter(Boolean);
const count = (sb: ReturnType<typeof sandbox>, re: RegExp) => lines(sb).filter((l) => re.test(l)).length;

test("THE REAL DOCTOR PASS: with STOP on, the running job is ended and its task goes back to READY (no failure counted), nothing launches or lands, one line says so; after Start the pass works as before", { timeout: 900_000 }, async () => {
  const sb = sandbox();
  try {
    const ids = await seed(sb);
    fs.writeFileSync(path.join(sb.hermes, "RICK_KILL_SWITCH.json"), `${JSON.stringify({ enabled: true, updatedAt: "2026-10-20T17:55:00.000Z" })}\n`);
    await runPass(sb);
    const keep = Object.fromEntries(Object.keys(sb.ledgerEnv).map((k) => [k, process.env[k]]));
    Object.assign(process.env, sb.ledgerEnv);
    try {
      const j = await loadWorkerJob(ids.jobId);
      assert.equal(j?.state, "CANCELLED", "the running job was ended");
      assert.equal((j?.failure_metadata as { source?: string } | null)?.source, "stop_button");
      const t = await getTask(ids.taskId);
      assert.equal(t?.state, "READY", "its task is back in the queue, not failed");
      assert.equal(t?.active_worker_job_id ?? null, null);
    } finally {
      for (const [k, v] of Object.entries(keep)) v === undefined ? delete process.env[k] : (process.env[k] = v);
    }
    assert.equal(count(sb, /^\S+ Rick is stopped \(Michael pressed Stop\): running workers/), 1, "said once");
    assert.equal(count(sb, /item-running was ended by the Stop button/), 1);
    assert.equal(count(sb, /Launched the next task|Started a worker|launch_next/i), 0, "nothing launched");
    assert.equal(count(sb, /Checked for APPROVED gates/), 0, "landing is skipped while stopped");
    await runPass(sb);
    assert.equal(count(sb, /^\S+ Rick is stopped \(Michael pressed Stop\): running workers/), 1, "not said again by the next pass");
    assert.ok(!fs.existsSync(sb.calls) || !fs.readFileSync(sb.calls, "utf8").split("\n").some((l) => /^pr (create|ready|close)/.test(l)), "no pull request was touched");
    // Start again
    fs.writeFileSync(path.join(sb.hermes, "RICK_KILL_SWITCH.json"), `${JSON.stringify({ enabled: false, updatedAt: "2026-10-20T18:30:00.000Z" })}\n`);
    await runPass(sb);
    assert.ok(count(sb, /Checked for APPROVED gates/) >= 1, "after Start the landing step runs again");
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

const inLedger = async <T>(sb: ReturnType<typeof sandbox>, fn: () => Promise<T>): Promise<T> => {
  const keep = Object.fromEntries(Object.keys(sb.ledgerEnv).map((k) => [k, process.env[k]]));
  Object.assign(process.env, sb.ledgerEnv);
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(keep)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  }
};

test("THE REAL DOCTOR PASS: a pull request waiting for the Inspector is not sent for checking or approval while STOP is on (it stays on the list and is tried after Start)", { timeout: 900_000 }, async () => {
  const sb = sandbox();
  try {
    await inLedger(sb, async () => {
      const t = await createRoadmapTask({ roadmap_item: "item-waiting-pr", title: "waiting for the Inspector", priority: 4, state: "READY" });
      await transitionTask(t.task_id, "RUNNING", {});
      await transitionTask(t.task_id, "AWAITING_INSPECTION", {});
      addAwaiting(sb.hermes, { pr: 9091, branch: "claude/waiting-pr", roadmapItem: "item-waiting-pr", taskId: t.task_id, jobId: "job-waiting" });
    });
    fs.writeFileSync(path.join(sb.hermes, "RICK_KILL_SWITCH.json"), `${JSON.stringify({ enabled: true, updatedAt: "2026-10-20T17:55:00.000Z" })}\n`);
    await runPass(sb);
    assert.equal(count(sb, /9091/), 0, "no line about the waiting pull request: nothing was sent for checking");
    assert.ok(!fs.existsSync(sb.gates) || fs.readdirSync(sb.gates).length === 0, "no gate was written");
    assert.deepEqual(readAwaiting(sb.hermes).map((e) => e.pr), [9091], "it stays on the waiting list");
    fs.writeFileSync(path.join(sb.hermes, "RICK_KILL_SWITCH.json"), `${JSON.stringify({ enabled: false, updatedAt: "2026-10-20T18:30:00.000Z" })}\n`);
    await runPass(sb);
    assert.ok(count(sb, /9091|item-waiting-pr/) >= 1, "control: after Start the waiting pull request is tried again");
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test("THE REAL DOCTOR PASS: a Cursor agent that cannot be shown to stop keeps its job running for two passes, then the job is closed and its task is NOT put back in the queue (no double spend)", { timeout: 900_000 }, async () => {
  const sb = sandbox(); // no Cursor key: the stop request is refused and the run status cannot be read
  try {
    const ids = await inLedger(sb, async () => {
      const t = await createRoadmapTask({ roadmap_item: "item-agent", title: "a task with a Cursor agent", priority: 5, state: "READY" });
      await transitionTask(t.task_id, "RUNNING", {});
      const j = await createWorkerJob({ task_id: t.task_id, roadmap_item: "item-agent", worker_adapter: "cursor-cloud", worker_provider: "cursor", idempotency_key: "stop-test-agent" });
      await updateWorkerJob(j.worker_job_id, { state: "RUNNING", started_at: new Date().toISOString(), deadline_at: new Date(Date.now() + 3_600_000).toISOString(), worker_agent_id: "bc-stop-test", provider_run_id: "run-stop-test" });
      return { taskId: t.task_id, jobId: j.worker_job_id };
    });
    fs.writeFileSync(path.join(sb.hermes, "RICK_KILL_SWITCH.json"), `${JSON.stringify({ enabled: true, updatedAt: "2026-10-20T17:55:00.000Z" })}\n`);
    await runPass(sb);
    await inLedger(sb, async () => {
      assert.equal((await loadWorkerJob(ids.jobId))?.state, "RUNNING", "not confirmed stopped: the job is not closed on the first pass");
      assert.equal((await getTask(ids.taskId))?.state, "RUNNING");
    });
    assert.equal(count(sb, /item-agent: Stop was pressed but its Cursor agent is not confirmed stopped yet/), 1);
    await runPass(sb);
    await runPass(sb);
    await inLedger(sb, async () => {
      const j = await loadWorkerJob(ids.jobId);
      assert.equal(j?.state, "CANCELLED");
      assert.equal((j?.failure_metadata as { agent_confirmed_stopped?: boolean } | null)?.agent_confirmed_stopped, false);
      assert.equal((await getTask(ids.taskId))?.state, "ESCALATED", "the task is parked for Michael, not READY");
    });
    assert.equal(count(sb, /item-agent: .*NOT put back in the queue/), 1);
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});
