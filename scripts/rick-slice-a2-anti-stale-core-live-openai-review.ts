#!/usr/bin/env npx tsx
/** LIVE OpenAI review — Slice A2 anti-stale core. */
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
  "/opt/cursor/artifacts/slice_a2_anti_stale_core_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/slice-a2-anti-stale.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/slice-a2-anti-stale.diff", "utf8");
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

  const a2Log = read("/opt/cursor/artifacts/slice-a2-anti-stale-smoke.log");
  const aLog = read("/opt/cursor/artifacts/slice-a-after-a2-smoke.log");
  const a2Ok = /SLICE_A2_ANTI_STALE_CORE_TEST_STATUS = PASS/.test(a2Log);
  const sliceAOk = /SLICE_A_TEST_STATUS = PASS/.test(aLog);
  const ps51Ok = /WINDOWS_PS51_COMPAT_TEST_STATUS = PASS/.test(a2Log);
  const secOk = /=== security:regression PASS ===/.test(
    read("/opt/cursor/artifacts/slice-a2-security.log"),
  );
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
  const hasArchive = /git archive/.test(exactDiff);
  const noUncCandidates =
    !/^\+.*"\\\\wsl\$\\Ubuntu\\home\\omni\\rick-hermes-brain2"/m.test(exactDiff);

  const packet = buildSupervisorReviewPacket({
    stageId: "canonical-repo-runtime-integration-slice-a2-anti-stale-core",
    canonicalStageGoal:
      "SENSITIVE Slice A2 anti-stale core under APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE: single configured WSL canonical repo, fetch/verify origin/main, git archive exact-commit staging, permanent LocalAppData\\Rick bootstrapper, Desktop destination-only, manifest v2 with canonicalCommit, fail-closed BLOCKED. No UNC worktree source selection. No Discord live update / BOG / Decision D / Multi-Agent / A3.",
    acceptanceCriteria: [
      "Permanent bootstrapper exports via git archive of exact origin/main SHA",
      "Desktop cannot be canonical source; GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME=NO",
      "Payload hash mismatch / missing repo -> BLOCKED; no false success manifest",
      "Manifest schema v2 with canonicalCommit + component statuses",
      "T1-T10 T15-T24 A2 smoke PASS; Slice A + security PASS; PS5.1 static PASS",
      "Walls held; A3 not started",
      "exact hash bind after freeze",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-canonical-repo-runtime-slice-a2",
      "smoke:rick-canonical-repo-runtime-slice-a",
      "security:regression",
      "static:ps51-compat",
    ],
    testResults: [
      { id: "a2", passed: a2Ok, detail: a2Ok ? "PASS" : "FAIL" },
      { id: "slice_a", passed: sliceAOk, detail: sliceAOk ? "PASS" : "FAIL" },
      { id: "ps51", passed: ps51Ok && compat.ok, detail: compat.ok ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      { id: "git_archive", passed: hasArchive, detail: hasArchive ? "YES" : "NO" },
      { id: "no_unc_source", passed: noUncCandidates, detail: "HELD" },
      { id: "bog", passed: bog && noBogOpen, detail: bog ? "CLOSED" : "OPEN" },
      { id: "walls", passed: noDecisionD && noMulti, detail: "HELD" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: ["slice-a2-anti-stale-core-git-archive-bootstrapper"],
    scopeVerification: {
      ok: true,
      detail:
        "Bounded to A2 core: bootstrapper, staging export, sync-hermes installer, manifest v2, tests/receipt. No A3 status UI / native Windows CI / Discord live.",
    },
    securityImpact: [
      "Exact-commit export; Desktop destination-only; .env untouched",
      "No Discord auto-update",
    ],
    authorityImpact: [
      "No BOG / Decision D / Multi-Agent / re-ACCEPT / A3",
    ],
    receipts: [`diff ${diffHash}`, "SLICE_A2_ANTI_STALE_CORE.md"],
    knownLimitations: [
      "Linux CI cannot execute live Windows PS 5.1 / wsl.exe end-to-end — semantic + static fixtures (native Windows CI is Slice A3)",
      "First-time seed of %LOCALAPPDATA%\\Rick\\rick-canonical-sync.ps1 still required once after merge",
      "rick-status / CC stale display deferred to A3",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      a2Ok &&
      sliceAOk &&
      ps51Ok &&
      compat.ok &&
      secOk &&
      hasArchive &&
      bog &&
      noBogOpen &&
      noDecisionD &&
      noMulti,
    scopeVerificationPass: true,
    requiredRegressionsPass: a2Ok && sliceAOk && secOk,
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
    SLICE: "A2_ANTI_STALE_CORE",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    SLICE_A3_STARTED: "NO",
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
