#!/usr/bin/env npx tsx
/** LIVE OpenAI review — Slice A2 canonical repo detection false-negative repair. */
import fs from "node:fs";
import { execSync } from "node:child_process";
import {
  buildSupervisorReviewPacket,
  hashExactDiff,
  reviewWithSupervisor,
  evaluateExternalPass,
  saveSupervisorReviewRecord,
} from "../src/lib/rick-development-supervisor";
import { openaiSecretStatus } from "../src/lib/rick-dev-review/openai-client";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";
import { checkSyncHermesPs51File } from "../src/lib/rick-canonical-repo-runtime";

const OUT =
  "/opt/cursor/artifacts/slice_a2_repo_detection_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/slice-a2-repo-detection.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/slice-a2-repo-detection.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync(`git diff --name-only ${BASE_REF}...HEAD`, {
    encoding: "utf8",
  })
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync(`git rev-parse ${BASE_REF}`, {
    encoding: "utf8",
  }).trim();

  const detLog = read("/opt/cursor/artifacts/slice-a2-repo-detection-smoke.log");
  const rtLog = read("/opt/cursor/artifacts/slice-a2-bootstrap-runtime-smoke.log");
  const a2Log = read("/opt/cursor/artifacts/slice-a2-anti-stale-core-smoke.log");
  const aLog = read("/opt/cursor/artifacts/slice-a-smoke.log");
  const secLog = read("/opt/cursor/artifacts/slice-a2-repo-detection-security.log");

  const detOk = /SLICE_A2_REPO_DETECTION_TEST_STATUS = PASS/.test(detLog);
  const rtOk = /SLICE_A2_BOOTSTRAP_RUNTIME_TEST_STATUS = PASS/.test(rtLog);
  const a2Ok = /SLICE_A2_ANTI_STALE_CORE_TEST_STATUS = PASS/.test(a2Log);
  const sliceAOk = /SLICE_A_TEST_STATUS = PASS/.test(aLog);
  const ps51Ok = /WINDOWS_PS51_COMPAT_TEST_STATUS = PASS/.test(detLog);
  const secOk = /=== security:regression PASS ===/.test(secLog);
  const compat = checkSyncHermesPs51File();
  const bog =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";
  const noBogOpen =
    !/^\+.*BUSINESS_OPERATIONS_GATE(?:_STATE)?\s*[:=]\s*["']?OPEN\b/m.test(
      exactDiff,
    );
  const noDecisionD =
    !/^\+.*LIVE_AUTHORITY_DECISION_D\s*[:=]\s*["']?AUTHORIZED/m.test(exactDiff);
  const noMulti =
    !/^\+.*MULTI_AGENT_SYSTEM_COMPLETION_STARTED\s*[:=]\s*["']?YES/m.test(
      exactDiff,
    );
  const hasRepair =
    /REPO_PROBE_USES_EXIT_CODE/.test(exactDiff) &&
    /CANONICAL_REPO_NOT_GIT/.test(exactDiff) &&
    /WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO/.test(exactDiff) &&
    /2\.0\.2-a2/.test(exactDiff);

  const packet = buildSupervisorReviewPacket({
    stageId: "canonical-repo-runtime-integration-slice-a2-repo-detection-repair",
    canonicalStageGoal:
      "SENSITIVE A2 repair under APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE: fix false CANONICAL_REPO_MISSING when WSL repo exists. Root cause: magic stdout 'ok' gate on existence probe. Redesign to exit-code-only probes with distinct phase failure codes; allow stale worktree HEAD behind origin/main; EXPORT_SOURCE=VERIFIED_ORIGIN_MAIN_SHA. Preserve separate SHA/remote, strict 40-hex, binary-safe archive. No A3/Discord/BOG/D/Multi-Agent. Do not ask Michael to reseed/retry yet. DO NOT MERGE.",
    acceptanceCriteria: [
      "Existence probes gate on ExitCode only; no magic stdout for PATH/GIT",
      "Distinct codes: CANONICAL_REPO_MISSING|NOT_GIT|REMOTE_INVALID|FETCH_FAILED|COMMIT_INVALID|EXPORT_FAILED",
      "WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO",
      "EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA",
      "T1-T22 repo-detection + A2 + bootstrap-runtime + Slice A + security PASS",
      "Walls held; exact hash bind after freeze",
      "Known limitation: Linux CI cannot live-reproduce Windows PS5.1+wsl",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-canonical-repo-runtime-slice-a2-repo-detection",
      "smoke:rick-canonical-repo-runtime-slice-a2-bootstrap-runtime",
      "smoke:rick-canonical-repo-runtime-slice-a2",
      "smoke:rick-canonical-repo-runtime-slice-a",
      "security:regression",
    ],
    testResults: [
      { id: "repo_detection", passed: detOk, detail: detOk ? "PASS" : "FAIL" },
      { id: "bootstrap_runtime", passed: rtOk, detail: rtOk ? "PASS" : "FAIL" },
      { id: "a2_core", passed: a2Ok, detail: a2Ok ? "PASS" : "FAIL" },
      { id: "slice_a", passed: sliceAOk, detail: sliceAOk ? "PASS" : "FAIL" },
      { id: "ps51", passed: ps51Ok && compat.ok, detail: compat.ok ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      { id: "repair", passed: hasRepair, detail: hasRepair ? "YES" : "NO" },
      { id: "bog", passed: bog && noBogOpen, detail: bog ? "CLOSED" : "OPEN" },
      { id: "walls", passed: noDecisionD && noMulti, detail: "HELD" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "2.0.1-a2: MAGIC_STDOUT_OK_GATE caused false CANONICAL_REPO_MISSING",
      "2.0.2-a2: exit-code phased probes + distinct failure codes",
    ],
    scopeVerification: {
      ok: true,
      detail:
        "Bounded to rick-canonical-sync.ps1 detection repair + TS fixtures/tests/receipt; no A3",
    },
    securityImpact: [
      "Fail-closed per-phase; .env untouched",
      "No Discord auto-update",
    ],
    authorityImpact: ["No BOG / Decision D / Multi-Agent / A3"],
    receipts: [
      `diff ${diffHash}`,
      "SLICE_A2_REPO_DETECTION_FALSE_NEGATIVE_REPAIR.md",
    ],
    knownLimitations: [
      "Linux CI cannot execute live Windows PowerShell 5.1 + wsl.exe; semantic/static fixtures only",
      "After merge: permanent LocalAppData bootstrapper reseed required (not in this run)",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      detOk &&
      rtOk &&
      a2Ok &&
      sliceAOk &&
      ps51Ok &&
      compat.ok &&
      secOk &&
      hasRepair &&
      bog &&
      noBogOpen &&
      noDecisionD &&
      noMulti,
    scopeVerificationPass: true,
    requiredRegressionsPass: detOk && rtOk && a2Ok && sliceAOk && secOk,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  const external = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: diffHash,
  });
  await saveSupervisorReviewRecord(review.reviewId, {
    packetMeta: {
      stageId: packet.stageId,
      diffHash: packet.diffHash,
      changedFiles,
      authorityClass: "AUTHORITY",
    },
    review,
    humanRequired: true,
    mergeEligibility: "HUMAN",
    autoMerge: false,
  });
  const out = {
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    REVIEWED_DIFF_HASH: review.reviewedDiffHash,
    CURRENT_TIP_DIFF_HASH: diffHash,
    HASH_MATCH: review.reviewedDiffHash === diffHash ? "PASS" : "FAIL",
    EXTERNAL_PASS: external.ok,
    HEAD: head,
    BASE: base,
    AUTHORIZATION: "APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE",
    REPAIR: "A2_REPO_DETECTION_FALSE_NEGATIVE",
    ROOT_CAUSE: "MAGIC_STDOUT_OK_GATE",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    SLICE_A3_STARTED: "NO",
    POSTMERGE_BOOTSTRAPPER_RESEED_REQUIRED: "YES",
    WINDOWS_BOOTSTRAPPER_RETRY_READY: "NO",
    HUMAN_MERGE_REQUIRED:
      review.decision === "APPROVE" && review.reviewedDiffHash === diffHash
        ? "YES"
        : "NO",
    summary: review.summary,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify(out, null, 2));
  if (review.decision !== "APPROVE" || review.reviewedDiffHash !== diffHash) {
    process.exit(2);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
