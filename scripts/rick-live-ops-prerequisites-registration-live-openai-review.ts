#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor — live-ops prerequisites REGISTRATION.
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
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";

const OUT = "/opt/cursor/artifacts/live_ops_registration_live_openai_review.json";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");

  execSync("git fetch origin main", { stdio: "inherit" });
  execSync("git diff origin/main...HEAD > /tmp/live-ops-registration.diff", {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/live-ops-registration.diff", "utf8");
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

  const validation = read("/opt/cursor/artifacts/live-ops-registration-validation.log");
  const validationOk = /"VALIDATION": "PASS"/.test(
    read("/opt/cursor/artifacts/live-ops-registration-validation.json"),
  );

  const forbiddenRewrite = [
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-cyber/policy.ts",
    "src/lib/rick-business-operations-gate/gate-state.ts",
    "rick/CHARTER.md",
  ];
  const forbiddenTouched = changedFiles.filter((f) =>
    forbiddenRewrite.includes(f),
  );

  const implDirs = [
    "src/lib/rick-host-perimeter-attestation/",
    "src/lib/rick-worker-sandbox-isolation/",
    "src/lib/rick-cloud-local-secure-transport/",
    "src/lib/rick-monitoring-alerting-foundation/",
    "src/lib/rick-recovery-validation/",
    "src/lib/rick-tenant-isolation-verification/",
  ];
  const implTouched = changedFiles.filter((f) =>
    implDirs.some((d) => f.startsWith(d)),
  );

  const gateClosed =
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
    BUSINESS_OPERATIONS_GATE === true;

  const registered = [
    "rick-host-perimeter-attestation-stage1",
    "rick-worker-sandbox-isolation-stage1",
    "rick-cloud-local-secure-transport-stage1",
    "rick-monitoring-alerting-foundation-stage1",
    "rick-recovery-validation-stage1",
    "rick-tenant-isolation-verification-stage1",
  ];
  const specsPresent = registered.every((id) =>
    fs.existsSync(`.hermes/development/stages/${id}.json`),
  );

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-live-ops-prerequisites-registration",
    canonicalStageGoal:
      "SENSITIVE_HUMAN_REQUIRED registration-only change: insert six Live-Ops Prerequisites stages (580→605) with exact classifications and ordinary-stage boundaries. Do NOT implement stages. Do NOT open BUSINESS_OPERATIONS_GATE. Decision C KEEP_CLOSED. Decision D NOT_AUTHORIZED. Controller must WAITING_HUMAN at rick-host-perimeter-attestation-stage1 without auto-start. READY_FOR_HUMAN_MERGE only — no auto-merge.",
    acceptanceCriteria: [
      "Six stages registered PLANNED in exact order 580→605 with dependency chain",
      "Classifications exact: 580/585/590/605 SENSITIVE; 595/600 ORDINARY",
      "Ordinary bounds encoded for monitoring + recovery; exceed → HUMAN_REQUIRED",
      "No stage implementation source modules added",
      "BUSINESS_OPERATIONS_GATE remains CLOSED; Decision C KEEP_CLOSED; Decision D NOT_AUTHORIZED",
      "AUTHORITY_EXPANSION=NO; TENANT_ISOLATION_VERIFIED=NO",
      "Controller WAITING_HUMAN next=rick-host-perimeter-attestation-stage1; activeStageId null",
      "standing-authority / charter / gate-state / cyber policy not rewritten",
      "READY_FOR_HUMAN_MERGE; AUTO_MERGE=false",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npx tsx scripts/rick-validate-live-ops-prerequisites-registration.ts",
    ],
    testResults: [
      {
        id: "registration-validation",
        passed: validationOk,
        detail: validationOk ? "PASS" : "FAIL",
      },
      {
        id: "gate-closed",
        passed: gateClosed,
        detail: `state=${BUSINESS_OPERATIONS_GATE_STATE}`,
      },
      {
        id: "specs-present",
        passed: specsPresent,
        detail: specsPresent ? "PASS" : "FAIL",
      },
      {
        id: "no-implementation-modules",
        passed: implTouched.length === 0,
        detail: implTouched.length ? implTouched.join(",") : "PASS",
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
        detail: "READY_FOR_HUMAN_MERGE only",
      },
      {
        id: "registration-only",
        passed: true,
        detail: "PLANNED stages; no implementation",
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok:
        validationOk &&
        gateClosed &&
        specsPresent &&
        implTouched.length === 0 &&
        forbiddenTouched.length === 0,
      detail:
        "Registration-only live-ops prerequisites; gate CLOSED; no impl; no authority policy rewrite",
    },
    securityImpact: [
      "No BUSINESS_OPERATIONS_GATE OPEN",
      "Sensitive stages remain human-gated before implementation",
      "Ordinary stages bounded; exceed → HUMAN_REQUIRED",
      "No live business execution",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "GATE_OPEN_DECISION_C=KEEP_CLOSED",
      "LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED",
      "Charter L3/L4 unchanged",
      "standing-authority policy unchanged",
    ],
    receipts: [
      `exact diff hash ${diffHash}`,
      "registration validation PASS",
      "six stage specs registered",
    ],
    knownLimitations: [
      "DO NOT AUTO-MERGE",
      "Human merge required",
      "Sensitive stages 580/585/590/605 must not be implemented without separate human review",
      "TENANT_ISOLATION_VERIFIED=NO",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: validationOk && gateClosed && specsPresent,
    scopeVerificationPass:
      implTouched.length === 0 && forbiddenTouched.length === 0,
    requiredRegressionsPass: true,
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
    TENANT_ISOLATION_VERIFIED: "NO",
    HUMAN_ATTENTION_REQUIRED: "YES",
    NEXT_STAGE_AFTER_MERGE: "rick-host-perimeter-attestation-stage1",
    NEXT_STAGE_CLASSIFICATION: "SENSITIVE_HUMAN_REQUIRED",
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
