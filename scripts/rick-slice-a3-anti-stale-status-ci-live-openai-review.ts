#!/usr/bin/env npx tsx
/** LIVE OpenAI review — Slice A3 anti-stale STATUS + PS5.1 CI. */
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
  "/opt/cursor/artifacts/slice_a3_anti_stale_status_ci_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    `git diff ${BASE_REF}...HEAD > /tmp/slice-a3-anti-stale-status-ci.diff`,
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync(
    "/tmp/slice-a3-anti-stale-status-ci.diff",
    "utf8",
  );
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

  const a3Log = read(
    "/opt/cursor/artifacts/slice-a3-anti-stale-status-ci-smoke.log",
  );
  const aLog = read("/opt/cursor/artifacts/slice-a-after-a3-smoke.log");
  const secLog = read(
    "/opt/cursor/artifacts/slice-a3-security-regression.log",
  );

  const a3Ok =
    /SLICE_A3_ANTI_STALE_STATUS_CI_TEST_STATUS = PASS/.test(a3Log);
  const sliceAOk = /SLICE_A_TEST_STATUS = PASS/.test(aLog);
  const ps51Ok = /WINDOWS_PS51_COMPAT_TEST_STATUS = PASS/.test(a3Log);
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
    !/^\+.*LIVE_AUTHORITY_DECISION_D\s*[:=]\s*["']?AUTHORIZED/m.test(
      exactDiff,
    );
  const noMulti =
    !/^\+.*MULTI_AGENT_SYSTEM_COMPLETION_STARTED\s*[:=]\s*["']?YES/m.test(
      exactDiff,
    );
  const noDiscord =
    !/^\+.*DISCORD_AUTO_UPDATE\s*[:=]\s*["']?YES/m.test(exactDiff) &&
    !/^\+.*LIVE_DISCORD_UPDATE_STARTED\s*[:=]\s*["']?YES/m.test(exactDiff);
  const hasA3 =
    /deriveRuntimeFreshness/.test(exactDiff) &&
    /STALE_RUNTIME/.test(exactDiff) &&
    /RUNTIME_STATUS/.test(exactDiff) &&
    /runtime-sync/.test(exactDiff) &&
    /rick-canonical-repo-runtime-ps51\.yml/.test(exactDiff) &&
    /RICK_STATUS_CANONICAL_IDENTITY_SOURCE = RUNTIME_SYNC_MANIFEST/.test(
      exactDiff,
    ) &&
    /STALE_WSL_WORKTREE_HEAD_CAN_OVERRIDE_MANIFEST = NO/.test(exactDiff) &&
    /ACTIVE_PHASE_MANIFEST_FALLBACK = YES/.test(exactDiff) &&
    /APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI/.test(
      exactDiff,
    );
  const noBootstrapperChange = !changedFiles.includes(
    "scripts/rick-canonical-sync.ps1",
  );

  const gatesOk =
    a3Ok &&
    sliceAOk &&
    ps51Ok &&
    secOk &&
    compat.ok &&
    bog &&
    hasA3 &&
    noBogOpen &&
    noDecisionD &&
    noMulti &&
    noDiscord &&
    noBootstrapperChange;

  const packet = buildSupervisorReviewPacket({
    stageId: "canonical-repo-runtime-integration-slice-a3-anti-stale-status-ci",
    canonicalStageGoal:
      "SENSITIVE Slice A3 under APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI: RUNTIME_STATUS/STALE_RUNTIME from schema v2 manifest; rick-status canonical identity from RUNTIME_SYNC_MANIFEST (stale WSL worktree HEAD informational only); ACTIVE_PHASE_MANIFEST_FALLBACK; ASCII/PS5.1-safe; Control Center read-only /runtime-sync; windows-latest PS5.1 native parse CI. A2 real Windows bootstrap already PASS — do not reseed. No Discord live update / BOG / Decision D / Multi-Agent. DO NOT MERGE from agent.",
    acceptanceCriteria: [
      "RUNTIME_STATUS CURRENT|STALE_RUNTIME|MISSING_MANIFEST|INVALID_MANIFEST|UNKNOWN",
      "RICK_STATUS_CANONICAL_IDENTITY_SOURCE = RUNTIME_SYNC_MANIFEST",
      "STALE_WSL_WORKTREE_HEAD_CAN_OVERRIDE_MANIFEST = NO",
      "ACTIVE_PHASE_MANIFEST_FALLBACK = YES; RICK_STATUS_ASCII_SAFE = YES",
      "Control Center GET /runtime-sync read-only",
      "windows-latest PS5.1 Parser::ParseFile CI present",
      "A3+A2+Slice A+security PASS; bootstrapper transport unchanged",
      "Walls held; exact hash bind; HUMAN_MERGE_REQUIRED",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-canonical-repo-runtime-slice-a3",
      "smoke:rick-canonical-repo-runtime-slice-a2-wsl-native-wrapper",
      "smoke:rick-canonical-repo-runtime-slice-a2-wsl-transport",
      "smoke:rick-canonical-repo-runtime-slice-a2-repo-detection",
      "smoke:rick-canonical-repo-runtime-slice-a2-bootstrap-runtime",
      "smoke:rick-canonical-repo-runtime-slice-a2",
      "smoke:rick-canonical-repo-runtime-slice-a",
      "security:regression",
    ],
    testResults: [
      { id: "a3_status_ci", passed: a3Ok, detail: a3Ok ? "PASS" : "FAIL" },
      { id: "slice_a", passed: sliceAOk, detail: sliceAOk ? "PASS" : "FAIL" },
      {
        id: "ps51",
        passed: ps51Ok && compat.ok,
        detail: compat.ok ? "PASS" : "FAIL",
      },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      { id: "a3_surface", passed: hasA3, detail: hasA3 ? "YES" : "NO" },
      {
        id: "bootstrapper_unchanged",
        passed: noBootstrapperChange,
        detail: noBootstrapperChange ? "YES" : "NO",
      },
      { id: "bog", passed: bog && noBogOpen, detail: bog ? "CLOSED" : "OPEN" },
      {
        id: "walls",
        passed: noDecisionD && noMulti && noDiscord,
        detail: "HELD",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "A2 anti-stale core + wrapper repair on main (2.0.4-a2); real Windows SYNC_RESULT=PASS",
      "A3 STATUS+CI initial tip 1d0070a",
      "A3 repair: manifest-first identity + activePhaseLine fallback + ASCII-safe",
    ],
    scopeVerification: {
      ok: true,
      detail:
        "Bounded to STATUS display + PS5.1 CI; no Discord live update / BOG / D / Multi-Agent; no bootstrapper transport change",
    },
    securityImpact: [
      "Read-only STATUS surfaces; .env untouched; Discord display-only",
    ],
    authorityImpact: ["No BOG / Decision D / Multi-Agent expansion"],
    receipts: [`diff ${diffHash}`, "SLICE_A3_ANTI_STALE_STATUS_CI.md"],
    knownLimitations: [
      "Linux agent cannot execute windows-latest PS5.1 job; workflow present for native CI",
      "A2 LocalAppData reseed already completed by Michael — do not reseed again from A3",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: gatesOk,
    scopeVerificationPass: true,
    requiredRegressionsPass: a3Ok && sliceAOk && secOk,
  });

  if (!gatesOk) {
    throw new Error(
      `Pre-review gates failed a3=${a3Ok} a=${sliceAOk} ps51=${ps51Ok} sec=${secOk} compat=${compat.ok} bog=${bog} hasA3=${hasA3} boot=${noBootstrapperChange}`,
    );
  }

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
    AUTHORIZATION:
      "APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI",
    SLICE_A3_STARTED: "YES",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    DISCORD_AUTO_UPDATE: "NO",
    A2_REAL_WINDOWS_BOOTSTRAP_EXECUTION: "PASS",
    FUTURE_MANUAL_RESEED_AFTER_SUCCESSFUL_A2: "NO",
    A3_BOOTSTRAPPER_RESEED_REQUIRED_AFTER_MERGE: "NO",
    HUMAN_MERGE_REQUIRED:
      review.decision === "APPROVE" && review.reviewedDiffHash === diffHash
        ? "YES"
        : "NO",
    PR_MERGED: "NO",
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
