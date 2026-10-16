/**
 * Fills the cost ledger from records the loop really writes, instead of values somebody typed:
 *  - worker job records (state, model, requested/started/finished times, pull request number)
 *  - inspections (Claude usage: tokens and list-price cost, per pull request)
 * Dollars Cursor does not report stay null. Nothing here guesses a model tier, a cache hit or a night batch.
 */
import fs from "node:fs";
import path from "node:path";
import { ROADMAP_ITEM } from "./contracts";
import { appendFinishedProductCost, readLedgerLines } from "./ledger";

type WorkerJob = {
  worker_job_id?: string;
  roadmap_item?: string;
  state?: string;
  started_at?: string | null;
  finished_at?: string | null;
  attempt?: number;
  result_metadata?: { cursor_model?: string; pr_number?: number } | null;
};

function minutesBetween(a?: string | null, b?: string | null): number | null {
  const s = Date.parse(a ?? "");
  const e = Date.parse(b ?? "");
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return null;
  return Math.round(((e - s) / 60_000) * 10) / 10;
}

function readJobs(jobsDir: string): WorkerJob[] {
  let names: string[] = [];
  try {
    names = fs.readdirSync(jobsDir).filter((n) => n.endsWith(".json"));
  } catch {
    return [];
  }
  const out: WorkerJob[] = [];
  for (const n of names) {
    try {
      out.push(JSON.parse(fs.readFileSync(path.join(jobsDir, n), "utf8")) as WorkerJob);
    } catch {
      /* skip unreadable records */
    }
  }
  return out;
}

export type SyncResult = { workerLinesAdded: number; inspectorLinesAdded: number; alreadyRecorded: number };

/** Idempotent: a job or inspection already in the ledger is not added twice. */
export function syncLedgerFromRealRecords(opts: { hermesHome: string; jobsDir: string }): SyncResult {
  const have = new Set(readLedgerLines(opts.hermesHome).map((l) => l.productId));
  const result: SyncResult = { workerLinesAdded: 0, inspectorLinesAdded: 0, alreadyRecorded: 0 };

  for (const job of readJobs(opts.jobsDir)) {
    // Failed and cancelled runs are recorded too: the time they used is the clearest waste.
    if (!job.worker_job_id || !job.state || !/^(SUCCEEDED|CANCELLED|FAILED_TERMINAL|FAILED_RETRYABLE)$/.test(job.state)) continue;
    const id = `worker:${job.worker_job_id}`;
    if (have.has(id)) {
      result.alreadyRecorded += 1;
      continue;
    }
    const model = job.result_metadata?.cursor_model;
    appendFinishedProductCost(opts.hermesHome, {
      recordedAt: job.finished_at ?? undefined,
      productId: id,
      productKind: job.roadmap_item ?? "worker-job",
      title: job.result_metadata?.pr_number ? `pull request ${job.result_metadata.pr_number} (${job.roadmap_item ?? "worker job"})` : (job.roadmap_item ?? id),
      units: 1,
      estimatedUsd: null,
      breakdown: { apiUsd: null, platformFeesUsd: null, humanMinutes: null, notes: "Cursor does not report dollars per run; only the real run time is recorded." },
      modelSteps: model ? [{ step: "worker", model, location: "cloud", costTier: null, premiumRequested: null }] : [],
      pipelineId: job.roadmap_item ?? null,
      oneOffScript: null,
      usedFreeTools: null,
      promptCacheReuse: null,
      scheduledNightBatch: null,
      source: "worker_job",
      jobState: job.state,
      workerMinutes: minutesBetween(job.started_at, job.finished_at),
    });
    have.add(id);
    result.workerLinesAdded += 1;
  }

  let usage: Array<{ pr: number; model: string; tokensIn: number; tokensOut: number; costUsd: number | null; inspectedAt: string }> = [];
  try {
    usage = fs.readFileSync(path.join(opts.hermesHome, "rick-inspections", "usage.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  } catch {
    usage = [];
  }
  for (const u of usage) {
    const id = `inspection:${u.pr}:${u.inspectedAt}`;
    if (have.has(id)) {
      result.alreadyRecorded += 1;
      continue;
    }
    appendFinishedProductCost(opts.hermesHome, {
      recordedAt: u.inspectedAt,
      productId: id,
      productKind: "inspection",
      title: `inspection of pull request ${u.pr}`,
      units: 1,
      estimatedUsd: null,
      breakdown: { apiUsd: null, platformFeesUsd: null, humanMinutes: null, notes: "Claude usage at list price; the Claude plan is flat-rate, so this is usage, not a bill." },
      modelSteps: u.model ? [{ step: "inspect", model: u.model, location: "cloud", costTier: null, premiumRequested: null }] : [],
      pipelineId: null,
      oneOffScript: null,
      usedFreeTools: null,
      promptCacheReuse: null,
      scheduledNightBatch: null,
      source: "inspector",
      inspectorUsd: u.costUsd ?? null,
      inspectorTokens: (u.tokensIn ?? 0) + (u.tokensOut ?? 0),
    });
    have.add(id);
    result.inspectorLinesAdded += 1;
  }
  void ROADMAP_ITEM;
  return result;
}
