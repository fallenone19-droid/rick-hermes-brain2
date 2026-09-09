/**
 * PENDING_REVIEW.json — chat-independent review resume contract.
 */
import path from "node:path";
import type { ReviewDecision } from "@/lib/rick-dev-review/contracts";
import { writeAtomicJson } from "./atomic";
import { DEV_ROOT, readJson } from "./persistence";

export const PENDING_REVIEW_PATH = path.join(DEV_ROOT, "PENDING_REVIEW.json");

export type PendingReviewStatus =
  | "NOT_REQUIRED"
  | "READY"
  | "SUBMITTED"
  | "APPROVED"
  | "NEEDS_REPAIR"
  | "HUMAN_REVIEW_REQUIRED"
  | "PROVIDER_UNAVAILABLE"
  | "QUOTA_PAUSED"
  | "INVALID_RESPONSE"
  | "APPLIED";

export type PendingReview = {
  reviewId: string | null;
  stageId: string | null;
  stopPacketHash: string | null;
  requestHash: string | null;
  artifactHashes: string[];
  provider: string | null;
  requestedModel: string | null;
  status: PendingReviewStatus;
  attemptCount: number;
  createdAt: string | null;
  lastAttemptAt: string | null;
  deterministicValidationStatus: string | null;
  structuredDecision: ReviewDecision | null;
  reviewApplied: boolean;
  idempotencyKey: string | null;
  runId: string | null;
};

export function emptyPendingReview(
  partial?: Partial<PendingReview>,
): PendingReview {
  return {
    reviewId: null,
    stageId: null,
    stopPacketHash: null,
    requestHash: null,
    artifactHashes: [],
    provider: null,
    requestedModel: null,
    status: "NOT_REQUIRED",
    attemptCount: 0,
    createdAt: null,
    lastAttemptAt: null,
    deterministicValidationStatus: null,
    structuredDecision: null,
    reviewApplied: false,
    idempotencyKey: null,
    runId: null,
    ...partial,
  };
}

export async function loadPendingReview(): Promise<PendingReview> {
  const existing = await readJson<PendingReview>(PENDING_REVIEW_PATH);
  if (!existing) return emptyPendingReview();
  return emptyPendingReview(existing);
}

export async function savePendingReview(pr: PendingReview): Promise<void> {
  await writeAtomicJson(PENDING_REVIEW_PATH, pr);
}

export async function clearPendingReview(): Promise<void> {
  await savePendingReview(emptyPendingReview());
}

export function isReviewTerminal(status: PendingReviewStatus): boolean {
  return (
    status === "APPLIED" ||
    status === "APPROVED" ||
    status === "NOT_REQUIRED" ||
    status === "NEEDS_REPAIR" ||
    status === "HUMAN_REVIEW_REQUIRED" ||
    status === "INVALID_RESPONSE"
  );
}

export function isReviewResumable(status: PendingReviewStatus): boolean {
  return (
    status === "READY" ||
    status === "SUBMITTED" ||
    status === "PROVIDER_UNAVAILABLE" ||
    status === "QUOTA_PAUSED"
  );
}
