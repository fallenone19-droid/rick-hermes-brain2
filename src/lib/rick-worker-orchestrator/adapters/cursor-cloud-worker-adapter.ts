/**
 * Real Cursor Cloud Agents API adapter (v1).
 * Secrets never logged. Live launch gated by RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED=1.
 */
import { fetchWithTimeout } from "../../external-call";
import type { WorkerAdapter } from "../worker-adapter";
import {
  assertNoSecretLeak,
  cursorLiveLaunchEnabled,
} from "../walls";
import type {
  LaunchRequest,
  LaunchResult,
  ObserveResult,
  NormalizedWorkerResult,
  WorkerJob,
} from "../types";
import { CURSOR_CHEAP_MODEL_ID } from "../cursor-model";

function cursorModelBody(req: LaunchRequest): {
  id: string;
  params?: Array<{ id: string; value: string }>;
} {
  if (req.cursor_model?.id) return req.cursor_model;
  return { id: CURSOR_CHEAP_MODEL_ID, params: [{ id: "fast", value: "false" }] };
}

export const DEFAULT_CURSOR_AGENT_ID =
  "bc-d76fcb4f-44a3-4612-8599-9389ed284b54";

/** Repo the cloud agent clones. A new agent is created per task. */
export const CURSOR_CLOUD_REPO_URL =
  "https://origin.cursor.com/git/michael-hall/rick-hermes-brain2";

export function cursorAgentDisplayName(roadmapItem: string): string {
  const name = `rick: ${roadmapItem}`.replace(/\s+/g, " ").trim();
  return name.slice(0, 100);
}

const API_BASE = "https://api.cursor.com/v1";

export type CursorApiTransport = {
  request(opts: {
    method: string;
    path: string;
    body?: unknown;
  }): Promise<{ status: number; json: unknown }>;
};

function basicAuthHeader(apiKey: string): string {
  return `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`;
}

export function createCursorApiTransport(
  env: NodeJS.ProcessEnv = process.env,
): CursorApiTransport {
  return {
    async request({ method, path: p, body }) {
      const key = env.CURSOR_API_KEY;
      if (!key) {
        return {
          status: 401,
          json: { error: { message: "CURSOR_API_KEY missing" } },
        };
      }
      const res = await fetchWithTimeout(
        `${API_BASE}${p}`,
        {
          method,
          headers: {
            Authorization: basicAuthHeader(key),
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        },
        Number(env.RICK_CURSOR_API_TIMEOUT_MS) || 30_000,
        "Cursor API",
      );
      let json: unknown = null;
      try {
        json = await res.json();
      } catch {
        json = { error: { message: "non-json response" } };
      }
      return { status: res.status, json };
    },
  };
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

function terminalFromStatus(status: string | null): {
  terminal: boolean;
  succeeded: boolean | null;
} {
  const s = (status || "").toUpperCase();
  if (["FINISHED", "COMPLETED", "SUCCESS", "SUCCEEDED"].includes(s)) {
    return { terminal: true, succeeded: true };
  }
  if (["FAILED", "ERROR", "CANCELLED", "CANCELED", "EXPIRED"].includes(s)) {
    return { terminal: true, succeeded: false };
  }
  if (["RUNNING", "CREATING", "QUEUED", "PENDING"].includes(s)) {
    return { terminal: false, succeeded: null };
  }
  return { terminal: false, succeeded: null };
}

export function createCursorCloudWorkerAdapter(opts?: {
  transport?: CursorApiTransport;
  env?: NodeJS.ProcessEnv;
  defaultAgentId?: string;
  /** When false, canHandle returns false (Cursor removal scenario). */
  enabled?: boolean;
}): WorkerAdapter {
  const env = opts?.env || process.env;
  const transport = opts?.transport || createCursorApiTransport(env);
  const defaultAgentId = opts?.defaultAgentId || DEFAULT_CURSOR_AGENT_ID;
  const enabled = opts?.enabled !== false;

  return {
    id: "cursor-cloud",
    provider: "cursor-cloud",
    async canHandle() {
      if (!enabled) return false;
      if (!env.CURSOR_API_KEY) return false;
      // NO_SPEND: do not claim handleability when live launch is disabled —
      // allows mock / other adapters to be selected instead of spin-failing.
      if (!cursorLiveLaunchEnabled(env)) return false;
      return true;
    },
    async launch(req: LaunchRequest): Promise<LaunchResult> {
      if (!enabled) {
        return {
          ok: false,
          worker_agent_id: null,
          provider_run_id: null,
          state: "FAILED_TERMINAL",
          error_type: "NO_COMPATIBLE_WORKER_AVAILABLE",
          error_message: "cursor-cloud adapter disabled",
          raw_status: null,
        };
      }
      if (!cursorLiveLaunchEnabled(env)) {
        return {
          ok: false,
          worker_agent_id: null,
          provider_run_id: null,
          state: "FAILED_TERMINAL",
          error_type: "LIVE_LAUNCH_DISABLED",
          error_message:
            "Set RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED=1 for real provider launch (NO_SPEND wall)",
          raw_status: null,
        };
      }
      // A caller-owned agent id is a resume of that same task. A new task
      // always creates its own agent. Never follow up on the shared FAC agent.
      if (req.preferred_agent_id) {
        const agentId = req.preferred_agent_id;
        const follow = await transport.request({
          method: "POST",
          path: `/agents/${encodeURIComponent(agentId)}/runs`,
          body: {
            prompt: { text: req.prompt_text },
            model: cursorModelBody(req),
          },
        });
        if (follow.status === 200 || follow.status === 201) {
          const body = asRecord(follow.json);
          const run = asRecord(body.run) || body;
          const runId = String(run.id || body.id || "") || null;
          return {
            ok: Boolean(runId),
            worker_agent_id: agentId,
            provider_run_id: runId,
            state: "RUNNING",
            error_type: null,
            error_message: null,
            raw_status: String(run.status || "RUNNING"),
          };
        }
        if (follow.status === 409) {
          return {
            ok: false,
            worker_agent_id: agentId,
            provider_run_id: null,
            state: "FAILED_RETRYABLE",
            error_type: "AGENT_BUSY",
            error_message:
              "agent busy — retry later; do not bind unbound latest run",
            raw_status: "BUSY",
          };
        }
        const err = asRecord(asRecord(follow.json).error);
        return {
          ok: false,
          worker_agent_id: agentId,
          provider_run_id: null,
          state: "FAILED_RETRYABLE",
          error_type: `HTTP_${follow.status}`,
          error_message: assertNoSecretLeak(
            String(err.message || "cursor launch failed"),
          ),
          raw_status: null,
        };
      }
      const created = await transport.request({
        method: "POST",
        path: "/agents",
        body: {
          name: cursorAgentDisplayName(req.task.roadmap_item),
          prompt: { text: req.prompt_text },
          repos: [
            {
              url: req.repo_url || CURSOR_CLOUD_REPO_URL,
              startingRef: req.starting_ref || "main",
            },
          ],
          autoCreatePR: true,
          model: cursorModelBody(req),
        },
      });
      if (created.status === 200 || created.status === 201) {
        const body = asRecord(created.json);
        const agent = asRecord(body.agent);
        const run = asRecord(body.run);
        const agentId = String(agent.id || "") || null;
        const runId = String(run.id || "") || null;
        return {
          ok: Boolean(agentId && runId),
          worker_agent_id: agentId,
          provider_run_id: runId,
          state: "RUNNING",
          error_type: null,
          error_message: null,
          raw_status: String(run.status || "RUNNING"),
        };
      }
      const err = asRecord(asRecord(created.json).error);
      return {
        ok: false,
        worker_agent_id: null,
        provider_run_id: null,
        state: "FAILED_RETRYABLE",
        error_type: `HTTP_${created.status}`,
        error_message: assertNoSecretLeak(
          String(err.message || "cursor agent create failed"),
        ),
        raw_status: null,
      };
    },
    async observe(job: WorkerJob): Promise<ObserveResult> {
      const agentId = job.worker_agent_id || defaultAgentId;
      if (job.provider_run_id) {
        const r = await transport.request({
          method: "GET",
          path: `/agents/${encodeURIComponent(agentId)}/runs/${encodeURIComponent(job.provider_run_id)}`,
        });
        if (r.status === 200) {
          const run = asRecord(r.json);
          const status = String(run.status || "");
          const term = terminalFromStatus(status);
          return {
            ok: true,
            worker_agent_id: agentId,
            provider_run_id: job.provider_run_id,
            provider_status: status,
            terminal: term.terminal,
            succeeded: term.succeeded,
            error_type: null,
            error_message: null,
            metadata: { source: "get_run" },
          };
        }
      }
      const a = await transport.request({
        method: "GET",
        path: `/agents/${encodeURIComponent(agentId)}`,
      });
      if (a.status !== 200) {
        return {
          ok: false,
          worker_agent_id: agentId,
          provider_run_id: job.provider_run_id,
          provider_status: null,
          terminal: false,
          succeeded: null,
          error_type: `HTTP_${a.status}`,
          error_message: "agent observe failed",
          metadata: {},
        };
      }
      const ag = asRecord(a.json);
      const latest = ag.latestRunId ? String(ag.latestRunId) : null;
      return {
        ok: true,
        worker_agent_id: String(ag.id || agentId),
        provider_run_id: latest || job.provider_run_id,
        provider_status: String(ag.status || ""),
        terminal: false,
        succeeded: null,
        error_type: null,
        error_message: null,
        metadata: { source: "get_agent" },
      };
    },
    async reconcile(job: WorkerJob): Promise<ObserveResult> {
      return this.observe(job);
    },
    normalizeResult(job: WorkerJob, observe: ObserveResult): NormalizedWorkerResult {
      return {
        worker_job_id: job.worker_job_id,
        task_id: job.task_id,
        succeeded: Boolean(observe.succeeded),
        retryable: observe.succeeded === false,
        summary: assertNoSecretLeak(
          observe.succeeded
            ? `cursor run ${observe.provider_run_id} succeeded`
            : `cursor run ${observe.provider_run_id} status=${observe.provider_status}`,
        ),
        provider_run_id: observe.provider_run_id,
        worker_agent_id: observe.worker_agent_id,
        metadata: observe.metadata,
      };
    },
  };
}

/** Secret-free probe of known durable agent (no launch / no spend). */
export async function probeCursorAgent(
  agentId: string = DEFAULT_CURSOR_AGENT_ID,
  transport?: CursorApiTransport,
): Promise<{
  ok: boolean;
  agent_id: string | null;
  status: string | null;
  latest_run_id: string | null;
  error: string | null;
}> {
  const t = transport || createCursorApiTransport();
  const r = await t.request({
    method: "GET",
    path: `/agents/${encodeURIComponent(agentId)}`,
  });
  if (r.status !== 200) {
    return {
      ok: false,
      agent_id: agentId,
      status: null,
      latest_run_id: null,
      error: `HTTP_${r.status}`,
    };
  }
  const ag = asRecord(r.json);
  return {
    ok: true,
    agent_id: String(ag.id || agentId),
    status: String(ag.status || ""),
    latest_run_id: ag.latestRunId ? String(ag.latestRunId) : null,
    error: null,
  };
}
