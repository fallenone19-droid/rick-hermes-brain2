#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review — TI-C2B residual repair #246
 * (hermes_software_factory_events flat-write fix).
 */
import fs from "node:fs";
import { execSync } from "node:child_process";
import {
  buildSupervisorReviewPacket,
  hashExactDiff,
  reviewWithSupervisor,
  evaluateExternalPass,
  saveSupervisorReviewRecord,
} from "@/lib/rick-development-supervisor";
import { openaiSecretStatus } from "@/lib/rick-dev-review/openai-client";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "@/lib/rick-business-operations-gate";

const OUT = "/opt/cursor/artifacts/ti_c2b_residual_repair_246_live_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ti-c2b-residual-246.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-c2b-residual-246.diff", "utf8");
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
  const bog =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const smokeLog = read("/opt/cursor/artifacts/ti_c2b_smoke.log");
  const auditLog = read("/opt/cursor/artifacts/ti_c2b_audit.log");
  const c2aLog = read("/opt/cursor/artifacts/ti_c2a_regression_after_c2b.log");
  const residualLog = read(
    "/opt/cursor/artifacts/ti-c2b-residual-closeout-proof.log",
  );
  const smokeOk =
    /C2B_TEST_STATUS = PASS/.test(smokeLog) &&
    /MISSING_TESTS = 0/.test(smokeLog);
  const gapsOk = /HIGH_RISK_GAPS_REMAINING = 0/.test(smokeLog);
  const auditOk =
    /rick-tenant-isolation-enforcement-c2b audit PASS/.test(auditLog);
  const c2aOk = /"SMOKE": "PASS"/.test(c2aLog);
  const residualOk =
    /HERMES_SOFTWARE_FACTORY_EVENTS_SAFE = YES/.test(residualLog) &&
    /BOUND_HERMES_EVENT_TO_FLAT_SHARED_PATH = NO/.test(residualLog) &&
    /CORE_TASKS_JSON_SAFE = YES/.test(residualLog) &&
    /C2B_INVARIANT_VIOLATION_FOUND = NO/.test(residualLog);

  const scopeOk =
    changedFiles.every(
      (f) =>
        f.startsWith("src/lib/rick-software-factory/") ||
        f === "scripts/rick-tenant-isolation-enforcement-c2b-smoke.ts" ||
        f === "scripts/rick-ti-c2b-two-residual-path-proof.ts",
    ) &&
    changedFiles.includes("src/lib/rick-software-factory/events.ts") &&
    !changedFiles.some((f) =>
      /c3|worker-authz|ti-c3|historical|d6[cde]-ops|bog/i.test(f),
    );

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-ti-c2b-residual-repair",
    canonicalStageGoal:
      "SENSITIVE residual repair for TI-C2B PR #246: route hermes_software_factory_events NEW writes through C2B Hermes IO (tenants/{id}/ or legacy-unbound/), never flat shared. core_tasks_json unchanged (NOT_TENANT_SENSITIVE). No TI-C3. No historical D6 rebind. No BOG open. TENANT_ISOLATION_VERIFIED=NO. Keep fp-pr-244 as C2B completion fingerprint.",
    acceptanceCriteria: [
      "REPAIR_SCOPE = TI_C2B_ONLY",
      "BOUND_HERMES_EVENT_TO_FLAT_SHARED_PATH = NO",
      "HERMES_SOFTWARE_FACTORY_EVENTS_SAFE = YES",
      "CORE_TASKS_JSON_SAFE = YES (NOT_TENANT_SENSITIVE; no code change required)",
      "C2B_TEST_STATUS = PASS; MISSING_TESTS = 0; HIGH_RISK_GAPS_REMAINING = 0",
      "AUTHORITY_EXPANSION = NO; TI_C3 = NOT_AUTHORIZED",
      "HISTORICAL_REBIND = NO; UNKNOWN_AGO_MUTATION = NO",
      "exact hash bind after freeze",
    ],
    authorityClass: "SENSITIVE_HUMAN_REQUIRED",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "proof:rick-ti-c2b-two-residual-path-proof",
      "smoke:rick-tenant-isolation-enforcement-c2b",
      "audit:rick-tenant-isolation-enforcement-c2b",
      "smoke:rick-tenant-isolation-enforcement-c2a",
      "smoke:rick-software-factory-stage1",
    ],
    testResults: [
      {
        id: "residual-proof",
        passed: residualOk,
        detail: residualOk
          ? "SAFE; BOUND_TO_FLAT=NO; CORE_TASKS SAFE"
          : "FAIL",
      },
      {
        id: "c2b-harness",
        passed: smokeOk && gapsOk,
        detail: smokeOk && gapsOk ? "PASS MISSING=0 GAPS=0" : "FAIL",
      },
      { id: "c2b-audit", passed: auditOk, detail: auditOk ? "PASS" : "FAIL" },
      { id: "c2a-regression", passed: c2aOk, detail: c2aOk ? "PASS" : "FAIL" },
      { id: "scope", passed: scopeOk, detail: scopeOk ? "TI_C2B_ONLY" : "FAIL" },
      { id: "bog", passed: bog, detail: bog ? "CLOSED" : "OPEN" },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "Found factory events still writing flat .hermes/memory/software-factory/events.jsonl after #244",
      "Shared c2b-opts between store+events; emitFactoryEvent → appendC2bHermesLine",
    ],
    scopeVerification: {
      ok: scopeOk,
      detail:
        "Only software-factory C2B events/opts/persistence + C2B smoke + residual proof; no C3; no D6 replay",
    },
    securityImpact: [
      "BOG CLOSED",
      "Removes BOUND_HERMES_EVENT_TO_FLAT_SHARED_PATH risk for software_factory_events",
      "Historical D6C/D6D/D6E immutable",
    ],
    authorityImpact: [
      "TI-C2B residual repair only; original APPROVE_TI_C2B_IMPLEMENTATION still governs",
      "TI_C3_STATUS = NOT_AUTHORIZED",
      "TENANT_ISOLATION_VERIFIED=NO",
      "STAGE_605 remains PARKED_HUMAN",
      "No new completion fingerprint; keep fp-pr-244",
    ],
    receipts: [
      `diff ${diffHash}`,
      "proof:rick-ti-c2b-two-residual-path-proof",
      "smoke:rick-tenant-isolation-enforcement-c2b",
      "audit:rick-tenant-isolation-enforcement-c2b",
    ],
    knownLimitations: [
      "Does not implement C3",
      "Does not rebind historical legacy-unbound / UNKNOWN AGO",
      "core_tasks_json remains Phase-0 flat operator board (NOT_TENANT_SENSITIVE)",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      bog && smokeOk && gapsOk && auditOk && c2aOk && residualOk && scopeOk,
    scopeVerificationPass: scopeOk,
    requiredRegressionsPass: c2aOk && smokeOk,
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
      authorityClass: "SENSITIVE_HUMAN_REQUIRED",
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
    FINAL_DIFF_HASH: diffHash,
    CURRENT_PR_DIFF_HASH: diffHash,
    HASH_MATCH: review.reviewedDiffHash === diffHash ? "PASS" : "FAIL",
    EXTERNAL_PASS: external.ok,
    HEAD: head,
    BASE: base,
    BOG_CLOSED: bog,
    REPAIR_SCOPE: scopeOk ? "TI_C2B_ONLY" : "FAIL",
    C2B_SMOKE: smokeOk,
    C2B_AUDIT: auditOk,
    C2A_REGRESSION: c2aOk,
    RESIDUAL_PROOF: residualOk,
    HIGH_RISK_GAPS_REMAINING: gapsOk ? 0 : "UNKNOWN",
    MISSING_TESTS: smokeOk ? 0 : "UNKNOWN",
    CHANGED_FILES: changedFiles,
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
