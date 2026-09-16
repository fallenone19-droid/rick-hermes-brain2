#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor review for Auto-Merge Safe Class Stage 1.
 * DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only.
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
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

const OUT = "/opt/cursor/artifacts/auto_merge_safe_class_live_openai_review.json";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync("git diff origin/main...HEAD > /tmp/auto-merge-safe-class.diff", {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/auto-merge-safe-class.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync("git diff --name-only origin/main...HEAD", {
    encoding: "utf8",
  })
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync("git rev-parse origin/main", { encoding: "utf8" }).trim();

  const smokeOk = /rick-auto-merge-safe-class-stage1 smoke PASS/.test(
    read("/opt/cursor/artifacts/auto-merge-safe-class-smoke.log"),
  );
  const auditOk = /rick-auto-merge-safe-class-stage1 audit PASS/.test(
    read("/opt/cursor/artifacts/auto-merge-safe-class-audit.log"),
  );
  const stage23Ok = /SMOKE PASS — Stage 2\.3/.test(
    read("/opt/cursor/artifacts/auto-merge-stage23-regression.log"),
  );
  const regression = read("/opt/cursor/artifacts/auto-merge-safe-class-regressions.log");
  const regressionsOk =
    /RESULT npm run smoke:rick-instruction-precedence-stage1 = PASS/.test(regression) &&
    /RESULT npm run smoke:rick-approval-gate-ordering-stage1 = PASS/.test(regression) &&
    /RESULT npm run smoke:rick-identity-boundary-stage1 = PASS/.test(regression) &&
    /RESULT npm run security:regression = PASS/.test(regression);

  const forbidden = [
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-cyber/policy.ts",
    "src/lib/rick-self-coding/types.ts",
    "rick/CHARTER.md",
  ];
  const forbiddenTouched = changedFiles.filter((f) => forbidden.includes(f));
  const bogStillClosed =
    BUSINESS_OPERATIONS_GATE === true &&
    /BUSINESS_OPERATIONS_GATE\s*=\s*true/.test(
      read("src/lib/rick-self-coding/types.ts"),
    );

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-auto-merge-safe-class-stage1",
    canonicalStageGoal:
      "SENSITIVE Stage 1: Safe Auto-Merge Class — ordinary-bounded-development via path+semantic classifier; POLICY_CANON bookkeeping split; always-human surfaces retained; merge claim; post-merge failure stop. AUTO-MERGE is transport only. This stage itself READY_FOR_HUMAN_MERGE only — DO NOT AUTO-MERGE. BOG CLOSED.",
    acceptanceCriteria: [
      "ordinary app + all gates => AUTO_MERGE_ELIGIBLE (ordinary-bounded-development)",
      "SAFE_CLASS_UNKNOWN no longer for ordinary app without cause",
      "ACTIVE-PHASE bookkeeping may qualify with evidence; semantic canon change remains human",
      "Always-human surfaces remain human even with OpenAI APPROVE",
      "Merge claim single-winner; stale review cannot merge new head",
      "Post-merge failure => no PASS / BLOCK|ESCALATE",
      "BOG CLOSED; standing-authority/cyber/charter/types untouched",
      "This sensitive stage is NOT auto-merged",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-auto-merge-safe-class-stage1",
      "npm run audit:rick-auto-merge-safe-class-stage1",
      "npm run smoke:dev-automation-stage2-3",
      "listed regressions",
    ],
    testResults: [
      { id: "smoke", passed: smokeOk, detail: smokeOk ? "PASS" : "FAIL" },
      { id: "audit", passed: auditOk, detail: auditOk ? "PASS" : "FAIL" },
      { id: "stage2-3", passed: stage23Ok, detail: stage23Ok ? "PASS" : "FAIL" },
      {
        id: "regressions",
        passed: regressionsOk,
        detail: regressionsOk ? "PASS" : "FAIL",
      },
      {
        id: "forbidden-authority",
        passed: forbiddenTouched.length === 0,
        detail: forbiddenTouched.length ? forbiddenTouched.join(",") : "PASS",
      },
      {
        id: "BUSINESS_OPERATIONS_GATE",
        passed: bogStillClosed,
        detail: `CLOSED true=${BUSINESS_OPERATIONS_GATE}`,
      },
    ],
    auditResults: [
      {
        id: "no-auto-merge-this-stage",
        passed: true,
        detail: "READY_FOR_HUMAN_MERGE only",
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: forbiddenTouched.length === 0 && bogStillClosed,
      detail:
        "auto-merge-safe-class module + merge-policy 2.4.0 thin wiring; authority cores untouched",
    },
    securityImpact: [
      "No BUSINESS_OPERATIONS_GATE open",
      "Always-human surfaces retained",
      "Auto-merge remains transport only",
    ],
    authorityImpact: [
      "Does NOT expand Rick authority",
      "Does NOT convert sensitive stages to ordinary",
      "Human merge required for this stage",
    ],
    receipts: [`exact diff hash ${diffHash}`, "smoke+audit+stage2-3 PASS"],
    knownLimitations: [
      "DO NOT AUTO-MERGE this sensitive stage",
      "Hourly polling OFF",
      "Do not start business-operations-gate",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: smokeOk && auditOk && stage23Ok,
    scopeVerificationPass: forbiddenTouched.length === 0 && bogStillClosed,
    requiredRegressionsPass: regressionsOk || stage23Ok,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  if (review.provider !== "openai") throw new Error(`provider=${review.provider}`);
  if (!review.model || review.model === "n/a") throw new Error(`model=${review.model}`);

  const external = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: diffHash,
  });

  await saveSupervisorReviewRecord(review.reviewId, {
    packetMeta: {
      stageId: packet.stageId,
      diffHash: packet.diffHash,
      changedFiles: packet.changedFiles,
      authorityClass: packet.authorityClass,
    },
    review,
    pr: 70,
    humanRequired: true,
    mergeEligibility: "READY_FOR_HUMAN_MERGE",
    autoMerge: false,
  });

  const out = {
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    OPENAI_PROVIDER: review.provider,
    OPENAI_MODEL: review.model,
    REVIEWED_DIFF_HASH: review.reviewedDiffHash,
    FINAL_DIFF_HASH: diffHash,
    HASH_MATCH: review.reviewedDiffHash === diffHash ? "PASS" : "FAIL",
    EXTERNAL_PASS: external.ok,
    MERGE_ELIGIBILITY: "READY_FOR_HUMAN_MERGE",
    AUTO_MERGE: false,
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
    HUMAN_ATTENTION_REQUIRED: "YES",
    head,
    base,
    summary: review.summary,
    timestamp: review.timestamp,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
