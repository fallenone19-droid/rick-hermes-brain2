/**
 * Durable single-winner merge claim / lease.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import type { MergeClaimRecord } from "./types";

export const DEFAULT_MERGE_CLAIMS_DIR =
  ".hermes/development/merge-claims";

function claimPath(dir: string, claimKey: string): string {
  return path.join(dir, `${claimKey}.json`);
}

export function mergeClaimKey(opts: {
  stageId: string;
  prId: string;
  reviewedDiffHash: string;
}): string {
  return createHash("sha256")
    .update(
      [opts.stageId, opts.prId, opts.reviewedDiffHash].join("|"),
    )
    .digest("hex")
    .slice(0, 24);
}

export function tryAcquireMergeClaim(opts: {
  stageId: string;
  prId: string;
  reviewedDiffHash: string;
  headCommit: string;
  claimantRunId: string;
  claimsDir?: string;
  nowMs?: number;
  leaseMs?: number;
}): { won: boolean; claim: MergeClaimRecord; reason: string } {
  const dir = opts.claimsDir || DEFAULT_MERGE_CLAIMS_DIR;
  fs.mkdirSync(dir, { recursive: true });
  const key = mergeClaimKey(opts);
  const file = claimPath(dir, key);
  const now = opts.nowMs ?? Date.now();
  const leaseMs = opts.leaseMs ?? 15 * 60 * 1000;

  if (fs.existsSync(file)) {
    const existing = JSON.parse(
      fs.readFileSync(file, "utf8"),
    ) as MergeClaimRecord;
    const expired = Date.parse(existing.expiresAt) <= now;
    if (
      !expired &&
      existing.status === "ACTIVE" &&
      existing.claimantRunId !== opts.claimantRunId
    ) {
      return {
        won: false,
        claim: existing,
        reason: "claim_held_by_other_controller",
      };
    }
    if (
      !expired &&
      existing.status === "ACTIVE" &&
      existing.headCommit !== opts.headCommit
    ) {
      return {
        won: false,
        claim: existing,
        reason: "stale_head_invalidates_claim",
      };
    }
    if (
      !expired &&
      existing.status === "ACTIVE" &&
      existing.claimantRunId === opts.claimantRunId &&
      existing.headCommit === opts.headCommit
    ) {
      return { won: true, claim: existing, reason: "same_claimant_reentrant" };
    }
  }

  const claim: MergeClaimRecord = {
    claimId: `mclaim_${randomBytes(8).toString("hex")}`,
    stageId: opts.stageId,
    prId: opts.prId,
    reviewedDiffHash: opts.reviewedDiffHash,
    headCommit: opts.headCommit,
    claimantRunId: opts.claimantRunId,
    claimedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + leaseMs).toISOString(),
    status: "ACTIVE",
  };
  // Atomic-ish write: write temp then rename
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(claim, null, 2));
  // If another writer raced and file exists with different active claimant, lose
  if (fs.existsSync(file)) {
    try {
      const existing = JSON.parse(
        fs.readFileSync(file, "utf8"),
      ) as MergeClaimRecord;
      if (
        existing.status === "ACTIVE" &&
        Date.parse(existing.expiresAt) > now &&
        existing.claimantRunId !== opts.claimantRunId
      ) {
        fs.unlinkSync(tmp);
        return {
          won: false,
          claim: existing,
          reason: "lost_race_to_other_controller",
        };
      }
    } catch {
      /* proceed to overwrite expired/corrupt */
    }
  }
  fs.renameSync(tmp, file);
  return { won: true, claim, reason: "acquired" };
}

export function consumeMergeClaim(opts: {
  stageId: string;
  prId: string;
  reviewedDiffHash: string;
  claimantRunId: string;
  claimsDir?: string;
}): { ok: boolean; reason: string } {
  const dir = opts.claimsDir || DEFAULT_MERGE_CLAIMS_DIR;
  const key = mergeClaimKey(opts);
  const file = claimPath(dir, key);
  if (!fs.existsSync(file)) return { ok: false, reason: "no_claim" };
  const existing = JSON.parse(fs.readFileSync(file, "utf8")) as MergeClaimRecord;
  if (existing.claimantRunId !== opts.claimantRunId) {
    return { ok: false, reason: "not_claim_owner" };
  }
  existing.status = "CONSUMED";
  fs.writeFileSync(file, JSON.stringify(existing, null, 2));
  return { ok: true, reason: "consumed" };
}

export function staleReviewCannotMerge(opts: {
  reviewedDiffHash: string;
  currentHeadDiffHash: string;
  reviewedHeadCommit: string;
  currentHeadCommit: string;
}): { ok: boolean; reason: string } {
  if (opts.reviewedDiffHash !== opts.currentHeadDiffHash) {
    return { ok: false, reason: "diff_hash_changed_after_review" };
  }
  if (opts.reviewedHeadCommit !== opts.currentHeadCommit) {
    return { ok: false, reason: "head_commit_changed_after_review" };
  }
  return { ok: true, reason: "review_still_binds_head" };
}
