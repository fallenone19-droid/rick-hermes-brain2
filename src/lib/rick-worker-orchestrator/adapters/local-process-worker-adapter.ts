/**
 * Real noninteractive local-process coding-worker adapter.
 * Spawns a Node coding worker via argv (shell: false). Not a mock.
 */
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import type { WorkerAdapter } from "../worker-adapter";
import {
  resolveWorkerLaunchRecordsDir,
  resolveWorkerResultsDir,
} from "../hermes-fac-paths";
import {
  collectNodeRuntimeEvidence,
  resolveNodeExecutable,
} from "../resolve-node-runtime";
import type {
  LaunchRequest,
  LaunchResult,
  ObserveResult,
  NormalizedWorkerResult,
  WorkerJob,
  WorkerLaunchRecord,
} from "../types";

const DEFAULT_TIMEOUT_MS = 120_000;

function repoRoot(): string {
  // src/lib/rick-worker-orchestrator/adapters → repo root
  return path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../..",
  );
}

function codingWorkerScript(): string {
  const override = process.env.RICK_LOCAL_PROCESS_WORKER_SCRIPT?.trim();
  if (override) return path.resolve(override);
  return path.join(repoRoot(), "scripts", "rick-local-process-coding-worker.ts");
}

function resolveTsxEntry(nodePath: string): string | null {
  const pin = process.env.RICK_TSX_ENTRY?.trim();
  if (pin && fs.existsSync(pin)) return path.resolve(pin);
  const candidates = [
    path.join(repoRoot(), "node_modules", "tsx", "dist", "cli.mjs"),
    path.join(repoRoot(), "node_modules", "tsx", "dist", "cli.js"),
    path.join(
      path.dirname(nodePath),
      "..",
      "lib",
      "node_modules",
      "tsx",
      "dist",
      "cli.mjs",
    ),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return path.resolve(c);
  }
  return null;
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

export function createLocalProcessWorkerAdapter(opts?: {
  enabled?: boolean;
  timeoutMs?: number;
  workdir?: string;
}): WorkerAdapter {
  const enabled = opts?.enabled !== false;
  const defaultTimeout = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    id: "local-process",
    provider: "local-process",
    canHandle(req: LaunchRequest) {
      if (!enabled) return false;
      if (process.env.RICK_LOCAL_PROCESS_WORKER_ENABLED === "0") return false;
      // Production order excludes local-process unless ENABLED=1
      // (see resolveCodingProviderOrder). canHandle stays true for
      // preferLocalProcess tests that register only this adapter.
      const node = resolveNodeExecutable();
      if (!node.resolved_path) return false;
      const script = codingWorkerScript();
      if (!fs.existsSync(script)) return false;
      void req;
      return true;
    },
    async launch(req: LaunchRequest): Promise<LaunchResult> {
      const node = resolveNodeExecutable();
      if (!node.resolved_path) {
        return {
          ok: false,
          worker_agent_id: null,
          provider_run_id: null,
          state: "FAILED_TERMINAL",
          error_type: "NODE_RUNTIME_NOT_INSTALLED",
          error_message: "no supported Node installation for local-process",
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
          error_message: "local-process requires durable worker_job_id on launch",
          raw_status: "FAILED",
        };
      }
      const attemptId =
        req.attempt_id ||
        `att_${workerJobId}_${req.task.repair_cycles + 1}`;
      const resultLocation =
        req.result_location ||
        path.join(resolveWorkerResultsDir(), `${workerJobId}.json`);
      const timeoutMs = req.timeout_ms ?? defaultTimeout;
      const workdir =
        req.workdir ||
        opts?.workdir ||
        process.env.RICK_LOCAL_PROCESS_WORKDIR ||
        path.join(resolveWorkerResultsDir(), "work", workerJobId);
      await fsPromises.mkdir(workdir, { recursive: true });
      await fsPromises.mkdir(path.dirname(resultLocation), { recursive: true });

      const promptFile = path.join(workdir, "task-prompt.txt");
      await fsPromises.writeFile(promptFile, req.prompt_text, "utf8");

      const script = codingWorkerScript();
      const tsxEntry = resolveTsxEntry(node.resolved_path);
      const argv: string[] = [];
      let executable = node.resolved_path;
      if (tsxEntry) {
        argv.push(
          tsxEntry,
          script,
          "--task-id",
          req.task.task_id,
          "--worker-job-id",
          workerJobId,
          "--attempt-id",
          attemptId,
          "--prompt-file",
          promptFile,
          "--result-location",
          resultLocation,
          "--workdir",
          workdir,
          "--timeout-ms",
          String(timeoutMs),
        );
      } else if (script.endsWith(".mjs") || script.endsWith(".js")) {
        argv.push(
          script,
          "--task-id",
          req.task.task_id,
          "--worker-job-id",
          workerJobId,
          "--attempt-id",
          attemptId,
          "--prompt-file",
          promptFile,
          "--result-location",
          resultLocation,
          "--workdir",
          workdir,
          "--timeout-ms",
          String(timeoutMs),
        );
      } else {
        return {
          ok: false,
          worker_agent_id: null,
          provider_run_id: null,
          state: "FAILED_TERMINAL",
          error_type: "TSX_ENTRY_NOT_FOUND",
          error_message: "local tsx entry missing; no npx --yes fallback",
          raw_status: "FAILED",
        };
      }

      const providerRunId = `lprun_${createHash("sha256")
        .update(`${workerJobId}|${attemptId}|${randomBytes(4).toString("hex")}`)
        .digest("hex")
        .slice(0, 12)}`;
      const agentId = `lpagent_${req.task.task_id.slice(0, 12)}`;
      const runtime = collectNodeRuntimeEvidence();
      const startedAt = new Date().toISOString();

      const child = spawn(executable, argv, {
        shell: false,
        detached: true,
        stdio: "ignore",
        cwd: workdir,
        env: {
          ...process.env,
          RICK_LOCAL_PROCESS_WORKER: "1",
        },
      });
      child.unref();

      const pid = child.pid ?? null;
      const record: WorkerLaunchRecord = {
        schemaVersion: 1,
        kind: "worker_launch_record_v1",
        TASK_ID: req.task.task_id,
        WORKER_JOB_ID: workerJobId,
        ATTEMPT_ID: attemptId,
        BASE: req.starting_ref || process.env.RICK_WORKER_BASE_SHA || null,
        RESULT_LOCATION: resultLocation,
        TIMEOUT: timeoutMs,
        PROVIDER: "local-process",
        EXECUTABLE: executable,
        PROCESS_ID: pid,
        STARTED_AT: startedAt,
        FINISHED_AT: null,
        EXIT_CODE: null,
        RESULT_STATUS: "RUNNING",
        provider_run_id: providerRunId,
        argv: [executable, ...argv],
        prompt_file: promptFile,
        workdir,
        node_runtime: runtime as unknown as Record<string, unknown>,
      };
      await saveLaunchRecord(record);

      // Best-effort exit capture + WORKER_FINISHED wake (no hourly polling).
      // Parent park-continue often exits before the worker finishes; without this
      // trigger, ingest waits for a manual wake (observed ~21m gap on seed task 2).
      child.on("exit", (code) => {
        void (async () => {
          const cur = await loadLaunchRecord(providerRunId);
          if (!cur || cur.FINISHED_AT) return;
          const result = await readWorkerResult(resultLocation);
          cur.EXIT_CODE = code;
          cur.FINISHED_AT = new Date().toISOString();
          if (result && result.ok === true) {
            cur.RESULT_STATUS = "SUCCEEDED";
          } else if (code === 0) {
            cur.RESULT_STATUS = result ? "SUCCEEDED" : "CRASHED";
          } else {
            cur.RESULT_STATUS = "FAILED";
          }
          await saveLaunchRecord(cur);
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
            /* non-fatal — durable launch record remains for next reconcile */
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
      let rec = await loadLaunchRecord(runId);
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
        if (!rec.FINISHED_AT) {
          rec.FINISHED_AT = new Date().toISOString();
          rec.EXIT_CODE =
            typeof result.exit_code === "number"
              ? (result.exit_code as number)
              : succeeded
                ? 0
                : 1;
          rec.RESULT_STATUS = succeeded ? "SUCCEEDED" : "FAILED";
          await saveLaunchRecord(rec);
        }
        return {
          ok: true,
          worker_agent_id: job.worker_agent_id,
          provider_run_id: runId,
          provider_status: rec.RESULT_STATUS,
          terminal: true,
          succeeded,
          error_type: succeeded ? null : "LOCAL_PROCESS_WORKER_FAILED",
          error_message: succeeded
            ? null
            : String(result.error || result.summary || "worker failed"),
          metadata: {
            launch_record: rec,
            worker_result: result,
            REAL_WORKER: true,
            PROVIDER: "local-process",
          },
        };
      }

      if (rec.FINISHED_AT && rec.RESULT_STATUS !== "RUNNING") {
        const succeeded = rec.RESULT_STATUS === "SUCCEEDED";
        return {
          ok: true,
          worker_agent_id: job.worker_agent_id,
          provider_run_id: runId,
          provider_status: rec.RESULT_STATUS,
          terminal: true,
          succeeded,
          error_type: succeeded ? null : "LOCAL_PROCESS_EXIT_WITHOUT_RESULT",
          error_message: succeeded
            ? null
            : `exit=${rec.EXIT_CODE} status=${rec.RESULT_STATUS}`,
          metadata: { launch_record: rec, REAL_WORKER: true },
        };
      }

      const started = Date.parse(rec.STARTED_AT);
      if (
        Number.isFinite(started) &&
        Date.now() - started > rec.TIMEOUT
      ) {
        if (rec.PROCESS_ID && pidAlive(rec.PROCESS_ID)) {
          try {
            process.kill(rec.PROCESS_ID, "SIGKILL");
          } catch {
            /* ignore */
          }
        }
        rec.FINISHED_AT = new Date().toISOString();
        rec.RESULT_STATUS = "TIMEOUT";
        rec.EXIT_CODE = rec.EXIT_CODE ?? 124;
        await saveLaunchRecord(rec);
        return {
          ok: true,
          worker_agent_id: job.worker_agent_id,
          provider_run_id: runId,
          provider_status: "TIMEOUT",
          terminal: true,
          succeeded: false,
          error_type: "LOCAL_PROCESS_TIMEOUT",
          error_message: `timeout after ${rec.TIMEOUT}ms`,
          metadata: { launch_record: rec, REAL_WORKER: true },
        };
      }

      if (rec.PROCESS_ID != null && !pidAlive(rec.PROCESS_ID)) {
        // Process gone; brief wait for result file flush then fail.
        await new Promise((r) => setTimeout(r, 50));
        const late = await readWorkerResult(rec.RESULT_LOCATION);
        if (late) {
          return this.observe(job);
        }
        rec.FINISHED_AT = new Date().toISOString();
        rec.RESULT_STATUS = "CRASHED";
        rec.EXIT_CODE = rec.EXIT_CODE ?? 1;
        await saveLaunchRecord(rec);
        return {
          ok: true,
          worker_agent_id: job.worker_agent_id,
          provider_run_id: runId,
          provider_status: "CRASHED",
          terminal: true,
          succeeded: false,
          error_type: "LOCAL_PROCESS_CRASHED",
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
        metadata: {
          launch_record: rec,
          REAL_WORKER: true,
          PROCESS_ID: rec.PROCESS_ID,
        },
      };
    },
    async reconcile(job: WorkerJob): Promise<ObserveResult> {
      return this.observe(job);
    },
    normalizeResult(
      job: WorkerJob,
      observe: ObserveResult,
    ): NormalizedWorkerResult {
      return {
        worker_job_id: job.worker_job_id,
        task_id: job.task_id,
        succeeded: Boolean(observe.succeeded),
        retryable: !observe.succeeded,
        summary: observe.succeeded
          ? "local-process coding worker succeeded"
          : observe.error_message || "local-process coding worker failed",
        provider_run_id: observe.provider_run_id,
        worker_agent_id: observe.worker_agent_id,
        metadata: {
          ...observe.metadata,
          REAL_WORKER: true,
          PROVIDER: "local-process",
        },
      };
    },
  };
}
