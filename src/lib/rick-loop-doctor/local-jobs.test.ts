import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { LOCAL_AGENT_PREFIX, createLocalAgentWorkerAdapter } from "../rick-worker-orchestrator/adapters/local-agent-worker-adapter";
import type { LaunchRequest, WorkerJob } from "../rick-worker-orchestrator/types";
import { jobRunView, localJobPatch, runStatusAfterStop, stopRun } from "./local-jobs";

const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const NOON = new Date("2026-10-27T19:00:00Z");
const cursorJob = { worker_job_id: "wj_c", worker_agent_id: "bc-123", provider_run_id: "run-1" } as unknown as WorkerJob;

async function localJob(pid: number, result?: object) {
  const home = tmp("lj-home-");
  fs.writeFileSync(path.join(home, "RICK_LOCAL_WORKERS.json"), JSON.stringify({ enabled: true }));
  const real = tmp("lj-real-");
  fs.mkdirSync(path.join(real, "x"));
  const env = { HERMES_HOME: home, RICK_WORKER_LAUNCH_RECORDS_DIR: path.join(home, "launches"), RICK_LOOP_DOCTOR_REPO: real } as unknown as NodeJS.ProcessEnv;
  const adapter = createLocalAgentWorkerAdapter({
    env, now: () => NOON, paths: { root: real, tsx: path.join(real, "x", "a"), script: path.join(real, "x", "b") },
    spawnImpl: (() => ({ pid, unref() {} })) as never,
  });
  fs.writeFileSync(path.join(real, "x", "a"), ""); fs.writeFileSync(path.join(real, "x", "b"), "");
  const task = { task_id: "rt_1", roadmap_item: "demo-site-x", title: "demo-site: x" } as unknown as LaunchRequest["task"];
  const r = await adapter.launch({ task, prompt_text: "", idempotency_key: "k", worker_job_id: "wj_1" });
  assert.equal(r.ok, true, r.error_message ?? "");
  if (result) {
    const f = path.join(home, "rick-local-workers", "results", "wj_1.json");
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(result));
  }
  return { adapter, env, job: { worker_job_id: "wj_1", task_id: "rt_1", worker_agent_id: r.worker_agent_id, provider_run_id: r.provider_run_id } as unknown as WorkerJob, runId: r.provider_run_id! };
}

describe("the doctor's view of local jobs", () => {
  it("a Cursor job is read, stopped and re-read through Cursor, never the local lane", async () => {
    const calls: string[] = [];
    assert.deepEqual(await jobRunView(cursorJob, null, async () => { calls.push("view"); return { status: "RUNNING", prNumber: null, branch: "" }; }), { status: "RUNNING", prNumber: null, branch: "" });
    assert.equal(await stopRun("bc-123", "run-1", async () => { calls.push("stop"); return true; }), true);
    assert.equal(await runStatusAfterStop("bc-123", "run-1", async () => { calls.push("status"); return "FINISHED"; }), "FINISHED");
    assert.deepEqual(calls, ["view", "stop", "status"]);
  });
  it("a local job that opened a pull request is FINISHED with its number and branch, and Cursor is never asked", async () => {
    const l = await localJob(process.pid, { status: "PR_OPENED", reason: "ok", prNumber: 905, branch: "local/demo-site-x-1", escalated: false });
    process.env.RICK_WORKER_LAUNCH_RECORDS_DIR = l.env.RICK_WORKER_LAUNCH_RECORDS_DIR;
    const v = await jobRunView(l.job, l.adapter, async () => { throw new Error("Cursor must not be asked"); });
    assert.deepEqual(v, { status: "FINISHED", prNumber: 905, branch: "local/demo-site-x-1" });
  });
  it("a local job still running is RUNNING; one that failed is ERROR; with no local adapter there is no view", async () => {
    const run = await localJob(process.pid);
    process.env.RICK_WORKER_LAUNCH_RECORDS_DIR = run.env.RICK_WORKER_LAUNCH_RECORDS_DIR;
    assert.equal((await jobRunView(run.job, run.adapter, async () => null))?.status, "RUNNING");
    assert.equal(await jobRunView(run.job, null, async () => { throw new Error("no"); }), null);
    const bad = await localJob(process.pid, { status: "FAILED", reason: "x", escalated: false });
    process.env.RICK_WORKER_LAUNCH_RECORDS_DIR = bad.env.RICK_WORKER_LAUNCH_RECORDS_DIR;
    assert.equal((await jobRunView(bad.job, bad.adapter, async () => null))?.status, "ERROR");
  });
  it("Stop ends a local runner without calling Cursor, and the re-read says CANCELLED only once it is gone", async () => {
    const child = spawn("sleep", ["60"], { detached: true, stdio: "ignore" });
    child.unref();
    const l = await localJob(child.pid!);
    process.env.RICK_WORKER_LAUNCH_RECORDS_DIR = l.env.RICK_WORKER_LAUNCH_RECORDS_DIR;
    const agent = l.job.worker_agent_id!;
    assert.ok(agent.startsWith(LOCAL_AGENT_PREFIX));
    assert.equal(await runStatusAfterStop(agent, l.runId, async () => { throw new Error("Cursor must not be asked"); }), "RUNNING");
    assert.equal(await stopRun(agent, l.runId, async () => { throw new Error("Cursor must not be asked"); }), true);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(await runStatusAfterStop(agent, l.runId, async () => { throw new Error("Cursor must not be asked"); }), "CANCELLED");
    assert.equal(await stopRun(agent, null, async () => true), false, "no run id: nothing to end");
  });
  it("with no launch record the runner cannot be shown to be gone, so Stop is not confirmed", async () => {
    const l = await localJob(2147483646);
    process.env.RICK_WORKER_LAUNCH_RECORDS_DIR = path.join(tmp("lj-empty-"), "none");
    assert.equal(await stopRun(l.job.worker_agent_id!, l.runId, async () => true), false);
    assert.equal(await runStatusAfterStop(l.job.worker_agent_id!, l.runId, async () => "FINISHED"), null);
  });
  it("the job record gets the pull request and branch once seen, and the first-progress time only the first time", () => {
    const run = { status: "FINISHED", prNumber: 905, branch: "local/x" };
    assert.deepEqual(localJobPatch(run, null, "T1"), { result_metadata: { source: "local_agent", pr_number: 905, branch: "local/x" }, last_progress_at: "T1" });
    assert.deepEqual(localJobPatch(run, "T0", "T1"), { result_metadata: { source: "local_agent", pr_number: 905, branch: "local/x" } });
    assert.equal(localJobPatch({ status: "RUNNING", prNumber: null, branch: "" }, null, "T1"), null);
    assert.equal(localJobPatch(null, null, "T1"), null);
  });
});
