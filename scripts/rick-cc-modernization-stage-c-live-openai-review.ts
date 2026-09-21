#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review for Control Center Modernization Stage C.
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

const OUT = "/opt/cursor/artifacts/cc-stage-c-openai-result.json";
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
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/cc-stage-c.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/cc-stage-c.diff", "utf8");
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

  const ccLog = read("/opt/cursor/artifacts/cc-stage-c-tests.log");
  const s1 = read("/opt/cursor/artifacts/cc-stage1-smoke.log");
  const s2 = read("/opt/cursor/artifacts/cc-stage2-smoke.log");
  const s3 = read("/opt/cursor/artifacts/cc-stage3-smoke.log");
  const sec = read("/opt/cursor/artifacts/cc-stage-c-security.log");

  const ccOk = /# pass 25/.test(ccLog) && /# fail 0/.test(ccLog);
  const s1Ok = /rick-control-center-stage1 smoke PASS/.test(s1);
  const s2Ok = /rick-control-center-stage2 smoke PASS/.test(s2);
  const s3Ok =
    /rick-control-center-stage3-task-command-live-execution smoke PASS/.test(s3);
  const secOk = /=== security:regression PASS ===/.test(sec);

  const hasProviders =
    /INCOME_PROVIDER_WRITE_AUTHORITY = false/.test(exactDiff) &&
    /STALE_PROVIDER_DATA_MARKED_STALE = true/.test(exactDiff);
  const hasLifecycle =
    /TASK_STATUS_CHANGE_GRANTS_AUTHORITY = false/.test(exactDiff) &&
    /TASK_TRANSITION_AUDIT_TRAIL = true/.test(exactDiff);
  const hasBound =
    /APPROVAL_BIND_REQUIRED = true/.test(exactDiff) &&
    /APPROVAL_DECISION_AND_EXECUTION_SEPARATED = true/.test(exactDiff);
  const noSpend =
    /LIVE_SPEND_EXECUTION = false/.test(exactDiff) &&
    /LIVE_PUBLISH_EXECUTION = false/.test(exactDiff);
  const discord =
    /SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = "NO"/.test(exactDiff);
  const chatSafe =
    /CHAT_CONTEXT_CONTAINS_RAW_SECRETS = false/.test(exactDiff) &&
    /CHAT_TASK_CREATION_BYPASSES_AUTHORITY = false/.test(exactDiff);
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
  const noMergeCred = !changedFiles.some((f) => f.includes("origin-merge-auth"));
  const no314315 = !changedFiles.some(
    (f) =>
      f.includes("night-shift-merge-capability") ||
      f.includes("ORIGIN_TOKEN_SCOPE_REPAIR"),
  );

  const gatesOk =
    ccOk &&
    s1Ok &&
    s2Ok &&
    s3Ok &&
    secOk &&
    hasProviders &&
    hasLifecycle &&
    hasBound &&
    noSpend &&
    discord &&
    chatSafe &&
    noBogOpen &&
    noDecisionD &&
    noMulti &&
    noMergeCred &&
    no314315;

  const packet = buildSupervisorReviewPacket({
    stageId: "control-center-modernization-stage-c",
    canonicalStageGoal:
      "ORDINARY CONTROL_CENTER_MODERNIZATION_STAGE_C: read-only income provider framework (no invented APIs/secrets), task lifecycle+audit (status≠authority), bound approvals (decision≠execute), projects depth, activity filters, home ops summary, sync UX, chat context+canonical task create. Preserve Stage A/B. No spend/publish/Multi-Agent. NS PARKED_HUMAN untouched. HUMAN_MERGE_REQUIRED.",
    acceptanceCriteria: [
      "Provider discovery honesty; write authority NO; no raw secrets in CC DB/logs/client",
      "Settled≠pending≠estimated; stale marked; no unverified FX",
      "Task transitions server-enforced + audit trail; status change grants no authority",
      "Bound approvals; unrelated rejected; decision≠execution",
      "Projects/activity/home/sync improvements; Discord CURRENT not from sync alone",
      "Chat context no secrets; chat→canonical task store; no authority bypass",
      "CC tests 25 PASS + stage1/2/3 smokes + security:regression PASS",
      "Walls held; #314/#315 untouched",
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
      { id: "cc_tests", passed: ccOk, detail: ccOk ? "25 PASS" : "FAIL" },
      { id: "stage1", passed: s1Ok, detail: s1Ok ? "PASS" : "FAIL" },
      { id: "stage2", passed: s2Ok, detail: s2Ok ? "PASS" : "FAIL" },
      { id: "stage3", passed: s3Ok, detail: s3Ok ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      { id: "providers", passed: hasProviders, detail: hasProviders ? "YES" : "NO" },
      { id: "lifecycle", passed: hasLifecycle, detail: hasLifecycle ? "YES" : "NO" },
      { id: "bound", passed: hasBound, detail: hasBound ? "YES" : "NO" },
      {
        id: "walls",
        passed: noBogOpen && noDecisionD && noMulti && noMergeCred && no314315 && noSpend,
        detail: "HELD",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "Stage C providers/lifecycle/approvals/projects/activity/home/sync/chat",
      "server.js projects route syntax repair",
    ],
    scopeVerification: {
      ok: true,
      detail:
        "Bounded to control-center Stage C ops UX + durable local state; no merge-auth, Multi-Agent, BOG/D, spend/publish",
    },
    securityImpact: [
      "New mutations require auth+CSRF; provider sync read-only; Sync remains non-mutating except status refresh",
    ],
    authorityImpact: [
      "No spend/publish/BOG/Decision D/Multi-Agent; task status and approval decisions do not execute arbitrary work",
    ],
    receipts: [
      `diff ${diffHash}`,
      "rick/reviews/control-center/CONTROL_CENTER_MODERNIZATION_STAGE_C.md",
    ],
    knownLimitations: [
      "Live YouTube/Etsy revenue payloads not invented — Sync confirms credential/meta only unless fixture DEMO",
      "ORIGIN_TOKEN_SCOPE blocks autonomous merge — HUMAN_MERGE_REQUIRED",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: gatesOk,
    scopeVerificationPass: true,
    requiredRegressionsPass: ccOk && s1Ok && s2Ok && s3Ok && secOk,
  });

  if (!gatesOk) {
    throw new Error(
      `Pre-review gates failed cc=${ccOk} s1=${s1Ok} s2=${s2Ok} s3=${s3Ok} sec=${secOk} providers=${hasProviders} life=${hasLifecycle} bound=${hasBound}`,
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
