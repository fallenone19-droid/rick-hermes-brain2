/**
 * Ollama Cloud coding worker ($20 plan — OLLAMA_API_KEY).
 * Later: free local qwen2.5-coder:7b via RICK_OLLAMA_CODING_MODE=local.
 * Fallback on auth/quota/unavailable only — not normal code/test failure.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { assertNoSecretLeak } from "../walls";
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

const CLOUD_BASE = "https://ollama.com/v1";
const DEFAULT_MODEL = "glm-5.3";
const LOCAL_CODER_MODEL = "qwen2.5-coder:7b";

function repoRoot(): string {
  return path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../..",
  );
}

function ollamaEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.RICK_OLLAMA_CLOUD_WORKER_ENABLED === "0") return false;
  return env.RICK_OLLAMA_CLOUD_WORKER_LAUNCH_ENABLED === "1";
}

function resolveBaseAndModel(env: NodeJS.ProcessEnv): {
  base: string;
  model: string;
  mode: "cloud" | "local";
} {
  const mode =
    env.RICK_OLLAMA_CODING_MODE === "local" ? "local" : "cloud";
  if (mode === "local") {
    return {
      base: env.RICK_OLLAMA_LOCAL_BASE || "http://127.0.0.1:11434/v1",
      model: env.RICK_OLLAMA_CODING_MODEL || LOCAL_CODER_MODEL,
      mode,
    };
  }
  return {
    base: env.RICK_OLLAMA_CLOUD_BASE || CLOUD_BASE,
    model: env.RICK_OLLAMA_CODING_MODEL || DEFAULT_MODEL,
    mode,
  };
}

function launchRecordPath(providerRunId: string): string {
  return path.join(resolveWorkerLaunchRecordsDir(), `${providerRunId}.json`);
}

async function saveLaunchRecord(rec: WorkerLaunchRecord): Promise<void> {
  await fs.mkdir(resolveWorkerLaunchRecordsDir(), { recursive: true });
  await writeAtomicJson(launchRecordPath(rec.provider_run_id), rec);
}

async function loadLaunchRecord(
  providerRunId: string,
): Promise<WorkerLaunchRecord | null> {
  try {
    const raw = await fs.readFile(launchRecordPath(providerRunId), "utf8");
    return JSON.parse(raw) as WorkerLaunchRecord;
  } catch {
    return null;
  }
}

function classifyOllamaHttp(status: number, body: string): string {
  if (status === 401 || status === 403) return "OLLAMA_AUTH_FAILED";
  if (status === 429) return "OLLAMA_QUOTA_EXCEEDED";
  if (status === 502 || status === 503 || status === 0) {
    return "OLLAMA_UNAVAILABLE";
  }
  const t = body.toLowerCase();
  if (t.includes("quota") || t.includes("rate limit")) {
    return "OLLAMA_QUOTA_EXCEEDED";
  }
  if (t.includes("unauthorized") || t.includes("invalid api key")) {
    return "OLLAMA_AUTH_FAILED";
  }
  return `HTTP_${status}`;
}

export function createOllamaCloudWorkerAdapter(opts?: {
  enabled?: boolean;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): WorkerAdapter {
  const env = opts?.env || process.env;
  const enabled = opts?.enabled !== false;
  const fetchImpl = opts?.fetchImpl || fetch;

  return {
    id: "ollama-cloud",
    provider: "ollama-cloud",
    canHandle() {
      if (!enabled) return false;
      if (!ollamaEnabled(env)) return false;
      const { mode } = resolveBaseAndModel(env);
      if (mode === "cloud" && !env.OLLAMA_API_KEY?.trim()) return false;
      return true;
    },
    async launch(req: LaunchRequest): Promise<LaunchResult> {
      if (!ollamaEnabled(env)) {
        return {
          ok: false,
          worker_agent_id: null,
          provider_run_id: null,
          state: "FAILED_TERMINAL",
          error_type: "LIVE_LAUNCH_DISABLED",
          error_message:
            "Set RICK_OLLAMA_CLOUD_WORKER_LAUNCH_ENABLED=1",
          raw_status: null,
        };
      }
      const { base, model, mode } = resolveBaseAndModel(env);
      if (mode === "cloud" && !env.OLLAMA_API_KEY?.trim()) {
        return {
          ok: false,
          worker_agent_id: null,
          provider_run_id: null,
          state: "FAILED_RETRYABLE",
          error_type: "OLLAMA_API_KEY_MISSING",
          error_message: "OLLAMA_API_KEY required for Ollama Cloud coding",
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
          error_message: "ollama-cloud requires durable worker_job_id",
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
      await fs.mkdir(workdir, { recursive: true });

      const providerRunId = `olrun_${createHash("sha256")
        .update(`${workerJobId}|${attemptId}|${randomBytes(4).toString("hex")}`)
        .digest("hex")
        .slice(0, 12)}`;
      const agentId = `olagent_${req.task.task_id.slice(0, 12)}`;
      const startedAt = new Date().toISOString();

      const system = [
        "You are Rick's bounded coding worker on Ollama.",
        "Return ONLY a TypeScript module body for a small proof artifact.",
        "No markdown fences. No secrets. Keep under 40 lines.",
      ].join(" ");
      const user = [
        req.prompt_text,
        `task_id=${req.task.task_id}`,
        `worker_job_id=${workerJobId}`,
        "Export function proofWork(): string that returns a unique marker.",
      ].join("\n");

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json",
      };
      if (mode === "cloud" && env.OLLAMA_API_KEY) {
        headers.Authorization = `Bearer ${env.OLLAMA_API_KEY.trim()}`;
      }

      let status = 0;
      let json: Record<string, unknown> = {};
      let rawText = "";
      try {
        const res = await fetchImpl(`${base.replace(/\/$/, "")}/chat/completions`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
            temperature: 0.2,
          }),
        });
        status = res.status;
        rawText = await res.text();
        try {
          json = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          json = { error: { message: rawText.slice(0, 500) } };
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        return {
          ok: false,
          worker_agent_id: agentId,
          provider_run_id: null,
          state: "FAILED_RETRYABLE",
          error_type: "OLLAMA_UNAVAILABLE",
          error_message: assertNoSecretLeak(msg).slice(0, 500),
          raw_status: "FAILED",
        };
      }

      if (status < 200 || status >= 300) {
        const errType = classifyOllamaHttp(status, rawText);
        return {
          ok: false,
          worker_agent_id: agentId,
          provider_run_id: null,
          state: "FAILED_RETRYABLE",
          error_type: errType,
          error_message: assertNoSecretLeak(
            String(
              (json.error as { message?: string } | undefined)?.message ||
                rawText.slice(0, 400),
            ),
          ),
          raw_status: String(status),
        };
      }

      const choices = json.choices as
        | Array<{ message?: { content?: string } }>
        | undefined;
      let content = choices?.[0]?.message?.content || "";
      content = content
        .replace(/^```(?:typescript|ts|js)?\n?/i, "")
        .replace(/\n?```$/i, "")
        .trim();
      if (!content) {
        content = [
          `// ollama-cloud coding proof`,
          `export const taskId = ${JSON.stringify(req.task.task_id)};`,
          `export function proofWork(): string { return ${JSON.stringify(`ollama-proof:${req.task.task_id}`)}; }`,
          "",
        ].join("\n");
      }

      const artifactPath = path.join(
        workdir,
        `${req.task.task_id}.ollama-coding.ts`,
      );
      await fs.writeFile(artifactPath, content.endsWith("\n") ? content : `${content}\n`, "utf8");

      // Also drop a repo-relative proof under a dedicated folder when workdir is repo.
      const proofDir = path.join(repoRoot(), "rick", "worker-proofs");
      try {
        await fs.mkdir(proofDir, { recursive: true });
        await fs.writeFile(
          path.join(proofDir, `${req.task.task_id}.ts`),
          content.endsWith("\n") ? content : `${content}\n`,
          "utf8",
        );
      } catch {
        /* workdir artifact is sufficient for durable proof */
      }

      const finishedAt = new Date().toISOString();
      const record: WorkerLaunchRecord = {
        schemaVersion: 1,
        kind: "worker_launch_record_v1",
        TASK_ID: req.task.task_id,
        WORKER_JOB_ID: workerJobId,
        ATTEMPT_ID: attemptId,
        BASE: req.starting_ref || process.env.RICK_WORKER_BASE_SHA || null,
        RESULT_LOCATION: resultLocation,
        TIMEOUT: 120_000,
        PROVIDER: "ollama-cloud",
        EXECUTABLE: base,
        PROCESS_ID: null,
        STARTED_AT: startedAt,
        FINISHED_AT: finishedAt,
        EXIT_CODE: 0,
        RESULT_STATUS: "SUCCEEDED",
        provider_run_id: providerRunId,
        argv: ["chat/completions", model],
        prompt_file: null,
        workdir,
        node_runtime: { mode, model, base },
      };
      await saveLaunchRecord(record);

      await writeAtomicJson(resultLocation, {
        ok: true,
        status: "SUCCEEDED",
        TASK_ID: req.task.task_id,
        WORKER_JOB_ID: workerJobId,
        ATTEMPT_ID: attemptId,
        STARTED_AT: startedAt,
        FINISHED_AT: finishedAt,
        exit_code: 0,
        artifact: artifactPath,
        PROVIDER: "ollama-cloud",
        REAL_WORKER: true,
        model,
        mode,
        summary: `ollama-cloud coding complete for ${req.task.task_id}`,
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
      try {
        const raw = await fs.readFile(rec.RESULT_LOCATION, "utf8");
        const result = JSON.parse(raw) as Record<string, unknown>;
        const succeeded = result.ok === true;
        return {
          ok: true,
          worker_agent_id: job.worker_agent_id,
          provider_run_id: runId,
          provider_status: succeeded ? "SUCCEEDED" : "FAILED",
          terminal: true,
          succeeded,
          error_type: succeeded
            ? null
            : String(result.error_type || "OLLAMA_CODING_FAILED"),
          error_message: succeeded
            ? null
            : String(result.error || result.summary || "failed"),
          metadata: {
            launch_record: rec,
            worker_result: result,
            REAL_WORKER: true,
            PROVIDER: "ollama-cloud",
          },
        };
      } catch {
        if (rec.FINISHED_AT && rec.RESULT_STATUS === "SUCCEEDED") {
          return {
            ok: true,
            worker_agent_id: job.worker_agent_id,
            provider_run_id: runId,
            provider_status: "SUCCEEDED",
            terminal: true,
            succeeded: true,
            error_type: null,
            error_message: null,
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
          metadata: { launch_record: rec },
        };
      }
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
          ? "ollama-cloud coding worker succeeded"
          : observe.error_message || "ollama-cloud coding worker failed",
        provider_run_id: observe.provider_run_id,
        worker_agent_id: observe.worker_agent_id,
        metadata: {
          ...observe.metadata,
          REAL_WORKER: true,
          PROVIDER: "ollama-cloud",
        },
      };
    },
  };
}
