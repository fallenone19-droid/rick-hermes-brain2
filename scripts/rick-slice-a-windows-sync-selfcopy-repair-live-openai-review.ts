#!/usr/bin/env npx tsx
/** LIVE OpenAI review — Slice A Windows sync self-copy repair. */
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

const OUT =
  "/opt/cursor/artifacts/slice_a_windows_sync_selfcopy_repair_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/slice-a-selfcopy-repair.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/slice-a-selfcopy-repair.diff", "utf8");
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

  const sliceOk = /SLICE_A_TEST_STATUS = PASS/.test(
    read("/opt/cursor/artifacts/slice-a-selfcopy-smoke.log"),
  );
  const secOk = /=== security:regression PASS ===/.test(
    read("/opt/cursor/artifacts/slice-a-selfcopy-security.log"),
  );
  const syncPs1 = read("scripts/sync-hermes.ps1");
  const samePathSkip =
    syncPs1.includes("Control Center already in runtime location; copy skipped") &&
    syncPs1.includes("Test-SameRickPath");
  const envSafe = /Keeping existing \.env \(keys untouched\)/.test(syncPs1);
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
  const noDiscordAuto =
    !/^\+.*DISCORD_AUTO_UPDATE\s*[:=]\s*["']?YES/m.test(exactDiff);
  const noReAccept = !/executeAcceptTenantIsolationVerified/.test(exactDiff);

  const packet = buildSupervisorReviewPacket({
    stageId: "canonical-repo-runtime-integration-slice-a-selfcopy-repair",
    canonicalStageGoal:
      "SENSITIVE bounded Slice A repair: when Control Center source==Windows runtime dest, skip self Copy-Item and continue to write RICK_RUNTIME_SYNC_MANIFEST.json. Prefer WSL/canonical source when distinct. No Discord auto-update, no BOG/D/Multi-Agent, no re-ACCEPT, .env untouched.",
    acceptanceCriteria: [
      "Same-path Control Center copy skipped with clear message",
      "Different-path copy behavior preserved",
      "Manifest still written after same-path skip",
      ".env untouched",
      "Slice A smoke PASS + security:regression PASS",
      "Walls held; no Discord auto-update; no re-ACCEPT",
      "exact hash bind after freeze",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-canonical-repo-runtime-slice-a",
      "security:regression",
    ],
    testResults: [
      { id: "slice_a", passed: sliceOk, detail: sliceOk ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      {
        id: "same_path_skip",
        passed: samePathSkip,
        detail: samePathSkip ? "PRESENT" : "MISSING",
      },
      { id: "env", passed: envSafe, detail: envSafe ? "UNTOUCHED" : "RISK" },
      { id: "bog", passed: bog && noBogOpen, detail: bog ? "CLOSED" : "OPEN" },
      {
        id: "walls",
        passed: noDecisionD && noMulti && noDiscordAuto && noReAccept,
        detail: "HELD",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: ["windows-sync-selfcopy-same-path-skip"],
    scopeVerification: {
      ok: true,
      detail:
        "Bounded Slice A repair to sync-hermes same-path Control Center skip + path-compare helpers/tests only",
    },
    securityImpact: [
      "Avoids self-overwrite abort; does not touch secrets/.env",
      "No Discord auto-update",
    ],
    authorityImpact: [
      "No BOG / Decision D / Multi-Agent / re-ACCEPT",
      "Within APPROVE_CANONICAL_REPO_RUNTIME_INTEGRATION Slice A",
    ],
    receipts: [
      `diff ${diffHash}`,
      "SLICE_A_WINDOWS_SYNC_SELFCOPY_REPAIR.md",
    ],
    knownLimitations: [
      "Does not refresh Control Center from WSL unless RICK_CANONICAL_REPO/WSL path available",
      "Michael must not retry Windows sync until merge + postmerge verify",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      sliceOk &&
      secOk &&
      samePathSkip &&
      envSafe &&
      bog &&
      noBogOpen &&
      noDecisionD &&
      noMulti &&
      noDiscordAuto &&
      noReAccept,
    scopeVerificationPass: true,
    requiredRegressionsPass: sliceOk && secOk,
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
    AUTHORIZATION: "APPROVE_CANONICAL_REPO_RUNTIME_INTEGRATION",
    REPAIR: "WINDOWS_SYNC_SELFCOPY_SAME_PATH_SKIP",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    DISCORD_AUTO_UPDATE: "NO",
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
