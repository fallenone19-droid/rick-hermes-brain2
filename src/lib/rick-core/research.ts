/**
 * Research queue (Phase 0 stub + Phase 2 promotion).
 * Phase 0 tools only enqueue. Phase 2 `research_run` / `promoteQueuedResearch`
 * execute the engine and mark entries done.
 */

import fs from "node:fs/promises";
import path from "node:path";

const QUEUE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-research-queue.json",
);

export type ResearchRequest = {
  id: string;
  question: string;
  lane?: string;
  status: "queued" | "blocked_phase" | "done";
  note: string;
  createdAt: string;
  completedAt?: string;
};

type Store = { version: 1; requests: ResearchRequest[] };

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(QUEUE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Store;
    return { version: 1, requests: parsed.requests ?? [] };
  } catch {
    return { version: 1, requests: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(QUEUE_PATH), { recursive: true });
  await fs.writeFile(QUEUE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

/** Queue a research question for Phase 2 — does not execute research. */
export async function queueResearchQuestion(opts: {
  question: string;
  lane?: string;
}): Promise<ResearchRequest> {
  const store = await load();
  const req: ResearchRequest = {
    id: `rq_${Date.now().toString(36)}`,
    question: opts.question.trim(),
    lane: opts.lane,
    status: "queued",
    note: "Queued for Phase 2 Research Engine. Phase 0 only stores the ask.",
    createdAt: new Date().toISOString(),
  };
  store.requests.push(req);
  await save(store);
  return req;
}

/**
 * Web research capability hook.
 * Phase 0: records the ask and returns a gated response.
 * Phase 2 will replace this with real source collection + scoring.
 */
export async function webResearchHook(opts: {
  query: string;
  lane?: string;
}): Promise<{
  phase: "PHASE_0_STUB";
  executed: false;
  message: string;
  queued: ResearchRequest;
}> {
  const queued = await queueResearchQuestion({
    question: opts.query,
    lane: opts.lane ?? "general",
  });
  return {
    phase: "PHASE_0_STUB",
    executed: false,
    message:
      "Web research is a Phase 2 capability. Your query was queued for the Research Engine — no live fetch ran.",
    queued,
  };
}

export async function listResearchQueue(): Promise<ResearchRequest[]> {
  const store = await load();
  return store.requests;
}

/** Mark a queued request completed after a Phase 2 research run. */
export async function markResearchDone(
  id: string,
  opts?: { note?: string },
): Promise<ResearchRequest | null> {
  const store = await load();
  const req = store.requests.find((r) => r.id === id);
  if (!req) return null;
  req.status = "done";
  req.completedAt = new Date().toISOString();
  if (opts?.note) req.note = opts.note;
  await save(store);
  return req;
}

export function formatResearchRequest(req: ResearchRequest): string {
  return `Research ${req.id} [${req.status}] ${req.lane ?? "general"}: ${req.question} — ${req.note}`;
}
