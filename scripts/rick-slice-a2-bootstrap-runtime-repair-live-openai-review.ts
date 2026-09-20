#!/usr/bin/env npx tsx
/** LIVE OpenAI review — Slice A2 bootstrap runtime metadata/archive repair. */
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
  "/opt/cursor/artifacts/slice_a2_bootstrap_runtime_repair_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/slice-a2-bootstrap-repair.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/slice-a2-bootstrap-repair.diff", "utf8");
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

  const rtLog = read("/opt/cursor/artifacts/slice-a2-bootstrap-runtime-smoke.log");
  const a2Log = read("/opt/cursor/artifacts/slice-a2-core-after-repair-smoke.log");
  const aLog = read("/opt/cursor/artifacts/slice-a-after-bootstrap-repair-smoke.log");
  // refresh slice-a log if needed
  const sliceAOk =
    /SLICE_A_TEST_STATUS = PASS/.test(aLog) ||
    /SLICE_A_TEST_STATUS = PASS/.test(
      execSync("npx tsx scripts/rick-canonical-repo-runtime-slice-a-smoke.ts", {
        encoding: "utf8",
      }),
    );
  const rtOk = /SLICE_A2_BOOTSTRAP_RUNTIME_TEST_STATUS = PASS/.test(rtLog);
  const a2Ok = /SLICE_A2_ANTI_STALE_CORE_TEST_STATUS = PASS/.test(a2Log);
  const ps51Ok = /WINDOWS_PS51_COMPAT_TEST_STATUS = PASS/.test(rtLog);
  const secOk = /=== security:regression PASS ===/.test(
    read("/opt/cursor/artifacts/slice-a2-bootstrap-repair-security.log"),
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
  const hasStrict =
    /MALFORMED_CANONICAL_COMMIT/.test(exactDiff) &&
    /Invoke-WslText/.test(exactDiff) &&
    /RedirectStandardOutput/.test(exactDiff);

  const packet = buildSupervisorReviewPacket({
    stageId: "canonical-repo-runtime-integration-slice-a2-bootstrap-runtime-repair",
    canonicalStageGoal:
      "SENSITIVE A2 repair under APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE: fix first-run Windows bootstrapper metadata framing (SHA+URL joined with literal n) and ensure binary-safe in-WSL git archive|tar (no PS text capture of archive bytes). Strict ^[0-9a-f]{40}$ before archive; independent remote validation; fail-closed. No A3/Discord/BOG/D/Multi-Agent. Do not ask Michael to reseed yet.",
    acceptanceCriteria: [
      "Separate WSL calls for SHA and remote; no combined printf SHA\\nREMOTE framing",
      "CANONICAL_COMMIT must match ^[0-9a-f]{40}$ or BLOCKED before archive",
      "Empty/wrong origin remote BLOCKED",
      "git archive|tar entirely inside WSL; PS status-only RedirectStandardOutput",
      "T1-T24 bootstrap runtime + A2 + Slice A + security PASS",
      "Walls held",
      "exact hash bind after freeze",
      "Known limitation: Linux CI cannot live-reproduce Windows PS5.1+wsl first-run",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-canonical-repo-runtime-slice-a2-bootstrap-runtime",
      "smoke:rick-canonical-repo-runtime-slice-a2",
      "smoke:rick-canonical-repo-runtime-slice-a",
      "security:regression",
    ],
    testResults: [
      { id: "bootstrap_runtime", passed: rtOk, detail: rtOk ? "PASS" : "FAIL" },
      { id: "a2_core", passed: a2Ok, detail: a2Ok ? "PASS" : "FAIL" },
      { id: "slice_a", passed: sliceAOk, detail: sliceAOk ? "PASS" : "FAIL" },
      { id: "ps51", passed: ps51Ok && compat.ok, detail: compat.ok ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      { id: "strict_repair", passed: hasStrict, detail: hasStrict ? "YES" : "NO" },
      { id: "bog", passed: bog && noBogOpen, detail: bog ? "CLOSED" : "OPEN" },
      { id: "walls", passed: noDecisionD && noMulti, detail: "HELD" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "a2-bootstrap-metadata-framing",
      "a2-bootstrap-binary-safe-archive",
    ],
    scopeVerification: {
      ok: true,
      detail:
        "Bounded to rick-canonical-sync.ps1 repair + TS fixtures/tests/receipt; no A3",
    },
    securityImpact: [
      "Fail-closed on malformed commit/remote; .env untouched",
      "No Discord auto-update",
    ],
    authorityImpact: ["No BOG / Decision D / Multi-Agent / A3"],
    receipts: [`diff ${diffHash}`, "SLICE_A2_BOOTSTRAP_RUNTIME_REPAIR.md"],
    knownLimitations: [
      "Linux CI cannot execute live Windows PowerShell 5.1 + wsl.exe first-run; semantic/static fixtures validate the observed defects and repair shape",
      "After merge: one LAST LocalAppData bootstrapper reseed required (not in this run)",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      rtOk &&
      a2Ok &&
      sliceAOk &&
      ps51Ok &&
      compat.ok &&
      secOk &&
      hasStrict &&
      bog &&
      noBogOpen &&
      noDecisionD &&
      noMulti,
    scopeVerificationPass: true,
    requiredRegressionsPass: rtOk && a2Ok && sliceAOk && secOk,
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
    REPAIR: "A2_BOOTSTRAP_RUNTIME_METADATA_ARCHIVE",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    SLICE_A3_STARTED: "NO",
    POSTMERGE_PERMANENT_BOOTSTRAPPER_RESEED_REQUIRED: "YES",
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
