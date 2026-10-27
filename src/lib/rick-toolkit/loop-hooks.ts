import fs from "node:fs";
import path from "node:path";
import type { TaskType } from "@/lib/rick-compute-routing/routing";
import { readLocalWorkerConfig } from "@/lib/rick-local-worker/config";
import { localModelLabel } from "@/lib/rick-worker-orchestrator/adapters/local-agent-worker-adapter";
import { routeWithToolkit } from "./integration";
import { trace } from "./trace";

/**
 * The doctor's one hook into the toolkit (#22 and rick-trace). OBSERVE ONLY: it records what happened and which provider the
 * routing policy would have chosen, and never changes which provider launches a job. Every failure is swallowed: a broken
 * toolkit must never stop a doctor pass.
 */
export type JobLike = { worker_job_id: string; roadmap_item: string; state: string; worker_adapter?: string | null };

export function taskTypeFor(roadmapItem: string): TaskType {
  const item = roadmapItem.toLowerCase();
  if (item.startsWith("loop-")) return "loop_change";
  if (item.includes("sec-") || item.startsWith("rick-sec") || item.includes("security")) return "security";
  if (item.includes("research")) return "research";
  return "code";
}

/** Jobs whose state differs from the last pass, oldest cap first. */
export function changedJobs(jobs: readonly JobLike[], seen: Record<string, string>, max = 20): JobLike[] {
  return jobs.filter((j) => seen[j.worker_job_id] !== j.state).slice(0, max);
}

export function seenPath(hermesHome: string): string {
  return path.join(hermesHome, "rick-toolkit", "trace-seen.json");
}

function readSeen(hermesHome: string): Record<string, string> {
  try {
    return JSON.parse(fs.readFileSync(seenPath(hermesHome), "utf8")) as Record<string, string>;
  } catch {
    return {};
  }
}

/**
 * A local-agent job thinks on rick-3090, not on this PC, so the "is a local model answering?" probe (which asks this PC) does not apply:
 * ask the model server the job really uses (read-only model list, 3 s limit) and say so in the log line.
 */
export async function localAgentCheckLine(hermesHome: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const cfg = readLocalWorkerConfig(hermesHome);
  const label = localModelLabel(cfg);
  const wanted = cfg.model.replace(/^ollama_chat\//, "");
  try {
    const res = await fetchImpl(`${cfg.apiBase.replace(/\/$/, "")}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return `local-agent -> ${label}: the model server answered HTTP ${res.status}`;
    const body = (await res.json()) as { models?: { name?: string }[] };
    const listed = (body.models ?? []).some((m) => String(m.name ?? "").split(":")[0] === wanted);
    return listed ? `local-agent -> ${label}: reachable, model listed (no Cursor or cloud model is used)` : `local-agent -> ${label}: reachable, but ${wanted} is not in its model list`;
  } catch (e) {
    return `local-agent -> ${label}: not reachable (${e instanceof Error ? e.name : "error"})`;
  }
}

export async function recordJobTrace(opts: {
  jobs: readonly JobLike[];
  hermesHome: string;
  repoRoot?: string;
  now?: Date;
  say?: (line: string) => void;
  /** Tests inject the local-model probe; the real one asks the local server (3 s limit). */
  fetchImpl?: typeof fetch;
}): Promise<number> {
  try {
    const firstRun = !fs.existsSync(seenPath(opts.hermesHome));
    const seen = readSeen(opts.hermesHome);
    if (firstRun) {
      // First time: remember today's jobs without replaying their whole history into the trace.
      for (const j of opts.jobs) seen[j.worker_job_id] = j.state;
      fs.mkdirSync(path.dirname(seenPath(opts.hermesHome)), { recursive: true });
      fs.writeFileSync(seenPath(opts.hermesHome), JSON.stringify(seen), "utf8");
      return 0;
    }
    const fresh = changedJobs(opts.jobs, seen);
    for (const job of fresh) {
      try {
        trace({ jobId: job.worker_job_id, event: `job_${job.state.toLowerCase()}`, detail: { roadmapItem: job.roadmap_item, adapter: job.worker_adapter ?? "" } }, { hermesHome: opts.hermesHome, repoRoot: opts.repoRoot, now: opts.now });
        if (!(job.worker_job_id in seen) && ["QUEUED", "LAUNCHING", "RUNNING"].includes(job.state) && job.worker_adapter === "local-agent") {
          opts.say?.(`Provider check for ${job.roadmap_item} (observe only, nothing changed): ${await localAgentCheckLine(opts.hermesHome, opts.fetchImpl)}`);
        } else if (!(job.worker_job_id in seen) && ["QUEUED", "LAUNCHING", "RUNNING"].includes(job.state)) {
          const r = await routeWithToolkit(
            { taskType: taskTypeFor(job.roadmap_item), promptTokens: 8000, localContextWindow: 32768 },
            { repoRoot: opts.repoRoot, hermesHome: opts.hermesHome, jobId: job.worker_job_id, timeoutMs: 3000, fetchImpl: opts.fetchImpl, now: opts.now },
          );
          opts.say?.(`Provider check for ${job.roadmap_item} (observe only, nothing changed): ${r.logLine}`);
        }
        seen[job.worker_job_id] = job.state;
      } catch {
        /* one bad job record must not stop the rest */
      }
    }
    // Keep the file small: forget jobs that are long gone from the store.
    const alive = new Set(opts.jobs.map((j) => j.worker_job_id));
    for (const id of Object.keys(seen)) if (!alive.has(id)) delete seen[id];
    fs.mkdirSync(path.dirname(seenPath(opts.hermesHome)), { recursive: true });
    fs.writeFileSync(seenPath(opts.hermesHome), JSON.stringify(seen), "utf8");
    return fresh.length;
  } catch {
    return 0;
  }
}
