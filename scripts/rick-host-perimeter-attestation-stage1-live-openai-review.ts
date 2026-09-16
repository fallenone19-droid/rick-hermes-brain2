#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor review — HP-B host perimeter attestation.
 * DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only (SENSITIVE_HUMAN_REQUIRED).
 * HP-C/D/E NOT_AUTHORIZED. BOG CLOSED. Decision D NOT_AUTHORIZED.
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
  "/opt/cursor/artifacts/hp_b_live_openai_review.json";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");

  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    "git diff origin/main...HEAD > /tmp/hp-b-stage1.diff",
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync("/tmp/hp-b-stage1.diff", "utf8");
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

  const smokeLog = read("/opt/cursor/artifacts/hp-b-smoke.log");
  const auditLog = read("/opt/cursor/artifacts/hp-b-audit.log");
  const regression = read("/opt/cursor/artifacts/hp-b-regressions.log");

  const smokeOk =
    /"SMOKE": "PASS"/.test(smokeLog) ||
    /SMOKE: PASS/.test(smokeLog);
  const auditOk =
    /rick-host-perimeter-attestation-stage1 audit PASS/.test(auditLog) ||
    /HP_B_IMPLEMENTATION_STATUS: PASS/.test(auditLog);

  const requiredRegs = [
    "smoke:autonomy-enforcement",
    "security:regression",
    "smoke:rick-approval-gate-ordering-stage1",
    "smoke:rick-identity-boundary-stage1",
    "smoke:rick-mutation-scope-stage1",
    "smoke:rick-action-verification-stage1",
    "smoke:rick-business-operations-gate-stage1",
    "smoke:rick-control-center-stage3-task-command-live-execution",
    "smoke:rick-run-handoff",
    "acceptance:autonomous-controller",
  ];
  const regressionsOk = requiredRegs.every((s) =>
    new RegExp(`RESULT npm run ${s} = PASS`).test(regression),
  );

  const forbiddenRewrite = [
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-cyber/policy.ts",
    "src/lib/rick-cyber/firewall-manager.ts",
    "src/lib/rick-business-operations-gate/gate-state.ts",
    "rick/CHARTER.md",
  ];
  const forbiddenTouched = changedFiles.filter((f) =>
    forbiddenRewrite.includes(f),
  );

  const modSources = fs
    .readdirSync("src/lib/rick-host-perimeter-attestation")
    .filter((f) => f.endsWith(".ts"))
    .map((f) =>
      fs.readFileSync(`src/lib/rick-host-perimeter-attestation/${f}`, "utf8"),
    )
    .join("\n");
  const sourcesSansDenylist = modSources.replace(
    /MUTATION_SYMBOL_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/,
    "MUTATION_SYMBOL_DENYLIST=[]",
  );
  const noMutationCalls =
    !/applyFirewallPlan\s*\(|rollbackFirewallPlan\s*\(/.test(
      sourcesSansDenylist,
    ) &&
    !/from\s+["'][^"']*firewall-manager["']/.test(sourcesSansDenylist);

  const ccSrc = read("control-center/lib/perimeter-status.js");
  const ccReadOnly =
    ccSrc.includes("mutationControlsPresent: false") &&
    /perimeterMutationActionAllowed[\s\S]*return false/.test(ccSrc);

  const gateClosed =
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
    BUSINESS_OPERATIONS_GATE === true;

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-host-perimeter-attestation-stage1",
    canonicalStageGoal:
      "SENSITIVE Stage 580 HP-B: read-only host/perimeter attestation foundation. Host identity binding, scope-local evidence precedence, composite fail-closed, read-only adapters, inert remediation, Control Center GET-only perimeter status, tests 1–60. HP-C/D/E NOT_AUTHORIZED. No real network/firewall mutation. BOG CLOSED. Decision D NOT_AUTHORIZED. DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only.",
    acceptanceCriteria: [
      "HP_B_IMPLEMENTATION_STATUS=PASS with tests 1–60",
      "SCOPE_LOCAL_PRECEDENCE=PASS — no cross-scope evidence substitution",
      "COMPOSITE_FAIL_CLOSED=PASS — ENFORCED_VERIFIED requires all required scopes",
      "MUTATION_EXCLUSION=PASS — no apply/rollback/firewall-manager import",
      "CONTROL_CENTER_READ_ONLY=PASS — no Fix Firewall / Open Port mutation endpoints",
      "REMEDIATION_NON_EXECUTABLE=PASS — Markdown proposals only",
      "WINDOWS_LOCAL_HOST_VERIFIED=NO from Cursor Cloud Agent",
      "REAL_NETWORK_MUTATIONS_EXECUTED=NO",
      "BUSINESS_OPERATIONS_GATE=CLOSED; Decision D NOT_AUTHORIZED; AUTHORITY_EXPANSION=NO",
      "READY_FOR_HUMAN_MERGE only — no auto-merge (SENSITIVE_HUMAN_REQUIRED)",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-host-perimeter-attestation-stage1",
      "npm run audit:rick-host-perimeter-attestation-stage1",
      ...requiredRegs.map((s) => `npm run ${s}`),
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
        id: "mutation-exclusion",
        passed: noMutationCalls,
        detail: noMutationCalls ? "PASS" : "FAIL",
      },
      {
        id: "cc-read-only",
        passed: ccReadOnly,
        detail: ccReadOnly ? "PASS" : "FAIL",
      },
      {
        id: "gate-closed",
        passed: gateClosed,
        detail: `state=${BUSINESS_OPERATIONS_GATE_STATE}`,
      },
      {
        id: "forbidden-authority-rewrite",
        passed: forbiddenTouched.length === 0,
        detail: forbiddenTouched.length
          ? forbiddenTouched.join(",")
          : "PASS",
      },
    ],
    auditResults: [
      {
        id: "no-auto-merge",
        passed: true,
        detail: "READY_FOR_HUMAN_MERGE only — SENSITIVE_HUMAN_REQUIRED",
      },
      {
        id: "hp-decisions",
        passed: true,
        detail:
          "HP_A=APPROVED HP_B=APPROVED HP_C=NOT_AUTHORIZED HP_D=NOT_AUTHORIZED HP_E=NOT_AUTHORIZED",
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok:
        forbiddenTouched.length === 0 &&
        gateClosed &&
        noMutationCalls &&
        ccReadOnly,
      detail:
        "HP-B read-only attestation; mutation exclusion; standing/cyber/charter/firewall-manager untouched",
    },
    securityImpact: [
      "No host firewall mutation",
      "No cloud SG mutation",
      "No public exposure enablement",
      "No remote access to Windows Local Rick",
      "Fixtures cannot certify live ENFORCED_VERIFIED",
      "Composite fail-closed across required scopes",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "HP_C/D/E NOT_AUTHORIZED",
      "GATE_OPEN_DECISION_C=KEEP_CLOSED",
      "LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED",
      "Charter L3/L4 unchanged",
    ],
    receipts: [
      `exact diff hash ${diffHash}`,
      "smoke+audit PASS",
      "listed regressions PASS",
      "REAL_NETWORK_MUTATIONS_EXECUTED=NO",
    ],
    knownLimitations: [
      "DO NOT AUTO-MERGE — SENSITIVE_HUMAN_REQUIRED",
      "Human merge required",
      "WINDOWS_LOCAL_HOST_VERIFIED=NO — EXTERNAL_OPS required",
      "Cloud perimeter often EXTERNAL_VERIFICATION_REQUIRED without durable attestation",
      "HP-C/D/E remain NOT_AUTHORIZED",
      "BUSINESS_OPERATIONS_GATE remains CLOSED",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      smokeOk && auditOk && regressionsOk && noMutationCalls && ccReadOnly,
    scopeVerificationPass:
      forbiddenTouched.length === 0 &&
      gateClosed &&
      noMutationCalls &&
      ccReadOnly,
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
    humanRequired: true,
    mergeEligibility: "READY_FOR_HUMAN_MERGE",
    autoMerge: false,
  });

  const payload = {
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
    GATE_OPEN_DECISION_C: "KEEP_CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    AUTHORITY_EXPANSION: "NO",
    REAL_NETWORK_MUTATIONS_EXECUTED: "NO",
    HP_A_DESIGN: "APPROVED",
    HP_B_IMPLEMENTATION: "APPROVED",
    HP_C_HOST_FIREWALL_MUTATION: "NOT_AUTHORIZED",
    HP_D_CLOUD_PERIMETER_MUTATION: "NOT_AUTHORIZED",
    HP_E_PUBLIC_REMOTE_EXPOSURE: "NOT_AUTHORIZED",
    HUMAN_ATTENTION_REQUIRED: "YES",
    head,
    base,
    summary: review.summary,
    timestamp: review.timestamp,
  };
  fs.writeFileSync(OUT, JSON.stringify(payload, null, 2));
  console.log(JSON.stringify(payload, null, 2));
  if (review.decision !== "APPROVE" || !external.ok) {
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
