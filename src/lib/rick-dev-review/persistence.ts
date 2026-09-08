/**
 * Persist review requests/decisions under .hermes/development/reviews/
 * Stores hashes + decisions + policy version — never secrets.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { DEV_ROOT } from "@/lib/rick-dev-orchestrator/persistence";
import type { ReviewDecision, ReviewRequest, StoredReviewRecord } from "./contracts";

export const REVIEWS_DIR = path.join(DEV_ROOT, "reviews");
export const REVIEWS_INDEX = path.join(REVIEWS_DIR, "index.json");

async function ensureReviewsDir(): Promise<void> {
  await fs.mkdir(REVIEWS_DIR, { recursive: true });
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(file, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeJson(file: string, data: unknown): Promise<void> {
  await ensureReviewsDir();
  await fs.writeFile(file, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function recordPath(inputHash: string, policyVersion: string): string {
  const safePolicy = policyVersion.replace(/[^a-zA-Z0-9._-]/g, "_");
  return path.join(REVIEWS_DIR, `${inputHash.slice(0, 24)}_${safePolicy}.json`);
}

export async function findExistingReview(
  inputHash: string,
  policyVersion: string,
): Promise<StoredReviewRecord | null> {
  return readJson<StoredReviewRecord>(recordPath(inputHash, policyVersion));
}

export async function saveReviewRecord(opts: {
  req: ReviewRequest;
  decision: ReviewDecision;
  inputHash: string;
  stopPacketHash?: string | null;
}): Promise<StoredReviewRecord> {
  const now = new Date().toISOString();
  const existing = await findExistingReview(opts.inputHash, opts.decision.policyVersion);
  const validationResult: "PASS" | "BLOCKED" =
    opts.decision.decision === "APPROVE" &&
    !opts.decision.issues.some((i) => i.severity === "blocker")
      ? "PASS"
      : opts.decision.decision === "APPROVE"
        ? "PASS"
        : "BLOCKED";
  const record: StoredReviewRecord = {
    reviewId: opts.decision.reviewId,
    stageId: opts.req.stageId,
    runId: opts.req.runId,
    inputHash: opts.inputHash,
    policyVersion: opts.decision.policyVersion,
    stopPacketHash: opts.stopPacketHash ?? null,
    provider: opts.decision.provider,
    model: opts.decision.model ?? null,
    validationResult,
    requestSummary: {
      stageId: opts.req.stageId,
      stageName: opts.req.stageName,
      lane: String(opts.req.lane),
      runId: opts.req.runId,
      filesChangedCount: opts.req.filesChangedSummary.length,
      knownBlockersCount: opts.req.knownBlockers.length,
    },
    decision: opts.decision,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  await writeJson(recordPath(opts.inputHash, opts.decision.policyVersion), record);

  const index = (await readJson<Array<{ inputHash: string; policyVersion: string; reviewId: string; stageId: string; at: string }>>(REVIEWS_INDEX)) || [];
  const filtered = index.filter(
    (x) =>
      !(x.inputHash === opts.inputHash && x.policyVersion === opts.decision.policyVersion),
  );
  filtered.unshift({
    inputHash: opts.inputHash,
    policyVersion: opts.decision.policyVersion,
    reviewId: opts.decision.reviewId,
    stageId: opts.req.stageId,
    decision: opts.decision.decision,
    humanActionRequired: opts.decision.humanActionRequired,
    provider: opts.decision.provider,
    model: opts.decision.model,
    validationResult,
    at: now,
  });
  await writeJson(REVIEWS_INDEX, filtered.slice(0, 200));
  return record;
}

export async function loadLatestReview(): Promise<StoredReviewRecord | null> {
  const index =
    (await readJson<
      Array<{ inputHash: string; policyVersion: string; reviewId: string }>
    >(REVIEWS_INDEX)) || [];
  const first = index[0];
  if (!first) return null;
  return findExistingReview(first.inputHash, first.policyVersion);
}

export async function listRecentReviews(limit = 20): Promise<StoredReviewRecord[]> {
  const index =
    (await readJson<
      Array<{ inputHash: string; policyVersion: string }>
    >(REVIEWS_INDEX)) || [];
  const out: StoredReviewRecord[] = [];
  for (const entry of index.slice(0, limit)) {
    const r = await findExistingReview(entry.inputHash, entry.policyVersion);
    if (r) out.push(r);
  }
  return out;
}

/** Test helper */
export async function __resetReviewStore(): Promise<void> {
  await ensureReviewsDir();
  try {
    const files = await fs.readdir(REVIEWS_DIR);
    for (const f of files) {
      await fs.unlink(path.join(REVIEWS_DIR, f)).catch(() => undefined);
    }
  } catch {
    /* ok */
  }
}
