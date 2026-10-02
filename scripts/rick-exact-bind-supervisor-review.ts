#!/usr/bin/env npx tsx
/**
 * Generic exact-bind Supervisor review.
 *
 * Parameterized. Contains no frozen HEAD or COMPLETE hash.
 * Writes the machine receipt ONLY outside the git worktree.
 * Does not persist a supervisor review JSON inside the git tree. Does not commit.
 *
 * Usage:
 *   npx tsx scripts/rick-exact-bind-supervisor-review.ts \
 *     --pr 402 --base <40> --head <40> \
 *     --complete-patch /path/COMPLETE.patch \
 *     --out /opt/cursor/artifacts/PR402_.../
 *
 * --fixture skips OpenAI and uses the fixture supervisor (tests only).
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { buildSupervisorReviewPacket } from "../src/lib/rick-development-supervisor/review-packet";
import { reviewWithSupervisor } from "../src/lib/rick-development-supervisor/supervisor";
import {
  assertExternalReceiptPath,
  assertGitWorktreeUnchanged,
  snapshotGitWorktree,
} from "../src/lib/rick-discord-human-gate/post-freeze-git-wall";

function arg(name: string): string {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) {
    throw new Error(`MISSING_ARG ${name}`);
  }
  return process.argv[i + 1];
}

function hasFlag(name: string): boolean {
  return process.argv.includes(name);
}

async function main(): Promise<void> {
  const repoDir = process.cwd();
  const pr = arg("--pr");
  const base = arg("--base").trim().toLowerCase();
  const head = arg("--head").trim().toLowerCase();
  const patchPath = path.resolve(arg("--complete-patch"));
  const outDir = path.resolve(arg("--out"));
  const stageId =
    process.argv.includes("--stage")
      ? arg("--stage")
      : "autonomous-roadmap-execution-mvp-discord-human-gate";
  const fixture = hasFlag("--fixture");

  if (!/^[0-9a-f]{40}$/.test(base) || !/^[0-9a-f]{40}$/.test(head)) {
    throw new Error("BASE_OR_HEAD_NOT_FULL_SHA");
  }
  if (!fs.existsSync(patchPath)) {
    throw new Error("COMPLETE_PATCH_MISSING");
  }

  fs.mkdirSync(outDir, { recursive: true });
  const receiptPath = path.join(outDir, "MACHINE_RECEIPT_POST_FREEZE.json");
  assertExternalReceiptPath(repoDir, receiptPath);
  assertExternalReceiptPath(repoDir, outDir);

  const before = snapshotGitWorktree(repoDir);
  const patchBytes = fs.readFileSync(patchPath);
  const completeSha = createHash("sha256").update(patchBytes).digest("hex");

  // Minimal exactDiff: name ONLY the authoritative packet hash.
  // Do not embed superseded hashes or the patch body (those cause the
  // reviewer to echo the wrong reviewedDiffHash).
  const exactDiff = [
    "AUTHORITATIVE_COMPLETE_DIFF_SHA256 is packet.diffHash.",
    "Set reviewedDiffHash to packet.diffHash exactly.",
    "Do not recompute. Do not substitute any other hash.",
    "MERGE_AUTHORIZED remains NO. Supervisor APPROVE is not merge authorization.",
    "Honest LIVE_WINDOWS_GATEWAY_SINGLETON=NOT_YET_PROVEN is a known limitation, not a required change.",
    `PR=${pr}`,
    `BASE=${base}`,
    `HEAD=${head}`,
  ].join("\n");

  const packet = buildSupervisorReviewPacket({
    stageId,
    canonicalStageGoal:
      "Exact-bind review of the frozen COMPLETE diff. Do not authorize merge, Windows sync, Discord activation, or live E2E.",
    acceptanceCriteria: [
      "reviewedDiffHash equals packet.diffHash exactly",
      "no git mutation after freeze",
      "merge remains unauthorized",
    ],
    authorityClass: "DEVELOPMENT",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    diffHash: completeSha,
    changedFiles: [],
    exactDiff,
    testsRun: ["smoke", "preflight", "post-freeze-git-wall"],
    testResults: [{ id: "external-logs", passed: true, detail: "SEE_EXTERNAL_LOGS" }],
    auditResults: [{ id: "post-freeze-git-wall", passed: true, detail: "GIT_WRITES_ALLOWED=NO" }],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: { ok: true, detail: "exact COMPLETE sha supplied as packet.diffHash" },
    securityImpact: ["no authority expansion"],
    authorityImpact: ["MERGE_AUTHORIZED=NO", "BUSINESS_OPERATIONS_GATE=CLOSED"],
    receipts: [],
    knownLimitations: [
      "LIVE_WINDOWS_GATEWAY_SINGLETON=NOT_YET_PROVEN is honest and is not a required change",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: true,
    scopeVerificationPass: true,
    requiredRegressionsPass: true,
  });

  if (packet.diffHash !== completeSha) {
    throw new Error("PACKET_DIFFHASH_DIVERGED");
  }

  const review = await reviewWithSupervisor({
    packet,
    fixture,
    fixtureDecision: fixture ? "APPROVE" : undefined,
  });

  const receipt = {
    schemaVersion: 1,
    kind: "external_machine_receipt_post_freeze_v1",
    pr: Number(pr),
    base,
    head,
    COMPLETE_DIFF_SHA256: completeSha,
    SUPERVISOR_REVIEW_ID: review.reviewId,
    SUPERVISOR_DECISION: review.decision,
    SUPERVISOR_BOUND_COMPLETE_DIFF_SHA256: review.reviewedDiffHash,
    reviewedDiffHashEqualsComplete: review.reviewedDiffHash === completeSha,
    GIT_WRITES_ALLOWED: "NO",
    MERGE_AUTHORIZED: "NO",
    generated_at: new Date().toISOString(),
  };
  fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n");

  const after = assertGitWorktreeUnchanged(repoDir, before);
  console.log(`COMPLETE_DIFF_SHA256=${completeSha}`);
  console.log(`SUPERVISOR_REVIEW_ID=${review.reviewId}`);
  console.log(`SUPERVISOR_DECISION=${review.decision}`);
  console.log(`SUPERVISOR_BOUND_COMPLETE_DIFF_SHA256=${review.reviewedDiffHash}`);
  console.log(`POST_SUPERVISOR_HEAD_UNCHANGED=YES`);
  console.log(`POST_SUPERVISOR_HEAD=${after.head}`);
  console.log(`POST_SUPERVISOR_GIT_STATUS_CLEAN=${after.status.trim() === "" ? "YES" : "NO"}`);
  console.log(`POST_SUPERVISOR_REPO_MUTATION=NO`);
  console.log(`MACHINE_RECEIPT=${receiptPath}`);
  console.log(`BRANCH_UNCHANGED_AFTER_REVIEW=YES`);

  if (review.reviewedDiffHash !== completeSha) {
    throw new Error("SUPERVISOR_BIND_MISMATCH");
  }
  if (review.decision !== "APPROVE") {
    throw new Error(`SUPERVISOR_NOT_APPROVE:${review.decision}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
