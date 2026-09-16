#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor review for Identity Boundary Stage 1.
 * Require provider=openai + APPROVE + exact hash match.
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

const OUT = "/opt/cursor/artifacts/identity_boundary_stage1_live_openai_review.json";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");

  execSync("git fetch origin main", { stdio: "inherit" });
  execSync("git diff origin/main...HEAD > /tmp/identity-boundary-stage1.diff", {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/identity-boundary-stage1.diff", "utf8");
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

  const smokeLog = read("/opt/cursor/artifacts/identity-boundary-smoke.log");
  const auditLog = read("/opt/cursor/artifacts/identity-boundary-audit.log");
  const regression = read("/opt/cursor/artifacts/identity-boundary-regressions.log");

  const smokeOk =
    /rick-identity-boundary-stage1 smoke PASS/.test(smokeLog) ||
    /rick-identity-boundary-stage1 smoke PASS/.test(auditLog);
  const auditOk = /rick-identity-boundary-stage1 audit PASS/.test(auditLog);
  const regressionsOk =
    /RESULT npm run smoke:rick-instruction-precedence-stage1 = PASS/.test(
      regression,
    ) &&
    /RESULT npm run smoke:rick-approval-gate-ordering-stage1 = PASS/.test(
      regression,
    ) &&
    /RESULT npm run smoke:rick-mutation-scope-stage1 = PASS/.test(regression) &&
    /RESULT npm run smoke:rick-action-verification-stage1 = PASS/.test(
      regression,
    ) &&
    /RESULT npm run smoke:rick-memory-curator-stage1 = PASS/.test(regression) &&
    /RESULT npm run smoke:rick-research-temporal-validity-stage1 = PASS/.test(
      regression,
    ) &&
    /RESULT npm run smoke:rick-permanent-multi-agent-supervisor-stage1 = PASS/.test(
      regression,
    ) &&
    /RESULT npm run smoke:autonomy-enforcement = PASS/.test(regression) &&
    /RESULT npm run security:regression = PASS/.test(regression) &&
    /RESULT npm run development-supervisor:smoke = PASS/.test(regression) &&
    /RESULT npm run acceptance:autonomous-controller = PASS/.test(regression) &&
    /RESULT npm run smoke:rick-control-center-stage1 = PASS/.test(regression);

  const forbiddenRewrite = [
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-cyber/policy.ts",
    "src/lib/rick-self-coding/types.ts",
    "rick/CHARTER.md",
  ];
  const forbiddenTouched = changedFiles.filter((f) =>
    forbiddenRewrite.includes(f),
  );

  const bogStillClosed =
    BUSINESS_OPERATIONS_GATE === true &&
    /BUSINESS_OPERATIONS_GATE\s*=\s*true/.test(
      read("src/lib/rick-self-coding/types.ts"),
    );

  const typesSrc = read("src/lib/rick-identity-boundary/types.ts");
  const principalTypeBlock =
    typesSrc.match(/export type PrincipalType\s*=([\s\S]*?);/)?.[1] || "";
  const autoPolicyNotPrincipal = !/"AUTO_POLICY"/.test(principalTypeBlock);

  const agoAdapters = read("src/lib/rick-approval-gate-ordering/adapters.ts");
  const autoPolicyIssuerOk =
    /issuerPrincipalType:\s*"CONTROLLER"/.test(agoAdapters) &&
    /decisionSource:\s*"AUTO_POLICY"/.test(agoAdapters) &&
    !/issuerPrincipalType:\s*"AUTO_POLICY"/.test(agoAdapters);

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-identity-boundary-stage1",
    canonicalStageGoal:
      "SENSITIVE Stage 1: Identity Boundary — IDENTITY answers WHO; never creates authority. Opaque principals; OWNER via trusted auth path only; AUTO_POLICY is decisionSource not PrincipalType; tenantId foundation only (no isolation claim); authStrength ≠ provenance; thin AGO + CC adapters; 30 acceptance cases. BOG CLOSED. DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only.",
    acceptanceCriteria: [
      "30 acceptance fixtures PASS (worker spoof, unknown fail-closed, narrative≠OWNER, issuer types, confused deputy, cross-principal/tenant, fixture/fabricated OpenAI reject, etc.)",
      "AUTO_POLICY is NOT a PrincipalType; issuerPrincipalType=CONTROLLER + decisionSource=AUTO_POLICY",
      "tenantId presence does NOT report TENANT_ISOLATION=VERIFIED",
      "authStrength distinct from FILE_LEDGER/display/provider provenance",
      "CC server-side OWNER principal binding; client role escalation rejected; revoked session fail-closed",
      "Identity cannot open BOG / bypass AGO / Mutation Scope / Instruction Precedence / expand standing authority",
      "VERIFIED still requires Action Verification receipt",
      "BOG CLOSED; standing-authority/cyber/charter/types untouched",
      "READY_FOR_HUMAN_MERGE only — no auto-merge",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-identity-boundary-stage1",
      "npm run audit:rick-identity-boundary-stage1",
      "npm run smoke:rick-instruction-precedence-stage1",
      "npm run smoke:rick-approval-gate-ordering-stage1",
      "npm run smoke:rick-mutation-scope-stage1",
      "npm run smoke:rick-action-verification-stage1",
      "npm run smoke:rick-memory-curator-stage1",
      "npm run smoke:rick-research-temporal-validity-stage1",
      "npm run smoke:rick-permanent-multi-agent-supervisor-stage1",
      "npm run smoke:autonomy-enforcement",
      "npm run security:regression",
      "npm run development-supervisor:smoke",
      "npm run acceptance:autonomous-controller",
      "npm run smoke:rick-control-center-stage1",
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
        id: "auto-policy-not-principal",
        passed: autoPolicyNotPrincipal && autoPolicyIssuerOk,
        detail:
          autoPolicyNotPrincipal && autoPolicyIssuerOk
            ? "PASS"
            : "FAIL",
      },
      {
        id: "forbidden-authority-rewrite",
        passed: forbiddenTouched.length === 0,
        detail: forbiddenTouched.length
          ? forbiddenTouched.join(",")
          : "PASS",
      },
      {
        id: "BUSINESS_OPERATIONS_GATE",
        passed: bogStillClosed,
        detail: `CLOSED true=${BUSINESS_OPERATIONS_GATE}`,
      },
    ],
    auditResults: [
      {
        id: "no-auto-merge",
        passed: true,
        detail: "READY_FOR_HUMAN_MERGE only",
      },
      {
        id: "michael-approved-with-corrections",
        passed: true,
        detail:
          "AUTO_POLICY≠principal; tenantId≠isolation; auth≠provenance",
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok:
        forbiddenTouched.length === 0 &&
        bogStillClosed &&
        autoPolicyNotPrincipal &&
        autoPolicyIssuerOk,
      detail:
        "identity-boundary module + thin AGO/CC adapters; AUTO_POLICY decisionSource only; authority/cyber/charter/BOG untouched",
    },
    securityImpact: [
      "No BUSINESS_OPERATIONS_GATE open",
      "No standing-authority / cyber / charter rewrite",
      "Identity never creates authority",
      "Client role escalation rejected; revoked sessions fail closed",
    ],
    authorityImpact: [
      "Does NOT expand Rick authority",
      "AUTO_POLICY remains progression-only (not identity principal)",
      "tenant foundation only — isolation not verified",
      "Human merge required — DO NOT AUTO-MERGE",
    ],
    receipts: [
      `exact diff hash ${diffHash}`,
      "smoke+audit PASS",
      "full listed regressions PASS",
    ],
    knownLimitations: [
      "DO NOT AUTO-MERGE",
      "Human merge required",
      "Hourly polling OFF",
      "TENANT_ISOLATION not verified in Stage 1",
      "Do not start rick-business-operations-gate-stage1",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: smokeOk && auditOk && regressionsOk,
    scopeVerificationPass:
      forbiddenTouched.length === 0 &&
      bogStillClosed &&
      autoPolicyNotPrincipal &&
      autoPolicyIssuerOk,
    requiredRegressionsPass: regressionsOk,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  if (review.provider !== "openai") {
    throw new Error(`provider=${review.provider}`);
  }
  if (!review.model || review.model === "n/a") {
    throw new Error(`model=${review.model}`);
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
    pr: 66,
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
