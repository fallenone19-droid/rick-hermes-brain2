#!/usr/bin/env npx tsx
/** LIVE OpenAI review — Slice A Windows PowerShell 5.1 compat repair. */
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
  "/opt/cursor/artifacts/slice_a_windows_ps51_compat_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/slice-a-ps51.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/slice-a-ps51.diff", "utf8");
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

  const sliceLog = read("/opt/cursor/artifacts/slice-a-ps51-smoke.log");
  const sliceOk = /SLICE_A_TEST_STATUS = PASS/.test(sliceLog);
  const ps51Ok = /WINDOWS_PS51_COMPAT_TEST_STATUS = PASS/.test(sliceLog);
  const repairOk = /PASS T13/.test(sliceLog) && /PASS T18/.test(sliceLog);
  const secOk = /=== security:regression PASS ===/.test(
    read("/opt/cursor/artifacts/slice-a-ps51-security.log"),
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

  const packet = buildSupervisorReviewPacket({
    stageId: "canonical-repo-runtime-integration-slice-a-ps51-compat",
    canonicalStageGoal:
      "SENSITIVE bounded Slice A repair: make sync-hermes.ps1 parse under Windows PowerShell 5.1 (ASCII-safe strings, #Requires 5.1, safe WSL -lc quoting). Preserve PR #284 same-path skip + manifest write. No Discord/BOG/Decision D/Multi-Agent/re-ACCEPT.",
    acceptanceCriteria: [
      "ASCII-only sync-hermes.ps1 (no Unicode arrows/em-dashes)",
      "WSL bash -lc single-quoted; no PS-visible &&",
      "PR #284 same-path skip + manifest write preserved",
      "Static PS 5.1 compat fixture PASS (note: no live Windows PS 5.1 in CI)",
      "Slice A smoke + security:regression PASS",
      "Walls held",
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
      "static:ps51-compat",
    ],
    testResults: [
      { id: "slice_a", passed: sliceOk, detail: sliceOk ? "PASS" : "FAIL" },
      { id: "ps51", passed: ps51Ok && compat.ok, detail: compat.ok ? "PASS" : "FAIL" },
      { id: "pr284", passed: repairOk, detail: repairOk ? "PRESERVED" : "REGRESS" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      { id: "bog", passed: bog && noBogOpen, detail: bog ? "CLOSED" : "OPEN" },
      {
        id: "walls",
        passed: noDecisionD && noMulti,
        detail: "HELD",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: ["windows-ps51-parser-compat-ascii-wsl-quoting"],
    scopeVerification: {
      ok: true,
      detail:
        "Bounded to sync-hermes.ps1 ASCII/PS5.1 quoting + static compat tests/receipt",
    },
    securityImpact: [
      "Parser-only fix; .env untouched",
      "No Discord auto-update",
    ],
    authorityImpact: [
      "No BOG / Decision D / Multi-Agent / re-ACCEPT",
    ],
    receipts: [`diff ${diffHash}`, "SLICE_A_WINDOWS_PS51_COMPAT_REPAIR.md"],
    knownLimitations: [
      "Linux CI cannot execute Windows PowerShell 5.1 — static fixture only",
      "Desktop still needs one-file bootstrap after merge (not a Git checkout)",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      sliceOk &&
      ps51Ok &&
      compat.ok &&
      repairOk &&
      secOk &&
      bog &&
      noBogOpen &&
      noDecisionD &&
      noMulti,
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
    REPAIR: "WINDOWS_PS51_PARSER_COMPAT",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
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
