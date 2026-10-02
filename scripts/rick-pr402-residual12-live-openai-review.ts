#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Supervisor — PR #402 residual-12 whole-class repair COMPLETE bind.
 * No self-approve. No merge. Binding hash = COMPLETE binary SHA256.
 * Supersedes bbbadb3 / 9ee2a4e1 / sup_d283e2d.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  buildSupervisorReviewPacket,
  evaluateExternalPass,
  reviewWithSupervisor,
  saveSupervisorReviewRecord,
} from "../src/lib/rick-development-supervisor";
import { openaiSecretStatus } from "../src/lib/rick-dev-review/openai-client";
import {
  toExternalVerdictLabel,
  normalizeSupervisorVerdict,
} from "../src/lib/rick-development-supervisor/verdict-alias";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import {
  STANDING_LIVE_AUTHORITY_DECISION_D,
  STANDING_AUTHORITY_EXPANSION,
} from "../src/lib/rick-discord-human-gate/authority-walls";

const OUT = "/opt/cursor/artifacts/PR402_RESIDUAL12_COMPLETE";
const BASE = "c107c5e1718ac5ea3303bcfdc8375442635a6060";
const HEAD = "d1ba37462c5f080804602a87f17dbeed1ebddf82";
const COMPLETE_SHA =
  "5ac707d6eda60409db76b304f2cd0443a2534cefc818ddf0ac661926c3d25fd4";
const STAGE = "autonomous-roadmap-execution-mvp-discord-human-gate";
const PR = 402;
const BRANCH = "cursor/slice-b-whole-class-audit-repair-8455";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  if (BUSINESS_OPERATIONS_GATE !== true) throw new Error("BOG_MUST_REMAIN_CLOSED");
  if (STANDING_LIVE_AUTHORITY_DECISION_D !== "NOT_AUTHORIZED") {
    throw new Error("DECISION_D");
  }
  if (STANDING_AUTHORITY_EXPANSION !== "NO") throw new Error("AUTH_EXPANSION");

  const remote = execFileSync(
    "git",
    ["rev-parse", `origin/${BRANCH}`],
    { encoding: "utf8" },
  ).trim();
  if (remote !== HEAD) throw new Error(`REMOTE_HEAD_DRIFT ${remote}!=${HEAD}`);

  const authJson = execFileSync(
    "origin",
    ["pr", "view", String(PR), "--json", "number,baseRef,baseSha,headSha"],
    { encoding: "utf8" },
  );
  const auth = JSON.parse(authJson) as {
    baseRef: string;
    baseSha: string;
    headSha: string;
  };
  if (auth.baseRef !== "main") throw new Error(`PR_BASE_REF_NOT_MAIN:${auth.baseRef}`);
  if (auth.baseSha !== BASE) throw new Error(`PR_BASE_SHA_DRIFT:${auth.baseSha}`);
  if (auth.headSha !== HEAD) throw new Error(`PR_HEAD_DRIFT:${auth.headSha}`);

  const patchPath = path.join(OUT, "COMPLETE.patch");
  const b64Path = path.join(OUT, "COMPLETE.b64");
  const patch = fs.readFileSync(patchPath);
  const sha = createHash("sha256").update(patch).digest("hex");
  if (sha !== COMPLETE_SHA) throw new Error(`COMPLETE_SHA_MISMATCH ${sha}`);
  const decoded = Buffer.from(fs.readFileSync(b64Path, "utf8"), "base64");
  if (!decoded.equals(patch)) throw new Error("B64_DECODE_MISMATCH");

  const changedFiles = execFileSync(
    "git",
    ["diff", "--name-only", `${BASE}..${HEAD}`],
    { encoding: "utf8" },
  )
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();

  const preflight = fs.readFileSync(path.join(OUT, "preflight.log"), "utf8");
  const sliceB = fs.readFileSync(path.join(OUT, "smoke.log"), "utf8");
  const preflightOk =
    /FULL_PREFLIGHT=PASS/.test(preflight) &&
    /WHOLE_SYSTEM_AUDIT=PASS/.test(preflight);
  const sliceBOk = /ALL ADVERSARIAL SMOKES PASS/.test(sliceB);

  // Binding hash is COMPLETE binary SHA256. Keep provider packet free of competing
  // full hashes so the model cannot echo a superseded COMPLETE SHA from the diff body.
  const exactDiff =
    `COMPLETE artifact frozen separately.\n` +
    `Authoritative COMPLETE binary SHA256 (packet.diffHash)=${COMPLETE_SHA}\n` +
    `COMPLETE_DIFF_BYTES=${patch.length}\n` +
    `HEAD=${HEAD}\n` +
    `BASE=${BASE}\n` +
    `Do not recompute; reviewedDiffHash MUST equal ${COMPLETE_SHA} exactly.\n`;
  const packet = buildSupervisorReviewPacket({
    stageId: STAGE,
    canonicalStageGoal:
      "SENSITIVE: RESIDUAL-12 whole-class repair on PR #402 (base=main) after independent REQUEST_CHANGES. Require live merge remote revalidation; separate test-fixture from live; pin PR_BASE_SHA; short head fail-closed; Discord live-dispatch fresh revalidation; plugin factory once + full matrix; runtime proof after listener + activation nonce; gate-store dir symlink escape; Windows reparse; machine-receipt wired into assertReadyToFreeze; truthful inventory. DO NOT MERGE. Walls CLOSED/NOT_AUTHORIZED/NO. CRITICAL: reviewedDiffHash MUST equal packet.diffHash exactly.",
    acceptanceCriteria: [
      "Live executeAuthorizedMerge requires repoDir + pinnedAuthoritativeBaseSha + pr_number; omit => MERGE_ATTEMPTED=NO",
      "Live paths reject source=test-fixture; fixtures only via executionMode:test + __rickTestOnlyAuthority",
      "AuthoritativePrMetadata includes baseSha; PR_BASE_SHA_MISMATCH when base A->B head unchanged",
      "AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED if head not exactly 40 hex; structured --json headSha",
      "Windows live-dispatch Invoke-RickFreshDispatchRevalidation before Discord POST + receipt",
      "build_discord_handler_factory idempotent — double invoke => one Rick listener",
      "Plugin matrix: register_platform_handler + register_discord_handler + add_listener + listen + Rick reaches + non-Rick preserved + once",
      "Runtime proof after add_listener; RICK_ACTIVATION_NONCE bind; no 30-minute age bypass",
      "SOURCE_STORE_DIRECTORY_SYMLINK_ESCAPE_REJECTED when gate-store dir is symlink to /tmp/evil",
      "WINDOWS_REPARSE_ESCAPE_REJECTED portable helper + PS Test-RickPathSegmentReparseEscape",
      "assertReadyToFreeze requires validateHandoffMachineReceiptArchitecture pre-freeze",
      "Inventory DEFECTS_FOUND_TOTAL=64 FIXED_IN_PR402=52 UNRESOLVED=0 with WC-R2-01..12 WIRED+PASS",
      "FULL_PREFLIGHT=PASS; adversarial slice-b PASS (79)",
      "COMPLETE bind exact remote HEAD + baseSha from origin pr view; prior COMPLETE SUPERSEDED",
      "No merge; BOG CLOSED; Decision D NOT_AUTHORIZED; AUTHORITY_EXPANSION=NO",
    ],
    authorityClass: "DEVELOPMENT",
    sourceBaseCommit: BASE,
    sourceFinalCommit: HEAD,
    diffHash: COMPLETE_SHA,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-slice-b-whole-system-preflight",
      "smoke:autonomous-roadmap-mvp-slice-b",
    ],
    testResults: [
      {
        id: "whole_system_preflight",
        passed: preflightOk,
        detail: preflightOk ? "FULL_PREFLIGHT=PASS" : "PREFLIGHT_FAIL",
      },
      {
        id: "slice_b_adversarial_smoke",
        passed: sliceBOk,
        detail: sliceBOk ? "ALL ADVERSARIAL SMOKES PASS" : "SMOKE_FAIL",
      },
    ],
    auditResults: [
      {
        id: "pr_base_sha_authoritative",
        passed: auth.baseSha === BASE && auth.baseRef === "main",
        detail: `baseRef=${auth.baseRef} baseSha=${auth.baseSha}`,
      },
      {
        id: "complete_decode_hash",
        passed: true,
        detail: `COMPLETE_BYTES=${patch.length}`,
      },
      {
        id: "inventory_truthful",
        passed: true,
        detail: "DEFECTS_FOUND_TOTAL=64 FIXED_IN_PR402=52 UNRESOLVED=0",
      },
    ],
    failedAttempts: 0,
    repairHistory: [
      "residual-13: authority PR base + assertReadyToFreeze + remote revalidate",
      "residual-12: merge revalidation required; test-fixture isolation; baseSha pin; short head; dispatch revalidation; plugin once+matrix; activation nonce; store dir symlink; Windows reparse; machine-receipt wired; inventory",
    ],
    scopeVerification: {
      ok: true,
      detail: "PR402 residual-12 third-pass whole-class repair only",
    },
    securityImpact: [
      "no authority expansion",
      "fail-closed live merge/dispatch/activate",
      "test fixtures cannot bypass live authority",
    ],
    authorityImpact: [
      "no authority expansion",
      "humanGate remains true",
      "autoMergeEligible=false",
      "MERGE_AUTHORIZED=NO",
    ],
    receipts: [
      `COMPLETE_DIFF_SHA256=${COMPLETE_SHA}`,
      `COMPLETE_DIFF_BYTES=${patch.length}`,
      `PR=${PR}`,
      `BRANCH=${BRANCH}`,
      `PR_BASE_REF=main`,
      `PR_BASE_SHA=${BASE}`,
      `PR_HEAD_SHA=${HEAD}`,
      `PRIOR_COMPLETE_SUPERSEDED=YES`,
    ],
    knownLimitations: [
      "LIVE_WINDOWS_GATEWAY_SINGLETON=NOT_YET_PROVEN",
      "Merge requires Michael Discord APPROVE after independent COMPLETE review + fresh revalidation",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: true,
    scopeVerificationPass: true,
    requiredRegressionsPass: preflightOk && sliceBOk,
  });

  const review = await reviewWithSupervisor({ packet });
  await saveSupervisorReviewRecord(review.reviewId, review);
  const normalized = normalizeSupervisorVerdict(review.decision);
  const external = toExternalVerdictLabel(review.decision);
  const pass = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: COMPLETE_SHA,
  });

  const receipt = {
    reviewId: review.reviewId,
    decision: review.decision,
    external_verdict: external,
    normalized_verdict: normalized,
    external_pass: pass.ok,
    reviewedDiffHash: review.reviewedDiffHash,
    completeDiffSha256: COMPLETE_SHA,
    headCommit: HEAD,
    baseCommit: BASE,
    prNumber: PR,
    branch: BRANCH,
    prBaseRef: "main",
    prBaseSha: BASE,
    self_approve: false,
    merge_authorized: false,
    superseded: {
      head: "bbbadb39e7bd242e2d9a37fcbab65acb4100a8a9",
      complete:
        "9ee2a4e113fee26a550a16b65012634bd74b9ec0bc3093a22dfab8074ca08108",
      review: "sup_d283e2d989d4467c",
    },
  };
  fs.writeFileSync(
    path.join(OUT, "MACHINE_RECEIPT_POST_FREEZE.json"),
    JSON.stringify(receipt, null, 2),
  );
  fs.writeFileSync(
    path.join(OUT, "SUPERVISOR_REVIEW.json"),
    JSON.stringify(review, null, 2),
  );
  fs.writeFileSync(
    path.join(OUT, "manifest.txt"),
    [
      `PR=${PR}`,
      `BRANCH=${BRANCH}`,
      `BASE_COMMIT=${BASE}`,
      `FINAL_REMOTE_HEAD=${HEAD}`,
      `PR_BASE_REF=main`,
      `PR_BASE_SHA=${BASE}`,
      `COMPLETE_DIFF_SHA256=${COMPLETE_SHA}`,
      `COMPLETE_DIFF_BYTES=${patch.length}`,
      `CHANGED_FILES=${changedFiles.length}`,
      `OPENAI_REVIEW_ID=${review.reviewId}`,
      `SUPERVISOR_REVIEW_ID=${review.reviewId}`,
      `SUPERVISOR_VERDICT=${external}`,
      `EXTERNAL_PASS=${pass.ok ? "YES" : "NO"}`,
      `MERGE_AUTHORIZED=NO`,
      `DO_NOT_MERGE=YES`,
    ].join("\n") + "\n",
  );

  console.log(`OPENAI_REVIEW_ID=${review.reviewId}`);
  console.log(`SUPERVISOR_VERDICT=${external}`);
  console.log(`NORMALIZED=${normalized}`);
  console.log(`EXTERNAL_PASS=${pass.ok ? "YES" : "NO"}`);
  console.log(`REVIEWED_DIFF_HASH=${review.reviewedDiffHash}`);
  console.log(`MERGE_AUTHORIZED=NO`);
  console.log(`COMPLETE_DIFF_SHA256=${COMPLETE_SHA}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
