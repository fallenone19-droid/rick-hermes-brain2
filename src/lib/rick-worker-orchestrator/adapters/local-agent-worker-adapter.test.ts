import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { appendEscalation, appendJobLog, readJobLog, releaseLock, takeLock } from "@/lib/rick-local-worker/joblog";
import { clearWorkerAdaptersForTests, registerWorkerAdapter, selectCompatibleAdapter } from "../worker-adapter";
import type { LaunchRequest, WorkerJob } from "../types";
import { LOCAL_AGENT_PREFIX, createLocalAgentWorkerAdapter, isLocalAgentId, localModelLabel, originCliEnv, localRouting, localRunForDoctor, localRunStatus, readRunnerOutcome, stopLocalRun } from "./local-agent-worker-adapter";

const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));
// 2026-10-27 15:00 New York: inside the local lane's open window
const NOON = new Date("2026-10-27T19:00:00Z");
const TASK = { task_id: "rt_1", roadmap_item: "demo-site-bakery", title: "demo-site: build a one page bakery site" } as unknown as LaunchRequest["task"];
const other = (o: { roadmap_item: string; title: string }) => ({ ...(TASK as unknown as object), ...o }) as unknown as LaunchRequest["task"];

function env(over: Record<string, unknown> | null = { enabled: true }) {
  const home = tmp("la-home-");
  if (over) fs.writeFileSync(path.join(home, "RICK_LOCAL_WORKERS.json"), JSON.stringify(over));
  process.env.RICK_WORKER_LAUNCH_RECORDS_DIR = path.join(home, "launches");
  return { home, e: { HERMES_HOME: home } as unknown as NodeJS.ProcessEnv };
}
const fakeRunner = () => { const d = tmp("la-runner-"); const f = (n: string) => { fs.writeFileSync(path.join(d, n), ""); return path.join(d, n); }; return { root: d, tsx: f("cli.mjs"), script: f("run.mts") }; };
const req = (task = TASK, extra: Partial<LaunchRequest> = {}): LaunchRequest => ({ task, prompt_text: "Cursor-style prompt that tells it to open a PR", idempotency_key: "k", worker_job_id: "wj_1", ...extra });
const job = (runId: string | null): WorkerJob => ({ worker_job_id: "wj_1", task_id: "rt_1", worker_agent_id: `${LOCAL_AGENT_PREFIX}rt_1`, provider_run_id: runId } as never);

describe("who may take a task", () => {
  it("nothing is local until the settings file says enabled", () => {
    for (const over of [null, {}, { enabled: false }]) {
      const { e } = env(over);
      assert.equal(createLocalAgentWorkerAdapter({ env: e, now: () => NOON }).canHandle(req()), false, JSON.stringify(over));
    }
  });
  it("an enabled lane takes only tagged tasks, and never loop, security or core work, tagged or not", () => {
    const { e } = env();
    const a = createLocalAgentWorkerAdapter({ env: e, now: () => NOON });
    assert.equal(a.canHandle(req()), true);
    assert.equal(a.canHandle(req(other({ roadmap_item: "income-websites", title: "Build the shop page" }))), false, "not tagged");
    assert.equal(a.canHandle(req(other({ roadmap_item: "loop-demo-site-fix", title: "demo-site fix" }))), false, "loop work");
    assert.equal(a.canHandle(req(other({ roadmap_item: "rick-sec-demo-site", title: "demo-site check" }))), false, "security work");
  });
  it("Stop, the night window and a hand-off to Claude Code all close the lane", () => {
    const { home, e } = env({ enabled: true, escalateAfter: 2 });
    const a = createLocalAgentWorkerAdapter({ env: e, now: () => NOON });
    assert.equal(a.canHandle(req()), true);
    assert.equal(createLocalAgentWorkerAdapter({ env: e, now: () => new Date("2026-10-27T03:00:00Z") }).canHandle(req()), false, "11 PM: the data factory has the GPU");
    fs.writeFileSync(path.join(home, "RICK_PAUSE.json"), JSON.stringify({ paused: true }));
    assert.equal(a.canHandle(req()), false, "paused");
    fs.rmSync(path.join(home, "RICK_PAUSE.json"));
    appendEscalation(home, { taskId: "rt_1", roadmapItem: "demo-site-bakery", title: "t", at: NOON.toISOString(), failures: 2, reason: "x" } as never);
    appendJobLog(home, { jobId: "a", taskId: "rt_1", startedAt: NOON.toISOString(), status: "FAILED" } as never);
    appendJobLog(home, { jobId: "b", taskId: "rt_1", startedAt: NOON.toISOString(), status: "FAILED" } as never);
    assert.equal(a.canHandle(req()), false, "two failures in a row");
  });
  it("taskReadiness: a task with 3 attempts today waits (others do not), and so does everything while the lane has had half of the GPU", () => {
    const { home, e } = env({ enabled: true });
    const a = createLocalAgentWorkerAdapter({ env: e, now: () => NOON });
    const t = (id: string) => ({ task_id: id, roadmap_item: "demo-site-x", title: "demo-site: x" });
    assert.deepEqual(a.taskReadiness!(t("rt_1")), { ok: true });
    for (let i = 0; i < 3; i++) appendJobLog(home, { jobId: `a${i}`, taskId: "rt_1", startedAt: `2026-10-27T1${i}:00:00Z`, at: `2026-10-27T1${i}:05:00Z`, status: "FAILED" } as never);
    assert.deepEqual(a.taskReadiness!(t("rt_1")), { ok: false, reason: "TASK_ATTEMPTS_TODAY" });
    assert.deepEqual(a.taskReadiness!(t("rt_2")), { ok: true }, "another task is free");
    appendJobLog(home, { jobId: "long", taskId: "rt_3", startedAt: "2026-10-27T17:00:00Z", at: "2026-10-27T18:30:00Z", status: "PR_OPENED" } as never);
    assert.deepEqual(a.taskReadiness!(t("rt_2")), { ok: false, reason: "GPU_SHARE" }, "90 of the last 120 minutes");
  });
  it("a RUNNING row whose runner died (restart) no longer holds the lane at GPU_SHARE for ever; a job with a live lock still does", () => {
    const { home, e } = env({ enabled: true });
    const a = createLocalAgentWorkerAdapter({ env: e, now: () => NOON });
    const t = { task_id: "rt_2", roadmap_item: "demo-site-x", title: "demo-site: x" };
    appendJobLog(home, { jobId: "orphan", taskId: "rt_9", startedAt: "2026-10-27T10:00:00Z", status: "RUNNING" } as never);
    assert.deepEqual(a.taskReadiness!(t), { ok: true }, "the dead job was closed, so it is not counted as busy");
    const rows = readJobLog(home).filter((r) => r.jobId === "orphan");
    assert.equal(rows.at(-1)!.status, "WAITING");
    appendJobLog(home, { jobId: "alive", taskId: "rt_8", startedAt: "2026-10-27T16:00:00Z", status: "RUNNING" } as never);
    assert.equal(takeLock(home, "alive"), true);
    try {
      assert.deepEqual(a.taskReadiness!(t), { ok: false, reason: "GPU_SHARE" }, "a job that holds a live lock really is using the GPU");
      assert.equal(readJobLog(home).filter((r) => r.jobId === "alive").at(-1)!.status, "RUNNING");
    } finally {
      releaseLock(home);
    }
  });
  it("is chosen by the task, never by fallback", async () => {
    const { e } = env();
    clearWorkerAdaptersForTests();
    registerWorkerAdapter(createLocalAgentWorkerAdapter({ env: e, now: () => NOON }));
    assert.equal(await selectCompatibleAdapter(req(), []), null, "no preferred list names it: not a fallback");
    assert.equal((await selectCompatibleAdapter(req(), ["local-agent"]))?.id, "local-agent");
    clearWorkerAdaptersForTests();
  });
  it("routing: local for a tagged task, Claude Code once the lane gave up, nothing for the rest", () => {
    const { home } = env();
    const t = { task_id: "rt_1", roadmap_item: "demo-site-bakery", title: "demo-site" };
    assert.equal(localRouting(t, home), "local");
    assert.equal(localRouting({ ...t, roadmap_item: "other", title: "other" }, home), null);
    assert.equal(localRouting({ ...t, roadmap_item: "loop-demo-site" }, home), null);
    assert.equal(localRouting(t, ""), null);
    appendEscalation(home, { taskId: "rt_1", roadmapItem: "x", title: "t", at: NOON.toISOString(), failures: 2, reason: "x" } as never);
    assert.equal(localRouting(t, home), "claude");
    const off = env(null);
    assert.equal(localRouting(t, off.home), null);
  });
});

describe("launching and watching", () => {
  function fakeSpawn(pid = 4242) {
    const calls: Array<{ cmd: string; argv: string[]; opts: Record<string, unknown> }> = [];
    const impl = ((cmd: string, argv: string[], opts: Record<string, unknown>) => { calls.push({ cmd, argv, opts }); return { pid, unref() {} }; }) as unknown as typeof spawn;
    return { calls, impl };
  }
  it("starts the runner with the task text only, the settings folder and the job id; the agent gets no launch prompt", async () => {
    const { home, e } = env();
    const sp = fakeSpawn();
    const a = createLocalAgentWorkerAdapter({ env: e, now: () => NOON, spawnImpl: sp.impl, paths: fakeRunner() });
    const r = await a.launch(req());
    assert.equal(r.ok, true, r.error_message ?? "");
    assert.ok(isLocalAgentId(r.worker_agent_id));
    const argv = sp.calls[0]!.argv;
    assert.equal(argv[argv.indexOf("--job-id") + 1], "wj_1");
    assert.equal(argv[argv.indexOf("--hermes") + 1], home);
    assert.equal(argv[argv.indexOf("--title") + 1], TASK.title);
    assert.ok(!argv.join(" ").includes("Cursor-style prompt"), "the launch prompt is not passed on");
    assert.equal(sp.calls[0]!.opts.shell, false);
    assert.equal(sp.calls[0]!.opts.detached, true);
  });
  it("starts the runner from the real checkout named by RICK_LOOP_DOCTOR_REPO, not from the doctor's throwaway copy, and fails closed when the runner is not there", async () => {
    const { e } = env();
    const real = fakeRunner();
    const sp = fakeSpawn();
    e.RICK_LOOP_DOCTOR_REPO = real.root;
    fs.mkdirSync(path.join(real.root, "node_modules", "tsx", "dist"), { recursive: true });
    fs.mkdirSync(path.join(real.root, "scripts"), { recursive: true });
    fs.writeFileSync(path.join(real.root, "node_modules", "tsx", "dist", "cli.mjs"), "");
    fs.writeFileSync(path.join(real.root, "scripts", "rick-local-worker-run.mts"), "");
    const a = createLocalAgentWorkerAdapter({ env: e, now: () => NOON, spawnImpl: sp.impl });
    assert.equal((await a.launch(req())).ok, true);
    const argv = sp.calls[0]!.argv;
    assert.equal(argv[argv.indexOf("--repo") + 1], real.root);
    assert.equal(sp.calls[0]!.opts.cwd, real.root);
    fs.rmSync(path.join(real.root, "scripts", "rick-local-worker-run.mts"));
    const r2 = await createLocalAgentWorkerAdapter({ env: e, now: () => NOON, spawnImpl: sp.impl }).launch(req(TASK, { worker_job_id: "wj_2" }));
    assert.equal(r2.error_type, "LOCAL_AGENT_RUNNER_MISSING");
    assert.equal(sp.calls.length, 1);
  });
  it("keeps its launch record in the Hermes folder, not in the doctor's throwaway copy, and tells the runner where the origin tool is", async () => {
    const { home, e } = env();
    delete process.env.RICK_WORKER_LAUNCH_RECORDS_DIR;
    const bin = path.join(home, ".local", "bin");
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, "origin"), "");
    e.HOME = home;
    const sp = fakeSpawn();
    const r = await createLocalAgentWorkerAdapter({ env: e, now: () => NOON, spawnImpl: sp.impl, paths: fakeRunner() }).launch(req());
    assert.equal(r.ok, true, r.error_message ?? "");
    assert.ok(fs.existsSync(path.join(home, "rick-local-workers", "launches", `${r.provider_run_id}.json`)), "the record is in the Hermes folder");
    assert.equal(await localRunStatus(r.provider_run_id!, e), "CANCELLED", "a later pass finds the record (the fake runner pid 4242 is not alive here)");
    assert.equal((sp.calls[0]!.opts.env as Record<string, string>).RICK_ORIGIN_CLI, path.join(bin, "origin"));
    assert.deepEqual(originCliEnv({ ...e, RICK_ORIGIN_CLI: "/x/origin" }), {}, "a caller's own choice is kept");
    assert.deepEqual(originCliEnv({ HOME: path.join(home, "nowhere") } as unknown as NodeJS.ProcessEnv), {}, "no tool, nothing invented");
  });
  it("says it is not ready when the model server does not answer or lacks the model, and ready when it lists it", async () => {
    const { e } = env();
    const reply = (ok: boolean, models: string[]) => (async () => ({ ok, status: ok ? 200 : 503, json: async () => ({ models: models.map((name) => ({ name })) }) })) as unknown as typeof fetch;
    const mk = (f: typeof fetch) => createLocalAgentWorkerAdapter({ env: e, now: () => NOON, fetchImpl: f }).readiness!(req());
    assert.deepEqual(await mk(reply(true, ["gpt-oss-20b-q:latest"])), { ok: true });
    assert.equal((await mk(reply(true, ["other:latest"]))).ok, false);
    assert.equal((await mk(reply(false, []))).ok, false);
    const down = await mk((async () => { throw new Error("ECONNREFUSED"); }) as unknown as typeof fetch);
    assert.equal(down.ok, false);
    assert.match(down.ok ? "" : down.reason, /does not answer/);
  });
  it("a runner that only waited for the model server is reported as waiting, not as a failure", async () => {
    const { home, e } = env();
    const a = createLocalAgentWorkerAdapter({ env: e, now: () => NOON, spawnImpl: (() => ({ pid: 99999999, unref() {} })) as unknown as typeof spawn, paths: fakeRunner() });
    const r = await a.launch(req());
    const rec = JSON.parse(fs.readFileSync(path.join(home, "rick-local-workers", "launches", `${r.provider_run_id}.json`), "utf8"));
    fs.mkdirSync(path.dirname(rec.RESULT_LOCATION), { recursive: true });
    fs.writeFileSync(rec.RESULT_LOCATION, JSON.stringify({ status: "WAITING", reason: "the model server on rick-3090 does not answer" }));
    const obs = await a.observe(job(r.provider_run_id));
    assert.equal(obs.terminal, true);
    assert.equal(obs.error_type, "LOCAL_AGENT_WAITING");
    assert.equal((obs.metadata as { local_waiting?: boolean }).local_waiting, true);
    assert.equal((await localRunForDoctor(job(r.provider_run_id), a)).status, "RUNNING", "the doctor does not read a wait as an error");
  });
  it("names the local model and its machine for the log, never a Cursor model", () => {
    assert.equal(localModelLabel({ model: "ollama_chat/gpt-oss-20b-q", apiBase: "http://100.66.64.8:11434" }), "gpt-oss-20b-q via Ollama on rick-3090");
    assert.equal(localModelLabel({ model: "ollama_chat/x", apiBase: "http://10.0.0.5:11434" }), "x via Ollama at 10.0.0.5");
  });
  it("refuses to start what the lane would not take, and a job id with odd characters", async () => {
    const { e } = env();
    const sp = fakeSpawn();
    const a = createLocalAgentWorkerAdapter({ env: e, now: () => NOON, spawnImpl: sp.impl, paths: fakeRunner() });
    assert.equal((await a.launch(req(other({ roadmap_item: "loop-demo-site", title: "demo-site" })))).error_type, "LOCAL_AGENT_NOT_ALLOWED");
    assert.equal((await a.launch(req(TASK, { worker_job_id: "../x; rm" }))).error_type, "WORKER_JOB_ID_REQUIRED");
    assert.equal(sp.calls.length, 0);
  });
  async function launched(pid: number) {
    const { home, e } = env();
    const sp = fakeSpawn(pid);
    const a = createLocalAgentWorkerAdapter({ env: e, now: () => NOON, spawnImpl: sp.impl, paths: fakeRunner() });
    const r = await a.launch(req());
    return { home, a, runId: r.provider_run_id!, resultFile: path.join(home, "rick-local-workers", "results", "wj_1.json"), outLog: path.join(home, "rick-local-workers", "launch", "wj_1", "runner-stdout.log") };
  }
  it("reads a pull request the runner opened as FINISHED with its number and branch", async () => {
    const l = await launched(process.pid);
    assert.equal((await l.a.observe(job(l.runId))).terminal, false, "still running while the process lives");
    fs.mkdirSync(path.dirname(l.resultFile), { recursive: true });
    fs.writeFileSync(l.resultFile, JSON.stringify({ status: "PR_OPENED", reason: "ok", prNumber: 901, branch: "local/demo-1", escalated: false }));
    const o = await l.a.observe(job(l.runId));
    assert.deepEqual([o.terminal, o.succeeded, o.error_type], [true, true, null]);
    assert.deepEqual([(o.metadata as never as { pr_number: number }).pr_number, (o.metadata as never as { branch: string }).branch], [901, "local/demo-1"]);
    assert.deepEqual(await localRunForDoctor(job(l.runId), l.a), { status: "FINISHED", prNumber: 901, branch: "local/demo-1" });
  });
  it("reads a failure, a hand-off, and a refusal that left only a printed line", async () => {
    const l = await launched(process.pid);
    fs.mkdirSync(path.dirname(l.resultFile), { recursive: true });
    fs.writeFileSync(l.resultFile, JSON.stringify({ status: "FAILED", reason: "pre-check still fails", prNumber: null, branch: null, escalated: false }));
    assert.equal((await l.a.observe(job(l.runId))).error_type, "LOCAL_AGENT_FAILED");
    fs.writeFileSync(l.resultFile, JSON.stringify({ status: "FAILED", reason: "2 in a row", escalated: true }));
    assert.equal((await l.a.observe(job(l.runId))).error_type, "LOCAL_AGENT_ESCALATED");
    fs.rmSync(l.resultFile);
    fs.mkdirSync(path.dirname(l.outLog), { recursive: true });
    fs.writeFileSync(l.outLog, 'LOCAL_WORKER=REFUSED TASK_ATTEMPTS_TODAY\n{"status":"REFUSED","reason":"DAILY_CAP","prNumber":null,"branch":null,"escalated":false}\n');
    const o = await l.a.observe(job(l.runId));
    assert.equal(o.error_type, "LOCAL_AGENT_NOT_STARTED");
    assert.deepEqual(await localRunForDoctor(job(l.runId), l.a), { status: "ERROR", prNumber: null, branch: "" });
  });
  it("a runner that died without an answer is a failure, not a hang", async () => {
    const l = await launched(2147483646);
    const o = await l.a.observe(job(l.runId));
    assert.deepEqual([o.terminal, o.succeeded, o.error_type], [true, false, "LOCAL_AGENT_FAILED"]);
  });
  it("Stop ends the runner's whole process group and says so only when it is gone", async () => {
    const { e } = env();
    const child = spawn("sleep", ["60"], { detached: true, stdio: "ignore" });
    child.unref();
    const a = createLocalAgentWorkerAdapter({ env: e, now: () => NOON, spawnImpl: (() => ({ pid: child.pid, unref() {} })) as unknown as typeof spawn, paths: fakeRunner() });
    const r = await a.launch(req());
    assert.equal(await localRunStatus(r.provider_run_id!, e), "RUNNING");
    assert.equal(await stopLocalRun(r.provider_run_id!, e), true);
    await new Promise((res) => setTimeout(res, 100));
    assert.equal(await localRunStatus(r.provider_run_id!, e), "CANCELLED");
    assert.equal((await a.cancel!(job(r.provider_run_id)))?.ok, true);
    assert.equal(await localRunStatus("lagent_unknown", e), null);
  });
  it("reads the outcome from the result file first, then from the printed line, else nothing", () => {
    const d = tmp("la-out-");
    assert.equal(readRunnerOutcome(path.join(d, "no.json"), path.join(d, "no.log")), null);
    fs.writeFileSync(path.join(d, "o.log"), 'noise\n{"status":"PR_OPENED","reason":"r","prNumber":5,"branch":"b"}\n');
    assert.equal(readRunnerOutcome(path.join(d, "no.json"), path.join(d, "o.log"))?.prNumber, 5);
    fs.writeFileSync(path.join(d, "r.json"), JSON.stringify({ status: "FAILED", reason: "x" }));
    assert.equal(readRunnerOutcome(path.join(d, "r.json"), path.join(d, "o.log"))?.status, "FAILED");
  });
});
