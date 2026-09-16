/**
 * Single-winner closeout claim / lease.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import type { CloseoutClaimRecord, CloseoutLifecycle } from "./types";
import { MECHANICAL_CLOSEOUT_VALIDATOR_VERSION } from "./types";

export const DEFAULT_CLOSEOUT_CLAIMS_DIR =
  ".hermes/development/closeout-claims";

function claimPath(dir: string, claimKey: string): string {
  return path.join(dir, `${claimKey}.json`);
}

export function closeoutClaimKey(opts: {
  stageId: string;
  implementationPr: string | number;
  implementationMergeCommit: string;
  implementationReviewedDiffHash: string;
}): string {
  return createHash("sha256")
    .update(
      [
        opts.stageId,
        String(opts.implementationPr),
        opts.implementationMergeCommit,
        opts.implementationReviewedDiffHash,
      ].join("|"),
    )
    .digest("hex")
    .slice(0, 24);
}

export function tryAcquireCloseoutClaim(opts: {
  stageId: string;
  implementationPr: string | number;
  implementationMergeCommit: string;
  implementationReviewedDiffHash: string;
  openAiReviewId: string;
  expectedBaseCommit: string;
  expectedDurableStateHash: string;
  claimantRunId: string;
  claimsDir?: string;
  nowMs?: number;
  leaseMs?: number;
  lifecycle?: CloseoutLifecycle;
}): { won: boolean; claim: CloseoutClaimRecord; reason: string } {
  const dir = opts.claimsDir || DEFAULT_CLOSEOUT_CLAIMS_DIR;
  fs.mkdirSync(dir, { recursive: true });
  const key = closeoutClaimKey(opts);
  const file = claimPath(dir, key);
  const now = opts.nowMs ?? Date.now();
  const leaseMs = opts.leaseMs ?? 15 * 60 * 1000;

  if (fs.existsSync(file)) {
    const existing = JSON.parse(
      fs.readFileSync(file, "utf8"),
    ) as CloseoutClaimRecord;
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
      existing.claimantRunId === opts.claimantRunId &&
      existing.expectedBaseCommit === opts.expectedBaseCommit &&
      existing.expectedDurableStateHash === opts.expectedDurableStateHash
    ) {
      return { won: true, claim: existing, reason: "same_claimant_reentrant" };
    }
  }

  const claim: CloseoutClaimRecord = {
    claimId: `cclaim_${randomBytes(8).toString("hex")}`,
    stageId: opts.stageId,
    implementationPr: String(opts.implementationPr),
    implementationMergeCommit: opts.implementationMergeCommit,
    implementationReviewedDiffHash: opts.implementationReviewedDiffHash,
    openAiReviewId: opts.openAiReviewId,
    expectedBaseCommit: opts.expectedBaseCommit,
    expectedDurableStateHash: opts.expectedDurableStateHash,
    validatorVersion: MECHANICAL_CLOSEOUT_VALIDATOR_VERSION,
    claimantRunId: opts.claimantRunId,
    claimedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + leaseMs).toISOString(),
    status: "ACTIVE",
    lifecycle: opts.lifecycle || "CLOSEOUT_CLAIMED",
  };

  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(claim, null, 2));
  if (fs.existsSync(file)) {
    try {
      const existing = JSON.parse(
        fs.readFileSync(file, "utf8"),
      ) as CloseoutClaimRecord;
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
      /* overwrite expired/corrupt */
    }
  }
  fs.renameSync(tmp, file);
  return { won: true, claim, reason: "acquired" };
}

export function consumeCloseoutClaim(opts: {
  stageId: string;
  implementationPr: string | number;
  implementationMergeCommit: string;
  implementationReviewedDiffHash: string;
  claimantRunId: string;
  claimsDir?: string;
}): { ok: boolean; reason: string } {
  const dir = opts.claimsDir || DEFAULT_CLOSEOUT_CLAIMS_DIR;
  const key = closeoutClaimKey(opts);
  const file = claimPath(dir, key);
  if (!fs.existsSync(file)) return { ok: false, reason: "no_claim" };
  const existing = JSON.parse(
    fs.readFileSync(file, "utf8"),
  ) as CloseoutClaimRecord;
  if (existing.claimantRunId !== opts.claimantRunId) {
    return { ok: false, reason: "not_claim_owner" };
  }
  existing.status = "CONSUMED";
  existing.lifecycle = "CLOSEOUT_VERIFIED";
  fs.writeFileSync(file, JSON.stringify(existing, null, 2));
  return { ok: true, reason: "consumed" };
}

export function updateCloseoutClaimLifecycle(opts: {
  stageId: string;
  implementationPr: string | number;
  implementationMergeCommit: string;
  implementationReviewedDiffHash: string;
  claimantRunId: string;
  lifecycle: CloseoutLifecycle;
  claimsDir?: string;
}): { ok: boolean; reason: string } {
  const dir = opts.claimsDir || DEFAULT_CLOSEOUT_CLAIMS_DIR;
  const key = closeoutClaimKey(opts);
  const file = claimPath(dir, key);
  if (!fs.existsSync(file)) return { ok: false, reason: "no_claim" };
  const existing = JSON.parse(
    fs.readFileSync(file, "utf8"),
  ) as CloseoutClaimRecord;
  if (existing.claimantRunId !== opts.claimantRunId) {
    return { ok: false, reason: "not_claim_owner" };
  }
  existing.lifecycle = opts.lifecycle;
  fs.writeFileSync(file, JSON.stringify(existing, null, 2));
  return { ok: true, reason: "lifecycle_updated" };
}
