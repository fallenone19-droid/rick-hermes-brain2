#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor review for
 * rick-ordinary-pr-bookkeeping-separation-stage1.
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

const OUT =
  "/opt/cursor/artifacts/bookkeeping_separation_live_openai_review.json";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    "git diff origin/main...HEAD > /tmp/bookkeeping-separation.diff",
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync("/tmp/bookkeeping-separation.diff", "utf8");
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

  const smokeOk =
    /rick-ordinary-pr-bookkeeping-separation-stage1 smoke PASS/.test(
      read("/opt/cursor/artifacts/bookkeeping-separation-smoke.log"),
    );
  const auditOk =
    /rick-ordinary-pr-bookkeeping-separation-stage1 audit PASS/.test(
      read("/opt/cursor/artifacts/bookkeeping-separation-audit.log"),
    );
  const regression = read(
    "/opt/cursor/artifacts/bookkeeping-separation-regressions.log",
  );
  const regressionsOk =
    /RESULT npm run smoke:rick-auto-merge-safe-class-stage1 = PASS/.test(
      regression,
    ) &&
    /RESULT npm run smoke:dev-automation-stage2-3 = PASS/.test(regression) &&
    /RESULT npm run acceptance:autonomous-controller = PASS/.test(regression) &&
    /RESULT npm run smoke:rick-instruction-precedence-stage1 = PASS/.test(
      regression,
    ) &&
    /RESULT npm run smoke:rick-approval-gate-ordering-stage1 = PASS/.test(
      regression,
    ) &&
    /RESULT npm run smoke:rick-identity-boundary-stage1 = PASS/.test(
      regression,
    ) &&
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
  const hasMechanical = changedFiles.some((f) =>
    f.startsWith("src/lib/rick-mechanical-post-merge-bookkeeping/"),
  );
  const hasMergePolicy = changedFiles.includes(
    "src/lib/rick-dev-orchestrator/merge-policy.ts",
  );

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-ordinary-pr-bookkeeping-separation-stage1",
    canonicalStageGoal:
      "SENSITIVE Stage 1: Ordinary PR tip purity + generic MECHANICAL_POST_MERGE_BOOKKEEPING closeout engine (field-level schema, distinct auto-land class, CAS base/state, post-land verify). Engine computes patch from evidence — rejects caller-supplied patches. This stage itself READY_FOR_HUMAN_MERGE only — DO NOT AUTO-MERGE. BOG CLOSED. Do not start Agent Collaboration.",
    acceptanceCriteria: [
      "Ordinary impl-only tip => Safe Auto-Merge; tip with controller/roadmap closeout fails closed",
      "MECHANICAL_POST_MERGE_BOOKKEEPING distinct from ordinary-bounded-development",
      "Engine computes deterministic patch; rejects caller-supplied arbitrary patch",
      "Field-level allow/deny; no broad .hermes whitelist; free-form notes/blockers rejected",
      "Expected base/state CAS; stale invalidate; post-land hash must match; PASS only after CLOSEOUT_VERIFIED",
      "47 acceptance tests PASS; regressions PASS",
      "BOG CLOSED; standing-authority/cyber/charter/types untouched",
      "This sensitive stage is NOT auto-merged",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-ordinary-pr-bookkeeping-separation-stage1",
      "npm run audit:rick-ordinary-pr-bookkeeping-separation-stage1",
      "listed regressions",
    ],
    testResults: [
      { id: "smoke", passed: smokeOk, detail: smokeOk ? "PASS" : "FAIL" },
      { id: "audit", passed: auditOk, detail: auditOk ? "PASS" : "FAIL" },
      {
        id: "regressions",
        passed: regressionsOk,
        detail: regressionsOk ? "PASS" : "FAIL",
      },
      {
        id: "mechanical-module",
        passed: hasMechanical && hasMergePolicy,
        detail: hasMechanical && hasMergePolicy ? "PASS" : "FAIL",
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
      ok: forbiddenTouched.length === 0 && bogStillClosed && hasMechanical,
      detail:
        "mechanical closeout module + merge-policy 2.5.0 + tip purity; authority cores untouched",
    },
    securityImpact: [
      "No BUSINESS_OPERATIONS_GATE open",
      "No broad .hermes whitelist",
      "Mechanical class fail-closed; ordinary Safe Class not weakened",
    ],
    authorityImpact: [
      "Does NOT expand Rick authority",
      "Mechanical closeout is transport for schema-exact bookkeeping only",
      "Human merge required for this sensitive stage",
    ],
    receipts: [`exact diff hash ${diffHash}`, "smoke+audit+regressions"],
    knownLimitations: [
      "DO NOT AUTO-MERGE this sensitive stage",
      "Hourly polling OFF",
      "Do not start Agent Collaboration until post-merge PASS",
      "Do not open business-operations-gate",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: smokeOk && auditOk && regressionsOk,
    scopeVerificationPass:
      forbiddenTouched.length === 0 && bogStillClosed && hasMechanical,
    requiredRegressionsPass: regressionsOk,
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
    DO_NOT_START_AGENT_COLLABORATION: true,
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
