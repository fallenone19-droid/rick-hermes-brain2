/**
 * Claude Code CLI headless coding worker (Claude Pro login — no API key).
 * Spawns `claude` with a bounded prompt; fallback on auth/quota/missing CLI only.
 */
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { formatClaudeReviewPickup } from "../../../../control-center/lib/review-md.js";
import type { WorkerAdapter } from "../worker-adapter";
import {
  resolveWorkerLaunchRecordsDir,
  resolveWorkerResultsDir,
} from "../hermes-fac-paths";
import type {
  LaunchRequest,
  LaunchResult,
  ObserveResult,
  NormalizedWorkerResult,
  WorkerJob,
  WorkerLaunchRecord,
} from "../types";

const DEFAULT_TIMEOUT_MS = 600_000;

function repoRoot(): string {
  return path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../..",
  );
}

function resolveClaudeBin(env: NodeJS.ProcessEnv = process.env): string | null {
  const pin = env.RICK_CLAUDE_CODE_BIN?.trim();
  if (pin && fs.existsSync(pin)) return path.resolve(pin);
  // Common Windows + WSL locations (existence check only — no execution probe).
  const cands = [
    "claude",
    path.join(
      process.env.LOCALAPPDATA || "",
      "Programs",
      "claude",
      "claude.exe",
    ),
    "/usr/local/bin/claude",
    path.join(process.env.HOME || "", ".local", "bin", "claude"),
  ].filter((c) => c && c !== "claude");
  for (const c of cands) {
    if (c && fs.existsSync(c)) return c;
  }
  // PATH name — allow launch to try; canHandle uses which-style when pin unset.
  if (env.RICK_CLAUDE_CODE_ALLOW_PATH === "1" || !pin) {
    return "claude";
  }
  return null;
}

function claudeEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.RICK_CLAUDE_CODE_WORKER_ENABLED === "0") return false;
  // Opt-in live launch (same NO_SPEND pattern as Cursor).
  return env.RICK_CLAUDE_CODE_WORKER_LAUNCH_ENABLED === "1";
}

function launchRecordPath(providerRunId: string): string {
  return path.join(resolveWorkerLaunchRecordsDir(), `${providerRunId}.json`);
}

async function loadLaunchRecord(
  providerRunId: string,
): Promise<WorkerLaunchRecord | null> {
  try {
    const raw = await fsPromises.readFile(
      launchRecordPath(providerRunId),
      "utf8",
    );
    return JSON.parse(raw) as WorkerLaunchRecord;
  } catch {
    return null;
  }
}

async function saveLaunchRecord(rec: WorkerLaunchRecord): Promise<void> {
  await fsPromises.mkdir(resolveWorkerLaunchRecordsDir(), { recursive: true });
  await writeAtomicJson(launchRecordPath(rec.provider_run_id), rec);
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function readWorkerResult(
  resultLocation: string,
): Promise<Record<string, unknown> | null> {
  try {
    const raw = await fsPromises.readFile(resultLocation, "utf8");
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function classifyClaudeFailure(text: string): string {
  const t = text.toLowerCase();
  if (
    t.includes("quota") ||
    t.includes("rate limit") ||
    t.includes("usage limit") ||
    t.includes("too many requests")
  ) {
    return "CLAUDE_QUOTA_EXCEEDED";
  }
  if (
    t.includes("not logged in") ||
    t.includes("unauthorized") ||
    t.includes("authentication") ||
    t.includes("auth") ||
    t.includes("please run claude login")
  ) {
    return "CLAUDE_AUTH_FAILED";
  }
  if (t.includes("enoent") || t.includes("not found")) {
    return "CLAUDE_CLI_NOT_FOUND";
  }
  return "CLAUDE_CLI_FAILED";
}

export function createClaudeCodeWorkerAdapter(opts?: {
  enabled?: boolean;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
}): WorkerAdapter {
  const env = opts?.env || process.env;
  const enabled = opts?.enabled !== false;
  const defaultTimeout = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    id: "claude-code",
    provider: "claude-code",
    canHandle() {
      if (!enabled) return false;
      if (!claudeEnabled(env)) return false;
      const bin = resolveClaudeBin(env);
      return Boolean(bin);
    },
    async launch(req: LaunchRequest): Promise<LaunchResult> {
      if (!claudeEnabled(env)) {
        return {
          ok: false,
          worker_agent_id: null,
          provider_run_id: null,
          state: "FAILED_TERMINAL",
          error_type: "LIVE_LAUNCH_DISABLED",
          error_message:
            "Set RICK_CLAUDE_CODE_WORKER_LAUNCH_ENABLED=1 (Claude Pro CLI; no API key)",
          raw_status: null,
        };
      }
      const bin = resolveClaudeBin(env);
      if (!bin) {
        return {
          ok: false,
          worker_agent_id: null,
          provider_run_id: null,
          state: "FAILED_RETRYABLE",
          error_type: "CLAUDE_CLI_NOT_FOUND",
          error_message: "claude CLI not found — install Claude Code + login",
          raw_status: "FAILED",
        };
      }
      const workerJobId = req.worker_job_id;
      if (!workerJobId) {
        return {
          ok: false,
          worker_agent_id: null,
          provider_run_id: null,
          state: "FAILED_RETRYABLE",
          error_type: "WORKER_JOB_ID_REQUIRED",
          error_message: "claude-code requires durable worker_job_id",
          raw_status: "FAILED",
        };
      }
      const attemptId =
        req.attempt_id ||
        `att_${workerJobId}_${req.task.repair_cycles + 1}`;
      const resultLocation =
        req.result_location ||
        path.join(resolveWorkerResultsDir(), `${workerJobId}.json`);
      const workdir =
        req.workdir ||
        path.join(resolveWorkerResultsDir(), "work", workerJobId);
      await fsPromises.mkdir(workdir, { recursive: true });
      await fsPromises.mkdir(path.dirname(resultLocation), { recursive: true });

      const promptFile = path.join(workdir, "task-prompt.txt");
      let reviewPickup = "";
      try {
        reviewPickup = formatClaudeReviewPickup(env);
      } catch {
        reviewPickup = "REVIEW_MD_PICKUP: ERROR (could not read vault file)";
      }
      const prompt = [
        req.prompt_text,
        "",
        reviewPickup,
        "",
        "CONSTRAINTS:",
        "- Make a real, bounded code change on a new git branch from origin/main.",
        "- Run relevant tests for the change.",
        "- Open a PR (do not merge).",
        "- Write a short summary of files changed.",
        `- Task id: ${req.task.task_id}`,
        `- Worker job: ${workerJobId}`,
      ].join("\n");
      await fsPromises.writeFile(promptFile, prompt, "utf8");

      const providerRunId = `ccrun_${createHash("sha256")
        .update(`${workerJobId}|${attemptId}|${randomBytes(4).toString("hex")}`)
        .digest("hex")
        .slice(0, 12)}`;
      const agentId = `ccagent_${req.task.task_id.slice(0, 12)}`;
      const timeoutMs = req.timeout_ms ?? defaultTimeout;
      const startedAt = new Date().toISOString();
      const outLog = path.join(workdir, "claude-stdout.log");
      const errLog = path.join(workdir, "claude-stderr.log");
      const outFd = fs.openSync(outLog, "w");
      const errFd = fs.openSync(errLog, "w");

      // Headless print mode — Claude Pro session credentials (not ANTHROPIC_API_KEY).
      const argv = [
        "-p",
        prompt,
        "--output-format",
        "text",
      ];
      if (env.RICK_CLAUDE_CODE_EXTRA_ARGS?.trim()) {
        argv.push(
          ...env.RICK_CLAUDE_CODE_EXTRA_ARGS.split(/\s+/).filter(Boolean),
        );
      }

      let child;
      try {
        child = spawn(bin, argv, {
          shell: false,
          detached: true,
          stdio: ["ignore", outFd, errFd],
          cwd: req.starting_ref ? repoRoot() : workdir,
          env: {
            ...env,
            // Explicitly do not require/inject API key — Pro login session.
            RICK_CLAUDE_CODE_WORKER: "1",
            RICK_WORKER_JOB_ID: workerJobId,
            RICK_TASK_ID: req.task.task_id,
          },
        });
      } catch (e) {
        fs.closeSync(outFd);
        fs.closeSync(errFd);
        const msg = e instanceof Error ? e.message : String(e);
        return {
          ok: false,
          worker_agent_id: agentId,
          provider_run_id: null,
          state: "FAILED_RETRYABLE",
          error_type: classifyClaudeFailure(msg),
          error_message: msg.slice(0, 500),
          raw_status: "FAILED",
        };
      }
      fs.closeSync(outFd);
      fs.closeSync(errFd);
      child.unref();

      const record: WorkerLaunchRecord = {
        schemaVersion: 1,
        kind: "worker_launch_record_v1",
        TASK_ID: req.task.task_id,
        WORKER_JOB_ID: workerJobId,
        ATTEMPT_ID: attemptId,
        BASE: req.starting_ref || process.env.RICK_WORKER_BASE_SHA || null,
        RESULT_LOCATION: resultLocation,
        TIMEOUT: timeoutMs,
        PROVIDER: "claude-code",
        EXECUTABLE: bin,
        PROCESS_ID: child.pid ?? null,
        STARTED_AT: startedAt,
        FINISHED_AT: null,
        EXIT_CODE: null,
        RESULT_STATUS: "RUNNING",
        provider_run_id: providerRunId,
        argv: [bin, ...argv],
        prompt_file: promptFile,
        workdir,
        node_runtime: { out_log: outLog, err_log: errLog },
      };
      await saveLaunchRecord(record);

      child.on("exit", (code) => {
        void (async () => {
          const cur = await loadLaunchRecord(providerRunId);
          if (!cur || cur.FINISHED_AT) return;
          let stdout = "";
          let stderr = "";
          try {
            stdout = await fsPromises.readFile(outLog, "utf8");
          } catch {
            /* */
          }
          try {
            stderr = await fsPromises.readFile(errLog, "utf8");
          } catch {
            /* */
          }
          const combined = `${stdout}\n${stderr}`;
          const failType =
            code === 0 ? null : classifyClaudeFailure(combined);
          const succeeded =
            code === 0 &&
            !/quota|not logged in|unauthorized/i.test(combined);
          cur.EXIT_CODE = code;
          cur.FINISHED_AT = new Date().toISOString();
          cur.RESULT_STATUS = succeeded ? "SUCCEEDED" : "FAILED";
          await saveLaunchRecord(cur);
          const body = {
            ok: succeeded,
            status: succeeded ? "SUCCEEDED" : "FAILED",
            error_type: failType,
            error: succeeded ? null : combined.slice(0, 2000),
            TASK_ID: req.task.task_id,
            WORKER_JOB_ID: workerJobId,
            ATTEMPT_ID: attemptId,
            STARTED_AT: startedAt,
            FINISHED_AT: cur.FINISHED_AT,
            exit_code: code,
            PROVIDER: "claude-code",
            REAL_WORKER: true,
            summary: succeeded
              ? "claude-code CLI finished successfully"
              : `claude-code failed: ${failType || "CLAUDE_CLI_FAILED"}`,
          };
          await writeAtomicJson(resultLocation, body);

          // Completion wake so park-continue reconciles without hourly polling.
          try {
            const { enqueueControllerWake } = await import(
              "@/lib/rick-discord-human-gate/wake-inbox"
            );
            const { triggerControllerWakeOnce } = await import(
              "../trigger-wake-once"
            );
            await enqueueControllerWake({
              wake_reason: "WORKER_FINISHED",
              task_id: req.task.task_id,
              source: "worker_orchestrator",
            });
            await triggerControllerWakeOnce({
              wake_reason: "WORKER_FINISHED",
              task_id: req.task.task_id,
            });
          } catch {
            /* non-fatal */
          }
        })();
      });

      return {
        ok: true,
        worker_agent_id: agentId,
        provider_run_id: providerRunId,
        state: "RUNNING",
        error_type: null,
        error_message: null,
        raw_status: "RUNNING",
      };
    },
    async observe(job: WorkerJob): Promise<ObserveResult> {
      const runId = job.provider_run_id;
      if (!runId) {
        return {
          ok: false,
          worker_agent_id: job.worker_agent_id,
          provider_run_id: null,
          provider_status: "UNKNOWN",
          terminal: false,
          succeeded: null,
          error_type: "UNKNOWN_RECONCILE_REQUIRED",
          error_message: "missing provider_run_id",
          metadata: {},
        };
      }
      const rec = await loadLaunchRecord(runId);
      if (!rec) {
        return {
          ok: false,
          worker_agent_id: job.worker_agent_id,
          provider_run_id: runId,
          provider_status: "UNKNOWN",
          terminal: false,
          succeeded: null,
          error_type: "UNKNOWN_RECONCILE_REQUIRED",
          error_message: "launch record missing",
          metadata: {},
        };
      }
      const result = await readWorkerResult(rec.RESULT_LOCATION);
      if (result) {
        const succeeded = result.ok === true || result.status === "SUCCEEDED";
        const errType = succeeded
          ? null
          : String(result.error_type || "CLAUDE_CLI_FAILED");
        return {
          ok: true,
          worker_agent_id: job.worker_agent_id,
          provider_run_id: runId,
          provider_status: succeeded ? "SUCCEEDED" : "FAILED",
          terminal: true,
          succeeded,
          error_type: errType,
          error_message: succeeded
            ? null
            : String(result.error || result.summary || "claude-code failed"),
          metadata: {
            launch_record: rec,
            worker_result: result,
            REAL_WORKER: true,
            PROVIDER: "claude-code",
            FALLBACK_ELIGIBLE: !succeeded && classifyClaudeFailure(String(result.error || "")).startsWith("CLAUDE_") && errType !== "CLAUDE_CLI_FAILED",
          },
        };
      }
      const started = Date.parse(rec.STARTED_AT);
      if (Number.isFinite(started) && Date.now() - started > rec.TIMEOUT) {
        if (rec.PROCESS_ID && pidAlive(rec.PROCESS_ID)) {
          try {
            process.kill(rec.PROCESS_ID, "SIGKILL");
          } catch {
            /* */
          }
        }
        rec.FINISHED_AT = new Date().toISOString();
        rec.RESULT_STATUS = "TIMEOUT";
        rec.EXIT_CODE = 124;
        await saveLaunchRecord(rec);
        return {
          ok: true,
          worker_agent_id: job.worker_agent_id,
          provider_run_id: runId,
          provider_status: "TIMEOUT",
          terminal: true,
          succeeded: false,
          error_type: "CLAUDE_CLI_FAILED",
          error_message: `timeout after ${rec.TIMEOUT}ms`,
          metadata: { launch_record: rec, REAL_WORKER: true },
        };
      }
      if (rec.PROCESS_ID != null && !pidAlive(rec.PROCESS_ID)) {
        await new Promise((r) => setTimeout(r, 50));
        const late = await readWorkerResult(rec.RESULT_LOCATION);
        if (late) return this.observe(job);
        rec.FINISHED_AT = new Date().toISOString();
        rec.RESULT_STATUS = "CRASHED";
        await saveLaunchRecord(rec);
        return {
          ok: true,
          worker_agent_id: job.worker_agent_id,
          provider_run_id: runId,
          provider_status: "CRASHED",
          terminal: true,
          succeeded: false,
          error_type: "CLAUDE_CLI_FAILED",
          error_message: "process exited without durable result",
          metadata: { launch_record: rec, REAL_WORKER: true },
        };
      }
      return {
        ok: true,
        worker_agent_id: job.worker_agent_id,
        provider_run_id: runId,
        provider_status: "RUNNING",
        terminal: false,
        succeeded: null,
        error_type: null,
        error_message: null,
        metadata: { launch_record: rec, REAL_WORKER: true },
      };
    },
    async reconcile(job: WorkerJob): Promise<ObserveResult> {
      return this.observe(job);
    },
    normalizeResult(
      job: WorkerJob,
      observe: ObserveResult,
    ): NormalizedWorkerResult {
      const err = observe.error_type;
      const providerInfra =
        err === "CLAUDE_QUOTA_EXCEEDED" ||
        err === "CLAUDE_AUTH_FAILED" ||
        err === "CLAUDE_CLI_NOT_FOUND";
      return {
        worker_job_id: job.worker_job_id,
        task_id: job.task_id,
        succeeded: Boolean(observe.succeeded),
        // Infra failures → retryable so scheduler can fall back; code fails also retryable via repair.
        retryable: !observe.succeeded,
        summary: observe.succeeded
          ? "claude-code worker succeeded"
          : observe.error_message || "claude-code worker failed",
        provider_run_id: observe.provider_run_id,
        worker_agent_id: observe.worker_agent_id,
        metadata: {
          ...observe.metadata,
          REAL_WORKER: true,
          PROVIDER: "claude-code",
          PROVIDER_INFRA_FAILURE: providerInfra,
        },
      };
    },
  };
}
