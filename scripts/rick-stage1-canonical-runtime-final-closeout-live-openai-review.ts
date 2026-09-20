#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review — Stage 1 final closeout (docs-only).
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_LIVE_DISCORD_WINDOWS_PROMOTE_REPAIR
 * (successor token retained so A3 T14g remains green; no runtime code changes)
 */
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
  "/opt/cursor/artifacts/stage1_canonical_runtime_final_closeout_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    `git diff ${BASE_REF}...HEAD > /tmp/stage1-final-closeout.diff`,
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync("/tmp/stage1-final-closeout.diff", "utf8");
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

  const a3Log = read("/opt/cursor/artifacts/stage1-closeout-slice-a3.log");
  const a3Ok =
    /SLICE_A3_ANTI_STALE_STATUS_CI_TEST_STATUS = PASS/.test(a3Log) &&
    /PASS T14g A3 authorization stamped/.test(a3Log);

  const hrs = JSON.parse(
    fs.readFileSync(
      "rick/reviews/canonical-repo-runtime-integration/HUMAN_REVIEW_STATUS.json",
      "utf8",
    ),
  );
  const closeoutOk =
    hrs.STAGE_1_STATUS === "PASS" &&
    hrs.CANONICAL_REPO_RUNTIME_INTEGRATION_STAGE_COMPLETE === "YES" &&
    hrs.NEXT_PROJECT_PRIORITY === "NIGHT_SHIFT" &&
    hrs.NIGHT_SHIFT_WORK_STARTED_THIS_RUN === "NO" &&
    hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO" &&
    hrs.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
    hrs.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED" &&
    hrs.DISCORD_CURRENT === "YES" &&
    hrs.DISCORD_BEHAVIOR_REGRESSION === "PASS";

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
  const noNightStart =
    !/^\+.*"NIGHT_SHIFT_WORK_STARTED_THIS_RUN"\s*:\s*"YES"/m.test(exactDiff) &&
    !/^\+.*NIGHT_SHIFT_WORK_STARTED_THIS_RUN\s*=\s*YES\b/m.test(exactDiff);
  const noCode =
    !changedFiles.some(
      (f) =>
        f.startsWith("scripts/") &&
        !f.endsWith("-live-openai-review.ts") &&
        !f.includes("smoke"),
    ) &&
    !changedFiles.some((f) => f.startsWith("src/")) &&
    !changedFiles.some((f) => f.startsWith("control-center/"));
  const hasCloseout =
    changedFiles.includes(
      "rick/reviews/canonical-repo-runtime-integration/STAGE_1_FINAL_CLOSEOUT.md",
    ) &&
    changedFiles.some((f) =>
      f.includes("RICK_HANDOFF__canonical-repo-runtime-integration__stage1-final-closeout"),
    );
  const noBootstrapper = !changedFiles.includes(
    "scripts/rick-canonical-sync.ps1",
  );
  const allowedPrefixes = [
    "rick/reviews/canonical-repo-runtime-integration/",
    "rick/ACTIVE-PHASE.md",
    "scripts/rick-stage1-canonical-runtime-final-closeout-live-openai-review.ts",
  ];
  const unexpected = changedFiles.filter(
    (f) => !allowedPrefixes.some((p) => f === p || f.startsWith(p)),
  );
  const scopeOk = unexpected.length === 0 && noCode;
  const gatesOk =
    a3Ok &&
    closeoutOk &&
    bog &&
    hasCloseout &&
    scopeOk &&
    noBogOpen &&
    noDecisionD &&
    noMulti &&
    noNightStart &&
    noBootstrapper;

  const packet = buildSupervisorReviewPacket({
    stageId:
      "canonical-repo-runtime-integration-stage1-final-closeout",
    canonicalStageGoal:
      "SENSITIVE docs-only Stage 1 FINAL ACCEPTANCE/CLOSEOUT for canonical-repo-runtime-integration: record human Windows sync + Discord CURRENT activation + verifier + CC + Discord behavior regression PASS; mark STAGE_1 COMPLETE; name NEXT_PROJECT_PRIORITY=NIGHT_SHIFT without starting it; walls held; no runtime code; no Multi-Agent; no BOG/D. DO NOT MERGE.",
    acceptanceCriteria: [
      "CURRENT_MAIN and runtime commits bind to ff9e91b",
      "PR #304–#307 CLOSED/MERGED; OPEN_STAGE1_IMPLEMENTATION_PR=NO",
      "CANONICAL_REPO_RUNTIME_INTEGRATION=PASS; Discord CURRENT + behavior regression PASS",
      "NEXT_PROJECT_PRIORITY=NIGHT_SHIFT; NIGHT_SHIFT_WORK_STARTED_THIS_RUN=NO",
      "BOG CLOSED; Decision D NOT_AUTHORIZED; Multi-Agent NO",
      "docs-only scope; exact hash bind; HUMAN_MERGE_REQUIRED",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: ["smoke:rick-canonical-repo-runtime-slice-a3"],
    testResults: [
      { id: "a3_t14g", passed: a3Ok, detail: a3Ok ? "PASS" : "FAIL" },
      {
        id: "closeout_fields",
        passed: closeoutOk,
        detail: closeoutOk ? "PASS" : "FAIL",
      },
      { id: "scope", passed: scopeOk, detail: scopeOk ? "BOUNDED" : unexpected.join(",") },
      {
        id: "walls",
        passed: bog && noBogOpen && noDecisionD && noMulti && noNightStart,
        detail: "HELD",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "PRs #304–#307 merged and postmerge verified",
      "Human stable sync PASS @ ff9e91b; Discord live activation CURRENT; behavior regression PASS",
      "Docs-only Stage 1 final closeout; Night Shift named next, not started",
    ],
    scopeVerification: {
      ok: scopeOk,
      detail:
        "Docs/handoff/HRS/ACTIVE-PHASE + OpenAI binder only; no activation/tool/bootstrapper code",
    },
    securityImpact: ["No runtime mutation; walls unchanged"],
    authorityImpact: [
      "No BOG/D/Multi-Agent; Night Shift not started this run",
    ],
    receipts: [
      `diff ${diffHash}`,
      "STAGE_1_STATUS=PASS",
      "NEXT_PROJECT_PRIORITY=NIGHT_SHIFT",
    ],
    knownLimitations: [
      "Night Shift and Multi-Agent require separate authorization after this closeout merges",
      "CC RUNTIME_STATUS=UNKNOWN remains expected under read-only origin/main unavailability",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: gatesOk,
    scopeVerificationPass: scopeOk,
    requiredRegressionsPass: a3Ok && closeoutOk,
  });

  if (!gatesOk) {
    throw new Error(
      `Pre-review gates failed a3=${a3Ok} closeout=${closeoutOk} bog=${bog} scope=${scopeOk} night=${noNightStart} unexpected=${unexpected.join(",")}`,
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
    STAGE_1_STATUS: "PASS",
    NEXT_PROJECT_PRIORITY: "NIGHT_SHIFT",
    NIGHT_SHIFT_WORK_STARTED_THIS_RUN: "NO",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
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
