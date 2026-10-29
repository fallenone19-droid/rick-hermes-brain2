/**
 * Local worker lane: a coding agent on this PC (Aider or mini-swe-agent in a box), thinking with a model on rick-3090.
 * Pilot step 3b (Michael approved 2026-10-26). Ships OFF: RICK_LOCAL_WORKERS.json must say "enabled": true.
 *
 * This adapter only starts `scripts/rick-local-worker-run.mts` (step 3a) and reads what it left behind. The runner, not the agent,
 * pushes the branch and opens the pull request; it writes pr_number and branch, which the doctor turns into a gate.
 * It is chosen by the task (an allow-listed tag), never by fallback, and it never takes loop, security or core work.
 */
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { readLocalWorkerConfig, localWorkersDir, type LocalWorkerConfig } from "@/lib/rick-local-worker/config";
import { attemptsToday, canStart, gpuShare, taskIsLocal } from "@/lib/rick-local-worker/guards";
import { closeOrphanRuns, readEscalations, readJobLog, runningNow } from "@/lib/rick-local-worker/joblog";
import { modelServerReady } from "@/lib/rick-local-worker/model-ready";
import { taskNeedsRealCoder } from "../cursor-model";
import { resolveHermesHome, resolveWorkerLaunchRecordsDir } from "../hermes-fac-paths";
import type { WorkerAdapter } from "../worker-adapter";
import type { LaunchRequest, LaunchResult, NormalizedWorkerResult, ObserveResult, WorkerJob, WorkerLaunchRecord } from "../types";

export const LOCAL_AGENT_ID = "local-agent";
/** worker_agent_id of a local job starts with this, so the doctor can tell it from a Cursor agent. */
export const LOCAL_AGENT_PREFIX = "localagent_";
/**
 * The runner opens the pull request with the `origin` tool. The doctor starts from a scheduled task whose PATH does not include the
 * user's tool folder, so name the tool by its full path: the caller's RICK_ORIGIN_CLI, else the one in the home tool folder when it exists.
 */
export const originCliEnv = (env: NodeJS.ProcessEnv): Record<string, string> => {
  if (env.RICK_ORIGIN_CLI) return {};
  const home = env.HOME || env.USERPROFILE || "";
  const guess = home ? path.join(home, ".local", "bin", "origin") : "";
  return guess && fs.existsSync(guess) ? { RICK_ORIGIN_CLI: guess } : {};
};

/** What the job record and the doctor's log say about who works on a local job: the model is the one on rick-3090, never a Cursor model. */
export const localModelLabel = (cfg: { model: string; apiBase: string }): string => {
  let host = "";
  try {
    host = new URL(cfg.apiBase).hostname;
  } catch {
    host = "";
  }
  return `${cfg.model.replace(/^ollama_chat\//, "")} via Ollama${host === "100.66.64.8" ? " on rick-3090" : host ? ` at ${host}` : ""}`;
};
export const isLocalAgentId = (agentId: string | null | undefined): boolean => String(agentId ?? "").startsWith(LOCAL_AGENT_PREFIX);

/** Extra time on top of the runner's own limit before the adapter gives up on a silent runner. */
const GRACE_MS = 10 * 60_000;

const repoRoot = () => path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
/**
 * A local job outlives the doctor pass that started it, and the doctor's own repo copy is deleted after each pass, so the launch record
 * lives in the Hermes folder (next to the runner's results) unless the caller names another folder (tests do).
 */
const recordsDir = (env: NodeJS.ProcessEnv) => {
  if (env.RICK_WORKER_LAUNCH_RECORDS_DIR) return path.resolve(env.RICK_WORKER_LAUNCH_RECORDS_DIR);
  const home = hermesHome(env);
  return home ? path.join(localWorkersDir(home), "launches") : resolveWorkerLaunchRecordsDir();
};
const launchRecordPath = (runId: string, env: NodeJS.ProcessEnv) => path.join(recordsDir(env), `${runId}.json`);
/** The folder the caller gave in env first; the process's own Hermes folder only when env has none (so a test or caller env is never overridden). */
const hermesHome = (env: NodeJS.ProcessEnv) => (env.HERMES_HOME ? path.resolve(env.HERMES_HOME) : resolveHermesHome()) || "";

async function loadRecord(runId: string, env: NodeJS.ProcessEnv = process.env): Promise<WorkerLaunchRecord | null> {
  try {
    return JSON.parse(await fsPromises.readFile(launchRecordPath(runId, env), "utf8")) as WorkerLaunchRecord;
  } catch {
    return null;
  }
}
const saveRecord = async (rec: WorkerLaunchRecord, env: NodeJS.ProcessEnv) => {
  await fsPromises.mkdir(recordsDir(env), { recursive: true });
  await writeAtomicJson(launchRecordPath(rec.provider_run_id, env), rec);
};
const pidAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const killGroup = (pid: number) => {
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      /* already gone */
    }
  }
};

/** What the runner wrote, whichever way it left it: its result file, else the last JSON line it printed. */
export type RunnerOutcome = { status: string; reason: string; prNumber: number | null; branch: string | null; escalated: boolean };
export function readRunnerOutcome(resultFile: string, stdoutLog: string): RunnerOutcome | null {
  const pick = (o: Record<string, unknown>): RunnerOutcome | null =>
    typeof o.status === "string"
      ? { status: o.status, reason: String(o.reason ?? ""), prNumber: Number.isInteger(o.prNumber) ? (o.prNumber as number) : null, branch: typeof o.branch === "string" ? o.branch : null, escalated: o.escalated === true }
      : null;
  try {
    const r = pick(JSON.parse(fs.readFileSync(resultFile, "utf8")) as Record<string, unknown>);
    if (r) return r;
  } catch {
    /* no result file */
  }
  try {
    const lines = fs.readFileSync(stdoutLog, "utf8").trim().split("\n");
    for (let i = lines.length - 1; i >= 0 && i >= lines.length - 5; i--) {
      if (!lines[i]!.startsWith("{")) continue;
      const r = pick(JSON.parse(lines[i]!) as Record<string, unknown>);
      if (r) return r;
    }
  } catch {
    /* no log */
  }
  return null;
}

/** Which lane the scheduler should try first for a task: the local lane, Claude Code (a hand-off), or the normal order. */
export function localRouting(task: { task_id: string; roadmap_item: string; title: string }, home: string): "local" | "claude" | null {
  if (!home) return null;
  const cfg = readLocalWorkerConfig(home);
  if (!cfg.enabled || taskNeedsRealCoder(task.roadmap_item, task.title) || !taskIsLocal(task, cfg)) return null;
  return readEscalations(home).some((e) => e.taskId === task.task_id) ? "claude" : "local";
}

export function createLocalAgentWorkerAdapter(opts?: { env?: NodeJS.ProcessEnv; now?: () => Date; spawnImpl?: typeof spawn; fetchImpl?: typeof fetch; /** Where the runner lives; only tests pass this. */ paths?: { root: string; tsx: string; script: string } }): WorkerAdapter {
  const env = opts?.env || process.env;
  const now = opts?.now ?? (() => new Date());
  const spawnFn = opts?.spawnImpl ?? spawn;

  function allowed(task: { task_id: string; roadmap_item: string; title: string }): { ok: true; cfg: LocalWorkerConfig; home: string } | { ok: false; why: string } {
    const home = hermesHome(env);
    if (!home) return { ok: false, why: "NO_HERMES_FOLDER" };
    const cfg = readLocalWorkerConfig(home);
    // loop, security and core work is never local, tagged or not
    if (taskNeedsRealCoder(task.roadmap_item, task.title)) return { ok: false, why: "CORE_WORK_IS_NEVER_LOCAL" };
    const d = canStart({ cfg, hermesHome: home, now: now(), rows: readJobLog(home), task, runningNow: runningNow(home) });
    return d.ok ? { ok: true, cfg, home } : { ok: false, why: d.reason };
  }

  return {
    id: LOCAL_AGENT_ID,
    provider: LOCAL_AGENT_ID,
    canHandle(req: LaunchRequest) {
      return allowed(req.task).ok;
    },
    /** The 3090 may be taken by training or a server test: then the scheduler waits (no job, no failure, no fallback to Cursor or Claude). */
    async readiness() {
      const home = hermesHome(env);
      return home ? modelServerReady(readLocalWorkerConfig(home), opts?.fetchImpl) : { ok: true as const };
    },
    taskReadiness(task) {
      const home = hermesHome(env);
      if (!home) return { ok: true as const };
      const cfg = readLocalWorkerConfig(home);
      try { closeOrphanRuns(home, now()); } catch { /* a log that cannot be written must not stop the check */ }
      const rows = readJobLog(home);
      if (attemptsToday(rows, task.task_id, now(), cfg.timezone) >= cfg.maxAttemptsPerTaskPerDay) return { ok: false as const, reason: "TASK_ATTEMPTS_TODAY" };
      if (gpuShare(rows, now(), cfg.shareWindowMinutes) >= cfg.gpuSharePercent / 100) return { ok: false as const, reason: "GPU_SHARE" };
      return { ok: true as const };
    },
    async launch(req: LaunchRequest): Promise<LaunchResult> {
      const fail = (error_type: string, error_message: string): LaunchResult => ({ ok: false, worker_agent_id: null, provider_run_id: null, state: "FAILED_RETRYABLE", error_type, error_message, raw_status: "FAILED" });
      const a = allowed(req.task);
      if (!a.ok) return fail("LOCAL_AGENT_NOT_ALLOWED", a.why);
      const jobId = req.worker_job_id;
      if (!jobId || !/^[\w.-]{1,80}$/.test(jobId)) return fail("WORKER_JOB_ID_REQUIRED", "local-agent needs a durable worker_job_id");
      // The doctor runs from a throwaway copy of main that is deleted after the pass; a local job outlives it, so the runner starts from the real checkout.
      const root = opts?.paths?.root ?? (env.RICK_LOOP_DOCTOR_REPO ? path.resolve(env.RICK_LOOP_DOCTOR_REPO) : repoRoot());
      const tsx = opts?.paths?.tsx ?? path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
      const script = opts?.paths?.script ?? path.join(root, "scripts", "rick-local-worker-run.mts");
      if (!fs.existsSync(tsx) || !fs.existsSync(script)) return fail("LOCAL_AGENT_RUNNER_MISSING", `the local worker runner or tsx is not in ${root} (update that checkout to main)`);
      const workdir = req.workdir || path.join(localWorkersDir(a.home), "launch", jobId);
      await fsPromises.mkdir(workdir, { recursive: true });
      const outLog = path.join(workdir, "runner-stdout.log");
      const errLog = path.join(workdir, "runner-stderr.log");
      const outFd = fs.openSync(outLog, "w");
      const errFd = fs.openSync(errLog, "w");
      // The agent gets the task text only (never the Cursor-style launch prompt, which tells it to push and open pull requests itself).
      const argv = [tsx, script, "--task-id", req.task.task_id, "--item", req.task.roadmap_item, "--title", req.task.title, "--hermes", a.home, "--repo", root, "--job-id", jobId];
      let child;
      try {
        child = spawnFn(process.execPath, argv, { shell: false, detached: true, stdio: ["ignore", outFd, errFd], cwd: root, env: { ...env, ...originCliEnv(env), RICK_WORKER_JOB_ID: jobId, RICK_TASK_ID: req.task.task_id } });
      } catch (e) {
        return fail("SPAWN_FAILED", (e instanceof Error ? e.message : String(e)).slice(0, 300));
      } finally {
        fs.closeSync(outFd);
        fs.closeSync(errFd);
      }
      child.unref();
      const runId = `lagent_${createHash("sha256").update(`${jobId}|${randomBytes(4).toString("hex")}`).digest("hex").slice(0, 12)}`;
      const resultLocation = path.join(localWorkersDir(a.home), "results", `${jobId}.json`);
      await saveRecord({
        schemaVersion: 1, kind: "worker_launch_record_v1", TASK_ID: req.task.task_id, WORKER_JOB_ID: jobId, ATTEMPT_ID: req.attempt_id || `att_${jobId}`,
        BASE: req.starting_ref || null, RESULT_LOCATION: resultLocation, TIMEOUT: req.timeout_ms ?? a.cfg.maxMinutes * 60_000 + GRACE_MS, PROVIDER: LOCAL_AGENT_ID,
        EXECUTABLE: process.execPath, PROCESS_ID: child.pid ?? null, STARTED_AT: now().toISOString(), FINISHED_AT: null, EXIT_CODE: null, RESULT_STATUS: "RUNNING",
        provider_run_id: runId, argv: [process.execPath, ...argv], prompt_file: null, workdir, node_runtime: { out_log: outLog, err_log: errLog },
      }, env);
      return { ok: true, worker_agent_id: `${LOCAL_AGENT_PREFIX}${req.task.task_id.slice(0, 24)}`, provider_run_id: runId, state: "RUNNING", error_type: null, error_message: null, raw_status: "RUNNING" };
    },
    async observe(job: WorkerJob): Promise<ObserveResult> {
      const base = { worker_agent_id: job.worker_agent_id, provider_run_id: job.provider_run_id };
      const unknown = (msg: string): ObserveResult => ({ ok: false, ...base, provider_status: "UNKNOWN", terminal: false, succeeded: null, error_type: "UNKNOWN_RECONCILE_REQUIRED", error_message: msg, metadata: {} });
      if (!job.provider_run_id) return unknown("missing provider_run_id");
      const rec = await loadRecord(job.provider_run_id, env);
      if (!rec) return unknown("launch record missing");
      const logs = (rec.node_runtime ?? {}) as { out_log?: string };
      const done = (status: string, succeeded: boolean, errType: string | null, msg: string | null, extra: Record<string, unknown> = {}): ObserveResult => ({
        ok: true, ...base, provider_status: status, terminal: true, succeeded, error_type: errType, error_message: msg,
        metadata: { launch_record: rec, REAL_WORKER: true, PROVIDER: LOCAL_AGENT_ID, ...extra },
      });
      const out = readRunnerOutcome(rec.RESULT_LOCATION, logs.out_log ?? "");
      if (out) {
        if (out.status === "PR_OPENED" && out.prNumber && out.branch) return done("FINISHED", true, null, null, { source: "local_agent", pr_number: out.prNumber, branch: out.branch });
        if (out.status === "WAITING") return done("ERROR", false, "LOCAL_AGENT_WAITING", out.reason.slice(0, 400), { source: "local_agent", local_waiting: true });
        const type = out.status === "REFUSED" || out.status === "PAUSED" ? "LOCAL_AGENT_NOT_STARTED" : out.escalated || out.status === "ESCALATED" ? "LOCAL_AGENT_ESCALATED" : "LOCAL_AGENT_FAILED";
        return done("ERROR", false, type, `${out.status}: ${out.reason}`.slice(0, 400), { source: "local_agent", escalated: out.escalated });
      }
      const started = Date.parse(rec.STARTED_AT);
      if (Number.isFinite(started) && now().getTime() - started > rec.TIMEOUT) {
        if (rec.PROCESS_ID) killGroup(rec.PROCESS_ID);
        return done("ERROR", false, "LOCAL_AGENT_FAILED", `no answer from the local runner after ${Math.round(rec.TIMEOUT / 60_000)} minutes`);
      }
      if (rec.PROCESS_ID != null && !pidAlive(rec.PROCESS_ID)) {
        await new Promise((r) => setTimeout(r, 50));
        const late = readRunnerOutcome(rec.RESULT_LOCATION, logs.out_log ?? "");
        if (late) return this.observe(job);
        return done("ERROR", false, "LOCAL_AGENT_FAILED", "the local runner stopped without an answer");
      }
      return { ok: true, ...base, provider_status: "RUNNING", terminal: false, succeeded: null, error_type: null, error_message: null, metadata: { launch_record: rec, REAL_WORKER: true } };
    },
    async reconcile(job: WorkerJob) {
      return this.observe(job);
    },
    async cancel(job: WorkerJob) {
      if (!job.provider_run_id) return { ok: true, detail: "no local runner on record" };
      return (await stopLocalRun(job.provider_run_id, env)) ? { ok: true, detail: "the local runner was ended; its box ends with it" } : { ok: false, detail: "the local runner is still alive" };
    },
    normalizeResult(job: WorkerJob, observe: ObserveResult): NormalizedWorkerResult {
      return {
        worker_job_id: job.worker_job_id,
        task_id: job.task_id,
        succeeded: Boolean(observe.succeeded),
        retryable: !observe.succeeded,
        summary: observe.succeeded ? "local worker opened a pull request" : observe.error_message || "local worker failed",
        provider_run_id: observe.provider_run_id,
        worker_agent_id: observe.worker_agent_id,
        metadata: { ...observe.metadata, REAL_WORKER: true, PROVIDER: LOCAL_AGENT_ID, PROVIDER_INFRA_FAILURE: false },
      };
    },
  };
}

/** For the doctor: the state of a local job in the words it already uses for Cursor runs. */
export async function localRunForDoctor(job: WorkerJob, adapter: WorkerAdapter): Promise<{ status: string; prNumber: number | null; branch: string }> {
  const obs = await adapter.observe(job);
  const m = (obs.metadata ?? {}) as { pr_number?: number; branch?: string; local_waiting?: boolean };
  if (!obs.terminal || m.local_waiting) return { status: "RUNNING", prNumber: null, branch: "" }; // a run that only waited for the model server is not an error: the scheduler cancels it and the task goes back to READY
  return obs.succeeded ? { status: "FINISHED", prNumber: m.pr_number ?? null, branch: m.branch ?? "" } : { status: "ERROR", prNumber: null, branch: "" };
}

/** Ends a local job's runner by its run id (its box ends with it). True only when its launch record exists and the process is really gone. For the doctor's Stop handling. */
export async function stopLocalRun(runId: string, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const rec = await loadRecord(runId, env);
  if (!rec) return false; // no record: it cannot be shown that the runner is gone, so Stop is not confirmed (the doctor then leaves the task to Michael)
  if (!rec.PROCESS_ID) return true;
  if (pidAlive(rec.PROCESS_ID)) killGroup(rec.PROCESS_ID);
  await new Promise((r) => setTimeout(r, 100));
  return !pidAlive(rec.PROCESS_ID);
}

/** The run as the doctor's Stop handling reads it back: CANCELLED once the runner process is gone, RUNNING while it lives, null when unknown. */
export async function localRunStatus(runId: string, env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  const rec = await loadRecord(runId, env);
  if (!rec) return null;
  return rec.PROCESS_ID != null && pidAlive(rec.PROCESS_ID) ? "RUNNING" : "CANCELLED";
}
