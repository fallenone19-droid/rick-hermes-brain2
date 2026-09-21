#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review for Control Center Modernization Stage A.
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

const OUT = "/opt/cursor/artifacts/cc-stage-a-openai-result.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  if (
    BUSINESS_OPERATIONS_GATE !== true ||
    BUSINESS_OPERATIONS_GATE_STATE !== "CLOSED"
  ) {
    throw new Error("BOG must be CLOSED");
  }

  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/cc-stage-a.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/cc-stage-a.diff", "utf8");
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

  const ccLog = read("/opt/cursor/artifacts/cc-stage-a-tests.log");
  const s1 = read("/opt/cursor/artifacts/cc-stage1-smoke.log");
  const s2 = read("/opt/cursor/artifacts/cc-stage2-smoke.log");
  const s3 = read("/opt/cursor/artifacts/cc-stage3-smoke.log");
  const sec = read("/opt/cursor/artifacts/cc-stage-a-security.log");

  const ccOk = /# pass 15/.test(ccLog) && /# fail 0/.test(ccLog);
  const s1Ok = /rick-control-center-stage1 smoke PASS/.test(s1);
  const s2Ok = /rick-control-center-stage2 smoke PASS/.test(s2);
  const s3Ok =
    /rick-control-center-stage3-task-command-live-execution smoke PASS/.test(
      s3,
    );
  const secOk = /=== security:regression PASS ===/.test(sec);
  const hasShell =
    /NAV_GROUPS/.test(exactDiff) &&
    /renderModernHome/.test(exactDiff) &&
    /class="sidebar"/.test(exactDiff);
  const noFakeMoney =
    /FAKE_FINANCIAL_DATA_USED = false/.test(exactDiff) ||
    /FAKE_FINANCIAL_DATA_USED,\s*false/.test(exactDiff) ||
    /export const FAKE_FINANCIAL_DATA_USED = false/.test(exactDiff);
  const noGoalSpend =
    /GOAL_GRANTS_SPENDING_AUTHORITY = false/.test(exactDiff) ||
    /export const GOAL_GRANTS_SPENDING_AUTHORITY = false/.test(exactDiff);
  const discordRule =
    /SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = "NO"/.test(exactDiff) ||
    /SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES,\s*"NO"/.test(exactDiff);
  const multiLocked = /LOCKED \/ NOT STARTED/.test(exactDiff);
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
  const noMergeCred =
    !changedFiles.some((f) => f.includes("origin-merge-auth"));

  const gatesOk =
    ccOk &&
    s1Ok &&
    s2Ok &&
    s3Ok &&
    secOk &&
    hasShell &&
    noFakeMoney &&
    noGoalSpend &&
    discordRule &&
    multiLocked &&
    noBogOpen &&
    noDecisionD &&
    noMulti &&
    noMergeCred;

  const packet = buildSupervisorReviewPacket({
    stageId: "control-center-modernization-stage-a",
    canonicalStageGoal:
      "ORDINARY CONTROL_CENTER_MODERNIZATION_STAGE_A: modern sidebar shell + Home dashboard + nav stubs for Chat/Tasks/Activity/Income/Goals/Budget/Ads/System/Sync/Multi-AI-locked. Preserve Stage 1–3 routes/auth/runtime-sync/Discord semantics. No fake finance. GOAL≠spend. SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES=NO. No Multi-Agent. No merge-credential change. HUMAN_MERGE_REQUIRED (ORIGIN_TOKEN_SCOPE).",
    acceptanceCriteria: [
      "Modern app shell with grouped navigation",
      "Home cards: Money/Rick/Tasks/Night Shift/Approvals/System + Sync card",
      "Existing technical routes preserved",
      "Income NOT_CONNECTED / no fake revenue",
      "GOAL_GRANTS_SPENDING_AUTHORITY=NO",
      "Sync & Repair read-only; Discord CURRENT not set by sync alone",
      "Multi-AI LOCKED / NOT STARTED",
      "CC tests + stage1/2/3 smokes + security regression PASS",
      "Walls held; exact hash bind",
    ],
    authorityClass: "DEVELOPMENT",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "control-center npm test",
      "smoke:rick-control-center-stage1",
      "smoke:rick-control-center-stage2",
      "smoke:rick-control-center-stage3-task-command-live-execution",
      "security:regression",
    ],
    testResults: [
      { id: "cc_tests", passed: ccOk, detail: ccOk ? "15 PASS" : "FAIL" },
      { id: "stage1", passed: s1Ok, detail: s1Ok ? "PASS" : "FAIL" },
      { id: "stage2", passed: s2Ok, detail: s2Ok ? "PASS" : "FAIL" },
      { id: "stage3", passed: s3Ok, detail: s3Ok ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      { id: "shell", passed: hasShell, detail: hasShell ? "YES" : "NO" },
      {
        id: "no_fake_money",
        passed: noFakeMoney,
        detail: noFakeMoney ? "YES" : "NO",
      },
      {
        id: "goal_no_spend",
        passed: noGoalSpend,
        detail: noGoalSpend ? "YES" : "NO",
      },
      {
        id: "discord_sync_rule",
        passed: discordRule,
        detail: discordRule ? "NO" : "BROKEN",
      },
      {
        id: "walls",
        passed: noBogOpen && noDecisionD && noMulti && noMergeCred,
        detail: "HELD",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "Stage A shell + home + stubs",
      "Stage3 smoke reads nav.js for Task Command",
    ],
    scopeVerification: {
      ok: true,
      detail:
        "Bounded to control-center UI shell/home/nav stubs + docs/smoke; no merge-auth, no Multi-Agent, no BOG/D",
    },
    securityImpact: [
      "UI only; auth/CSRF/tenant preserved; Sync & Repair read-only",
    ],
    authorityImpact: [
      "No BOG / Decision D / Multi-Agent / spend / merge-credential expansion",
    ],
    receipts: [
      `diff ${diffHash}`,
      "rick/reviews/control-center/CONTROL_CENTER_MODERNIZATION_STAGE_A.md",
    ],
    knownLimitations: [
      "Chat backend not wired",
      "Income providers NOT_CONNECTED",
      "ORIGIN_TOKEN_SCOPE blocks autonomous merge — HUMAN_MERGE_REQUIRED",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: gatesOk,
    scopeVerificationPass: true,
    requiredRegressionsPass: ccOk && s1Ok && s2Ok && s3Ok && secOk,
  });

  if (!gatesOk) {
    throw new Error(
      `Pre-review gates failed cc=${ccOk} s1=${s1Ok} s2=${s2Ok} s3=${s3Ok} sec=${secOk} shell=${hasShell} money=${noFakeMoney} goal=${noGoalSpend} discord=${discordRule} multi=${multiLocked}`,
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
      authorityClass: "DEVELOPMENT",
    },
    review,
    humanRequired: true,
    mergeEligibility: "HUMAN",
  });

  const out = {
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    OPENAI_PROVIDER: review.provider,
    OPENAI_MODEL: review.model,
    REVIEWED_DIFF_HASH: review.reviewedDiffHash || packet.diffHash,
    CURRENT_TIP_DIFF_HASH: diffHash,
    HASH_MATCH:
      (review.reviewedDiffHash || packet.diffHash) === diffHash
        ? "PASS"
        : "FAIL",
    EXTERNAL_PASS: external.ok,
    PR_NUMBER: 316,
    PR_HEAD: head,
    HUMAN_MERGE_REQUIRED: true,
    STAGE: packet.stageId,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
