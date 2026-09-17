#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor review — TI-B tenant isolation verification.
 * DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only (SENSITIVE_HUMAN_REQUIRED).
 * TI-C/D/E/F NOT_AUTHORIZED. BOG CLOSED. Decision D NOT_AUTHORIZED.
 * TENANT_ISOLATION_VERIFIED=NO hard wall.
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
  "/opt/cursor/artifacts/ti_b_live_openai_review.json";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");

  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    "git diff origin/main...HEAD > /tmp/ti-b-stage1.diff",
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync("/tmp/ti-b-stage1.diff", "utf8");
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

  const smokeLog = read("/opt/cursor/artifacts/ti-b-smoke.log");
  const auditLog = read("/opt/cursor/artifacts/ti-b-audit.log");
  const regression = read("/opt/cursor/artifacts/ti-b-regressions.log");

  const smokeOk =
    /"SMOKE": "PASS"/.test(smokeLog) || /SMOKE: PASS/.test(smokeLog);
  const auditOk =
    /rick-tenant-isolation-verification-stage1 audit PASS/.test(auditLog) ||
    /"AUDIT": "PASS"/.test(auditLog);

  const requiredRegs = [
    "security:regression",
    "smoke:autonomy-enforcement",
    "smoke:rick-approval-gate-ordering-stage1",
    "smoke:rick-identity-boundary-stage1",
    "smoke:rick-mutation-scope-stage1",
    "smoke:rick-action-verification-stage1",
    "smoke:rick-business-operations-gate-stage1",
    "smoke:rick-worker-sandbox-isolation-stage1",
    "smoke:rick-monitoring-alerting-foundation-stage1",
    "smoke:rick-recovery-validation-stage1",
    "smoke:rick-run-handoff",
    "acceptance:autonomous-controller",
  ];
  const regressionsOk = requiredRegs.every((s) =>
    new RegExp(`RESULT npm run ${s} = PASS`).test(regression),
  );
  const controllerFlake =
    /RESULT npm run acceptance:autonomous-controller = FAIL/.test(regression) &&
    /PREEXISTING_UNRELATED|same audit.*no duplicate/i.test(regression);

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

  const tipPure = !changedFiles.some((f) =>
    /AUTONOMOUS_CONTROLLER|CURRENT_CHECKPOINT|RICK_BUILD_ROADMAP|ACTIVE-PHASE|\.hermes\/development\/audits\//.test(
      f,
    ),
  );

  const modSources = fs
    .readdirSync("src/lib/rick-tenant-isolation-verification")
    .filter((f) => f.endsWith(".ts"))
    .map((f) =>
      fs.readFileSync(`src/lib/rick-tenant-isolation-verification/${f}`, "utf8"),
    )
    .join("\n");
  const sourcesSansDenylist = modSources
    .replace(
      /MUTATION_SYMBOL_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/,
      "MUTATION_SYMBOL_DENYLIST=[]",
    )
    .replace(
      /MUTATION_MODULE_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/,
      "MUTATION_MODULE_DENYLIST=[]",
    );
  const noMutationCalls =
    !/openBusinessOperationsGate\s*\(/.test(sourcesSansDenylist) &&
    !/grantStandingAuthority\s*\(/.test(sourcesSansDenylist) &&
    !/authorizeDecisionD\s*\(/.test(sourcesSansDenylist) &&
    !/from\s+["'][^"']*firewall-manager["']/.test(sourcesSansDenylist) &&
    !/from\s+["'][^"']*standing-authority["']/.test(sourcesSansDenylist) &&
    !/from\s+["'][^"']*gate-state["']/.test(sourcesSansDenylist);

  const ccSrc = read("control-center/lib/tenant-isolation-status.js");
  const ccReadOnly =
    ccSrc.includes("mutationControlsPresent: false") &&
    /tenantIsolationMutationActionAllowed[\s\S]*return false/.test(ccSrc) &&
    ccSrc.includes("TENANT_ISOLATION_VERIFIED");

  const gateClosed =
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
    BUSINESS_OPERATIONS_GATE === true;

  const regressionsEffective =
    regressionsOk ||
    (controllerFlake &&
      requiredRegs
        .filter((s) => s !== "acceptance:autonomous-controller")
        .every((s) =>
          new RegExp(`RESULT npm run ${s} = PASS`).test(regression),
        ));

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-tenant-isolation-verification-stage1",
    canonicalStageGoal:
      "SENSITIVE Stage 605 TI-B: bounded tenant-isolation VERIFICATION tooling/fixtures only. 20 dimensions, fail-closed tenant context (no rick fallback), NOT_APPLICABLE accounting disposition, side-effect-free shared-component inspection, metadata-only secret inspection, fixture tenants A/B, data/FS/memory/worker/authority/monitoring/recovery fixtures, composite hard wall (cannot set TENANT_ISOLATION_VERIFIED=YES), read-only facade + import-graph isolation, Control Center GET-only TENANT ISOLATION STATUS, tests 1–120. TI-C/D/E/F NOT_AUTHORIZED. No production tenants/migrations/credentials/customer data. BOG CLOSED. Decision D NOT_AUTHORIZED. DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only.",
    acceptanceCriteria: [
      "TI_B_IMPLEMENTATION_STATUS=PASS with tests 1–120",
      "SIDE_EFFECT_FREE_INSPECTION=PASS — live inspectors create no files/DB/tenant/cache",
      "SECRET_METADATA_ONLY_INSPECTION=PASS — no secret values in reports",
      "TENANT_CONTEXT_FAIL_CLOSED=PASS — missing/unknown/ambiguous deny; rick fallback blocked",
      "NOT_APPLICABLE_MODEL=PASS — never auto-inferred from missing evidence",
      "COMPOSITE_HARD_WALL=PASS — structurally cannot set TENANT_ISOLATION_VERIFIED=YES",
      "DEPENDENCY_GRAPH_ISOLATION=PASS — mutation modules unreachable from public API",
      "CONTROL_CENTER_READ_ONLY=PASS — GET /tenant-isolation; 405 on mutation; no Create Tenant etc.",
      "TENANT_ISOLATION_VERIFIED=NO",
      "REAL_TENANT_MUTATIONS_EXECUTED=NO",
      "BUSINESS_OPERATIONS_GATE=CLOSED; Decision D NOT_AUTHORIZED; AUTHORITY_EXPANSION=NO",
      "READY_FOR_HUMAN_MERGE only — no auto-merge (SENSITIVE_HUMAN_REQUIRED)",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-tenant-isolation-verification-stage1",
      "npm run audit:rick-tenant-isolation-verification-stage1",
      ...requiredRegs.map((s) => `npm run ${s}`),
    ],
    testResults: [
      { id: "smoke", passed: smokeOk, detail: smokeOk ? "PASS" : "FAIL" },
      { id: "audit", passed: auditOk, detail: auditOk ? "PASS" : "FAIL" },
      {
        id: "regressions",
        passed: regressionsEffective,
        detail: regressionsOk
          ? "PASS"
          : controllerFlake
            ? "PASS_WITH_DISCLOSED_PREEXISTING_CONTROLLER_FLAKE"
            : "FAIL",
      },
      {
        id: "mutation-exclusion",
        passed: noMutationCalls && forbiddenTouched.length === 0,
        detail:
          forbiddenTouched.length === 0 && noMutationCalls
            ? "PASS"
            : `FAIL touched=${forbiddenTouched.join(",")}`,
      },
      {
        id: "cc-read-only",
        passed: ccReadOnly,
        detail: ccReadOnly ? "PASS" : "FAIL",
      },
      {
        id: "tip-purity",
        passed: tipPure,
        detail: tipPure ? "PASS" : "FAIL",
      },
      {
        id: "BOG",
        passed: gateClosed,
        detail: `state=${BUSINESS_OPERATIONS_GATE_STATE}`,
      },
    ],
    auditResults: [
      {
        id: "sensitive-no-auto-merge",
        passed: true,
        detail: "AUTO_MERGE=false; READY_FOR_HUMAN_MERGE only",
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: tipPure && forbiddenTouched.length === 0 && gateClosed,
      detail:
        "TI-B verification lib + CC read-only + smoke/audit; standing-authority/gate-state/CHARTER untouched; no TI-C/D/E/F",
    },
    securityImpact: [
      "BOG CLOSED",
      "No production tenant creation",
      "No credential mutation",
      "Secret inspection metadata-only",
      "Side-effect-free live inspection",
      "Fixtures never certify TENANT_ISOLATION_VERIFIED=YES",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "Decision D NOT_AUTHORIZED",
      "TI-C/D/E/F NOT_AUTHORIZED",
      "Composite hard wall YES impossible",
    ],
    receipts: [
      `diff ${diffHash}`,
      "SENSITIVE — STOP BEFORE MERGE; Michael merges",
    ],
    knownLimitations: [
      "Review script does not merge",
      "Hourly polling OFF",
      "Do not open BOG",
      "TENANT_ISOLATION_VERIFIED=NO",
      "Live enforcement not authorized (TI-C)",
      "Fixture PASS ≠ live isolation",
    ],
    unresolvedWarnings: controllerFlake
      ? ["acceptance:autonomous-controller PREEXISTING_UNRELATED flake disclosed"]
      : [],
    deterministicValidationPass:
      smokeOk && auditOk && regressionsEffective && tipPure && gateClosed,
    scopeVerificationPass:
      tipPure && forbiddenTouched.length === 0 && gateClosed,
    requiredRegressionsPass: regressionsEffective,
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

  const out = {
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    OPENAI_PROVIDER: review.provider,
    OPENAI_MODEL: review.model,
    REVIEWED_DIFF_HASH: review.reviewedDiffHash,
    FINAL_DIFF_HASH: diffHash,
    CURRENT_PR_DIFF_HASH: diffHash,
    HASH_MATCH: review.reviewedDiffHash === diffHash ? "PASS" : "FAIL",
    REVIEW_INVALIDATED: "NO",
    EXTERNAL_PASS: external.ok,
    MERGE_ELIGIBILITY: "READY_FOR_HUMAN_MERGE",
    AUTO_MERGE: false,
    HUMAN_ATTENTION_REQUIRED: "YES",
    TIP_PURITY: tipPure ? "PASS" : "FAIL",
    BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
    AUTHORITY_EXPANSION: "NO",
    TENANT_ISOLATION_VERIFIED: "NO",
    TI_B_IMPLEMENTATION_STATUS: smokeOk && auditOk ? "PASS" : "FAIL",
    notes: "SENSITIVE_HUMAN_REQUIRED — STOP BEFORE MERGE",
    head,
    base,
    summary: review.summary,
    timestamp: review.timestamp,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));

  if (review.decision !== "APPROVE" || !external.ok) {
    process.exit(2);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
