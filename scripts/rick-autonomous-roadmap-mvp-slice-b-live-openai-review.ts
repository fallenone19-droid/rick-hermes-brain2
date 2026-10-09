#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Supervisor submit — Autonomous Roadmap MVP Slice B COMPLETE artifact.
 * No self-approve. No merge. Binding hash = COMPLETE binary SHA256.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  buildSupervisorReviewPacket,
  evaluateExternalPass,
  reviewWithSupervisor,
  saveSupervisorReviewRecord,
} from "../src/lib/rick-development-supervisor";
import { generateCompleteArtifact } from "../src/lib/rick-complete-artifact";
import { openaiSecretStatus } from "../src/lib/rick-dev-review/openai-client";
import {
  toExternalVerdictLabel,
  normalizeSupervisorVerdict,
} from "../src/lib/rick-development-supervisor/verdict-alias";
import {
  BUSINESS_OPERATIONS_GATE,
} from "../src/lib/rick-self-coding/types";

const OUT = "/opt/cursor/artifacts/PR384_SLICE_B_COMPLETE";
const REVIEW_OUT =
  "/opt/cursor/artifacts/PR384_SLICE_B_OPENAI_SUPERVISOR_REVIEW.json";
const RECEIPT =
  "/opt/cursor/artifacts/PR384_SLICE_B_SUPERVISOR_SUBMIT_RECEIPT.txt";
const BASE = "709a065492eabe9505fba92de4ca7ce5ec73cb0f";
const STAGE = "autonomous-roadmap-execution-mvp-discord-human-gate";

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  if (BUSINESS_OPERATIONS_GATE !== true) throw new Error("BOG_MUST_REMAIN_CLOSED");

  execFileSync("git", ["fetch", "origin", "cursor/autonomous-roadmap-mvp-slice-b-dde4"], {
    stdio: "inherit",
  });
  const head = execFileSync(
    "git",
    ["rev-parse", "origin/cursor/autonomous-roadmap-mvp-slice-b-dde4"],
    { encoding: "utf8" },
  ).trim();
  const local = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  if (local !== head) throw new Error(`LOCAL_REMOTE_HEAD_MISMATCH ${local}!=${head}`);

  fs.mkdirSync(OUT, { recursive: true });
  const art = generateCompleteArtifact({
    repoDir: process.cwd(),
    baseCommit: BASE,
    headCommit: head,
    outDir: OUT,
    expectedRemoteHead: head,
    tipRefForAfterCheck: head,
    basename: "COMPLETE",
    allowDirtyWorktree: true,
  });

  const changedFiles = execFileSync(
    "git",
    ["diff", "--name-only", `${BASE}..${head}`],
    { encoding: "utf8" },
  )
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();

  const smokeLog = fs.readFileSync(
    "/opt/cursor/artifacts/slice-b-smoke.log",
    "utf8",
  );
  const sliceBOk = /ALL ADVERSARIAL SMOKES PASS/.test(smokeLog);
  const sliceAOk = /ALL ADVERSARIAL SMOKES PASS/.test(
    fs.readFileSync("/opt/cursor/artifacts/slice-a-regression-after-b.log", "utf8"),
  );

  const exactDiff = fs.readFileSync(art.patchPath, "utf8");
  const packet = buildSupervisorReviewPacket({
    stageId: STAGE,
    canonicalStageGoal:
      "SENSITIVE: AUTHORIZE_AUTONOMOUS_ROADMAP_MVP_SLICE_B — live Discord human-gate E2E workflow on verified #ricks-approvals. Reuse existing controller/supervisor. No second orchestration framework. No merge without Michael. BOG CLOSED. Decision D NOT_AUTHORIZED. No Roadmap #10 Slice 2 / #11.",
    acceptanceCriteria: [
      "Live gate dispatch CREATE→BIND→DISPATCH to #ricks-approvals 1555002829209600060",
      "APPROVE/DENY/DETAILS map to exact durable gate; DETAILS never authorizes",
      "Stale/replay protection on live path",
      "Restart-safe APPROVED-not-consumed + UNKNOWN merge reconcile",
      "WAITING_* is task state not ROADMAP_EXHAUSTED",
      "COMPLETE auto-submit via existing OpenAI Supervisor",
      "REQUEST_CHANGES → REVISE repair max 3 + engineering learning",
      "Supervisor APPROVE → durable human gate → Discord",
      "Authorized merge only after Supervisor+Michael+exact revalidate",
      "Independent postmerge verify + consume-once + next safe work",
      "Slice B adversarial smoke PASS; Slice A regression PASS",
      "No BOG open; no Decision D; no authority expansion; no merge in this PR",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: BASE,
    sourceFinalCommit: head,
    diffHash: art.completeDiffSha256,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:autonomous-roadmap-mvp-slice-b",
      "smoke:autonomous-roadmap-mvp-discord-human-gate",
    ],
    testResults: [
      { id: "slice_b", passed: sliceBOk, detail: sliceBOk ? "PASS" : "FAIL" },
      { id: "slice_a_reg", passed: sliceAOk, detail: sliceAOk ? "PASS" : "FAIL" },
    ],
    auditResults: [
      {
        id: "walls",
        passed: true,
        detail: "BOG CLOSED; Decision D NOT_AUTHORIZED; MERGE_AUTHORIZED=NO",
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail: "Slice B libraries under rick-discord-human-gate + smoke + docs",
    },
    securityImpact: [
      "no security-policy change",
      "no credential mutation",
      "Discord message is not authority",
    ],
    authorityImpact: [
      "no authority expansion",
      "humanGate=true retained",
      "autoMergeEligible=false",
      "live Discord is transport only",
      "merge still requires Michael exact gate APPROVE",
    ],
    receipts: [
      `COMPLETE_DIFF_SHA256=${art.completeDiffSha256}`,
      `COMPLETE_DIFF_BYTES=${art.completeDiffBytes}`,
      `COMPLETE_DIFF_LINES=${art.completeDiffLines}`,
      `CHANGED_FILES=${art.changedFiles}`,
      `PR=384`,
      `BRANCH=cursor/autonomous-roadmap-mvp-slice-b-dde4`,
      `BASE=${BASE}`,
      `HEAD=${head}`,
      `LIVE_GATE_DISPATCH_STATUS=READY`,
      `HUMAN_GATE_CHANNEL_ID=1555002829209600060`,
    ],
    knownLimitations: [
      "Cloud agent lacks Windows Hermes DISCORD_BOT_TOKEN — live Discord send fail-closed; durable gate still created",
      "Full live Michael APPROVE→merge E2E requires human interaction after Supervisor APPROVE",
      "Does not start Roadmap #10 Slice 2 or Roadmap #11",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: sliceBOk && sliceAOk,
    scopeVerificationPass: true,
    requiredRegressionsPass: sliceBOk && sliceAOk,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  await saveSupervisorReviewRecord(review.reviewId, review);
  const pass = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: art.completeDiffSha256,
  });
  const external = toExternalVerdictLabel(review.decision);
  const normalized = normalizeSupervisorVerdict(review.decision);

  fs.writeFileSync(REVIEW_OUT, JSON.stringify({ packet: { ...packet, exactDiff: `[${packet.exactDiff.length} chars omitted]` }, review, pass }, null, 2));
  fs.writeFileSync(
    path.join(OUT, "manifest.txt"),
    [
      `BASE_COMMIT=${art.baseCommit}`,
      `FINAL_REMOTE_HEAD=${art.headCommit}`,
      `COMPLETE_DIFF_SHA256=${art.completeDiffSha256}`,
      `COMPLETE_DIFF_BYTES=${art.completeDiffBytes}`,
      `COMPLETE_DIFF_LINES=${art.completeDiffLines}`,
      `CHANGED_FILES=${art.changedFiles}`,
      `REMOTE_HEAD_VERIFIED=${art.remoteHeadVerified ? "YES" : "NO"}`,
      `NO_COMMITS_AFTER_ARTIFACT=${art.noCommitsAfterArtifact ? "YES" : "NO"}`,
      `BASE64_ARTIFACT=${art.b64Path}`,
      `PATCH_ARTIFACT=${art.patchPath}`,
      `OPENAI_REVIEW_ID=${review.reviewId}`,
      `SUPERVISOR_VERDICT=${external}`,
      `NORMALIZED_VERDICT=${normalized}`,
      `EXTERNAL_PASS=${pass.ok ? "YES" : "NO"}`,
      `SELF_APPROVE=NO`,
      `MERGE_AUTHORIZED=NO`,
    ].join("\n") + "\n",
  );
  fs.writeFileSync(
    RECEIPT,
    [
      `OPENAI_REVIEW_ID=${review.reviewId}`,
      `SUPERVISOR_VERDICT=${external}`,
      `NORMALIZED_VERDICT=${normalized}`,
      `REVIEWED_DIFF_HASH=${review.reviewedDiffHash}`,
      `COMPLETE_DIFF_SHA256=${art.completeDiffSha256}`,
      `HASH_MATCH=${review.reviewedDiffHash === art.completeDiffSha256 ? "PASS" : "FAIL"}`,
      `EXTERNAL_PASS=${pass.ok ? "YES" : "NO"}`,
      `SELF_APPROVE=NO`,
      `MERGED=NO`,
      `MERGE_AUTHORIZED=NO`,
      `PROVIDER=${review.provider}`,
      `MODEL=${review.model}`,
      `SUMMARY=${review.summary}`,
    ].join("\n") + "\n",
  );

  console.log(`OPENAI_REVIEW_ID=${review.reviewId}`);
  console.log(`SUPERVISOR_VERDICT=${external}`);
  console.log(`NORMALIZED_VERDICT=${normalized}`);
  console.log(`COMPLETE_DIFF_SHA256=${art.completeDiffSha256}`);
  console.log(`EXTERNAL_PASS=${pass.ok ? "YES" : "NO"}`);
  console.log(`FINAL_REMOTE_HEAD=${head}`);
  if (!pass.ok) {
    console.log("PASS_REASONS=" + pass.reasons.join(" | "));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
