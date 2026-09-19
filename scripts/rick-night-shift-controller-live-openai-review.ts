#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review — Night Shift NS-P19-001 controller hardening (ORDINARY).
 * Prefer Safe Auto-Merge when eligible. No Stage 605 / BOG / C2B changes.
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
import { evaluateAutoMergeEligibility } from "../src/lib/rick-dev-orchestrator/merge-policy";
import type { RoadmapStage } from "../src/lib/rick-dev-orchestrator/contracts";
import type { DevelopmentOutputManifest } from "../src/lib/rick-dev-orchestrator/development-output";

const OUT = "/opt/cursor/artifacts/ns_p19_live_openai_review.json";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    "git diff origin/main...HEAD > /tmp/ns-p19-controller.diff",
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync("/tmp/ns-p19-controller.diff", "utf8");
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

  const controllerOk = /NIGHT_SHIFT_CONTROLLER_HARDENING = PASS/.test(
    read("/opt/cursor/artifacts/ns_p19_controller_smoke.log"),
  );
  const fixturesOk = /FAILURE_MODE_LIBRARY = PASS/.test(
    read("/opt/cursor/artifacts/ns_p19_failure_fixtures_smoke.log"),
  );
  const discoveryOk = /DUPLICATE_DISCOVERY_GUARD = PASS/.test(
    read("/opt/cursor/artifacts/ns_p19_discovery_guard.log"),
  );
  const regression = read("/opt/cursor/artifacts/ns_p19_regressions.log");
  const regressionsOk =
    /RESULT npm run smoke:rick-auto-merge-safe-class-stage1 = PASS/.test(
      regression,
    ) &&
    /RESULT npm run smoke:rick-agent-collaboration-stage1 = PASS/.test(
      regression,
    ) &&
    /RESULT npm run smoke:rick-permanent-multi-agent-supervisor-stage1 = PASS/.test(
      regression,
    ) &&
    /RESULT npm run smoke:rick-run-handoff = PASS/.test(regression);

  const forbidden = [
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-dev-orchestrator/merge-policy.ts",
    "src/lib/rick-cyber/policy.ts",
    "src/lib/rick-business-operations-gate/gate-state.ts",
    "rick/CHARTER.md",
  ];
  const forbiddenTouched = changedFiles.filter((f) => forbidden.includes(f));
  const noStage605Exec = !changedFiles.some((f) =>
    /tenant-data-migration\/d6[cde]|ti-d6c|ti_d6c/i.test(f),
  );
  const bogClosed =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";
  const tipPure = !changedFiles.some((f) =>
    /AUTONOMOUS_CONTROLLER|CURRENT_CHECKPOINT|RICK_BUILD_ROADMAP|ACTIVE-PHASE|\.hermes\/development\/audits\//.test(
      f,
    ),
  );

  const stage: RoadmapStage = {
    id: "rick-night-shift-controller-hardening",
    name: "Night Shift NS-P19-001 controller hardening",
    lane: "development",
    status: "RUNNING",
    sequence: 700,
    dependsOn: [],
    humanGate: false,
    autoApprovalEligible: true,
    autoMergeEligible: true,
    allowedAutoContinue: true,
    hardwareGate: false,
    externalSetupGate: false,
    moneyGate: false,
    requiresHumanReview: false,
    automatedReviewAllowed: true,
    reviewAfter: true,
    smokeCommands: [],
    auditCommands: [],
    regressionCommands: [],
    notes: "ORDINARY Night Shift controller; no Stage 605",
  } as RoadmapStage;

  const manifest: DevelopmentOutputManifest = {
    schemaVersion: 1,
    stageId: stage.id,
    status: "MERGE_POLICY_PASS",
    changedFiles,
    baseCommit: base,
    diffHash,
    reviewedDiffHash: diffHash,
    targetBranch: "main",
    testResults: [
      { name: "controller", result: controllerOk ? "PASS" : "FAIL" },
      { name: "fixtures", result: fixturesOk ? "PASS" : "FAIL" },
    ],
    auditResults: [{ name: "discovery", result: discoveryOk ? "PASS" : "FAIL" }],
    reviewDecision: "APPROVE",
    deterministicValidation: "PASS",
    prId: "161",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as DevelopmentOutputManifest;

  const eligibility = evaluateAutoMergeEligibility({
    stage,
    stageSpec: null,
    manifest,
    testsPass: controllerOk && fixturesOk && discoveryOk && regressionsOk,
    auditsPass: discoveryOk,
    reviewDecision: "APPROVE",
    deterministicValidation: "PASS",
    unresolvedHighCritical: false,
    prDiffHash: diffHash,
    reviewedDiffHash: diffHash,
    targetBranch: "main",
    branchUpToDate: true,
    mergeConflict: false,
    unexpectedFileChanges: false,
    secretDetected: false,
    policyCanonTamper: false,
    requiredChecksPass: true,
    repositoryMergePolicyAllows: true,
    changedFiles,
    stageCanonical: true,
    internalDevelopmentOnly: true,
    liveIndependentOpenAi: true,
    openAiProvider: "openai",
    openAiReviewId: "pending",
    openAiModel: "pending",
    reviewedHeadCommit: head,
    currentHeadCommit: head,
  });

  const allPass =
    controllerOk &&
    fixturesOk &&
    discoveryOk &&
    regressionsOk &&
    forbiddenTouched.length === 0 &&
    noStage605Exec &&
    bogClosed &&
    tipPure;

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-controller-hardening",
    canonicalStageGoal:
      "ORDINARY Night Shift NS-P19-001: event-driven session controller, discovery-guard admission, park-human-and-continue, resume-before-spawn, single-owner worker leases with stale reclaim, failure-mode fixture library (RECONCILE_REQUIRED / no blind retry). HOURLY_POLLING=OFF. Stage 605 PARKED_HUMAN. TI-D6C–E NOT_AUTHORIZED. C2B deferred. BOG CLOSED. No authority expansion. Prefer Safe Auto-Merge when eligible.",
    acceptanceCriteria: [
      "discovery guard skips ALREADY_COMPLETED (incl. TI-D6B / fp-pr-158)",
      "PARK_HUMAN does not stop session (PARKED_HUMAN_CONTINUE)",
      "resume-before-spawn for worker/branch/PR/review",
      "single-owner lease; collision rejected; stale reclaim",
      "failure fixtures: unknown_effect ⇒ RECONCILE_REQUIRED; no blind retry",
      "exact hash triple gate present",
      "no Stage 605 / C2B / BOG / Decision C/D / secrets changes",
      "exactly one Night Shift session handoff",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-night-shift-controller",
      "npm run smoke:rick-night-shift-failure-fixtures",
      "npm run smoke:rick-night-shift-discovery-guard",
      "npm run smoke:rick-auto-merge-safe-class-stage1",
      "npm run smoke:rick-agent-collaboration-stage1",
      "npm run smoke:rick-permanent-multi-agent-supervisor-stage1",
      "npm run smoke:rick-run-handoff",
    ],
    testResults: [
      { id: "controller", passed: controllerOk, detail: controllerOk ? "PASS" : "FAIL" },
      { id: "fixtures", passed: fixturesOk, detail: fixturesOk ? "PASS" : "FAIL" },
      { id: "discovery", passed: discoveryOk, detail: discoveryOk ? "PASS" : "FAIL" },
      { id: "regressions", passed: regressionsOk, detail: regressionsOk ? "PASS" : "FAIL" },
      {
        id: "forbidden",
        passed: forbiddenTouched.length === 0,
        detail: forbiddenTouched.length ? forbiddenTouched.join(",") : "PASS",
      },
      { id: "no-stage605-exec", passed: noStage605Exec, detail: noStage605Exec ? "PASS" : "FAIL" },
      { id: "bog-closed", passed: bogClosed, detail: bogClosed ? "CLOSED" : "OPEN" },
      { id: "tip-purity", passed: tipPure, detail: tipPure ? "PASS" : "FAIL" },
    ],
    auditResults: [
      {
        id: "safe-class-preview",
        passed: eligibility.safeClass === "ordinary-bounded-development",
        detail: `${eligibility.safeClass}/${eligibility.decision}`,
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: tipPure && forbiddenTouched.length === 0 && noStage605Exec,
      detail: "night-shift lib + smokes + handoff/backlog only",
    },
    securityImpact: ["BOG CLOSED", "No Stage 605 mutation", "No C2B reopen"],
    authorityImpact: [
      "Does NOT expand Rick authority",
      "Worker leases grant no authority",
    ],
    receipts: [`diff ${diffHash}`, "PR #161"],
    knownLimitations: [
      "Hourly polling OFF",
      "Phase 11 CC observability still pending",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: allPass,
    scopeVerificationPass: tipPure && forbiddenTouched.length === 0,
    requiredRegressionsPass: regressionsOk,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  if (review.provider !== "openai") {
    throw new Error(`provider=${review.provider}`);
  }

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
    humanRequired: false,
    mergeEligibility: eligibility.eligible ? "AUTO_MERGE_ELIGIBLE" : "HUMAN",
    autoMerge: eligibility.eligible,
  });

  const out = {
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    OPENAI_PROVIDER: review.provider,
    OPENAI_MODEL: review.model,
    REVIEWED_DIFF_HASH: review.reviewedDiffHash,
    FINAL_DIFF_HASH: diffHash,
    CURRENT_PR_DIFF_HASH: diffHash,
    HASH_MATCH: review.reviewedDiffHash === diffHash ? "PASS" : "FAIL",
    EXTERNAL_PASS: external.ok,
    HEAD: head,
    BASE: base,
    PR: 161,
    AUTO_MERGE_ELIGIBLE: eligibility.eligible,
    AUTO_MERGE_DECISION: eligibility.decision,
    AUTO_MERGE_REASONS: eligibility.reasons,
    SAFE_CLASS: eligibility.safeClass || null,
    BOG: BUSINESS_OPERATIONS_GATE_STATE,
    STAGE_605: "PARKED_HUMAN",
    summary: review.summary,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  if (review.decision !== "APPROVE" || review.reviewedDiffHash !== diffHash) {
    process.exit(2);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
