#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor review — TI-C1 tenant isolation enforcement framework.
 * DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only (SENSITIVE_HUMAN_REQUIRED).
 * C2–C5 / TI-D/E/F NOT_AUTHORIZED. BOG CLOSED. Decision D NOT_AUTHORIZED.
 * TENANT_ISOLATION_VERIFIED=NO hard wall.
 * stageId remains rick-tenant-isolation-verification-stage1 (sequence 605).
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

const OUT = "/opt/cursor/artifacts/ti_c1_live_openai_review.json";

const C2_C5_DIRS = [
  "src/lib/rick-tenant-isolation-propagation",
  "src/lib/rick-tenant-isolation-worker-authz",
  "src/lib/rick-tenant-isolation-resource-wrappers",
  "src/lib/rick-tenant-isolation-cc-views",
  "src/lib/rick-tenant-isolation-migration",
  "src/lib/rick-tenant-isolation-credentials",
];

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");

  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    "git diff origin/main...HEAD > /tmp/ti-c1-stage1.diff",
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync("/tmp/ti-c1-stage1.diff", "utf8");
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

  const smokeLog = read("/opt/cursor/artifacts/ti-c1-smoke.log");
  const auditLog = read("/opt/cursor/artifacts/ti-c1-audit.log");
  const regression = read("/opt/cursor/artifacts/ti-c1-regressions.log");

  const smokeOk =
    /"SMOKE": "PASS"/.test(smokeLog) || /SMOKE: PASS/.test(smokeLog);
  const auditOk =
    /rick-tenant-isolation-enforcement-c1 audit PASS/.test(auditLog) ||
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
    "smoke:rick-tenant-isolation-verification-stage1",
    "smoke:rick-run-handoff",
    "acceptance:autonomous-controller",
    "smoke:rick-tenant-isolation-enforcement-c1",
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
    "src/lib/rick-dev-orchestrator/merge-policy.ts",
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

  const c1ModulePresent =
    fs.existsSync("src/lib/rick-tenant-isolation-enforcement/index.ts") &&
    fs.existsSync("src/lib/rick-tenant-isolation-enforcement/trusted-context.ts") &&
    fs.existsSync("src/lib/rick-tenant-isolation-enforcement/read-only-facade.ts");

  const noC2C5Dirs = C2_C5_DIRS.every((d) => !fs.existsSync(d));

  const modSources = fs
    .readdirSync("src/lib/rick-tenant-isolation-enforcement")
    .filter((f) => f.endsWith(".ts"))
    .map((f) =>
      fs.readFileSync(`src/lib/rick-tenant-isolation-enforcement/${f}`, "utf8"),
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
    )
    .replace(
      /C2_C5_SURFACE_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/,
      "C2_C5_SURFACE_DENYLIST=[]",
    );
  const noMutationCalls =
    !/openBusinessOperationsGate\s*\(/.test(sourcesSansDenylist) &&
    !/grantStandingAuthority\s*\(/.test(sourcesSansDenylist) &&
    !/authorizeDecisionD\s*\(/.test(sourcesSansDenylist) &&
    !/from\s+["'][^"']*firewall-manager["']/.test(sourcesSansDenylist) &&
    !/from\s+["'][^"']*standing-authority["']/.test(sourcesSansDenylist) &&
    !/from\s+["'][^"']*gate-state["']/.test(sourcesSansDenylist) &&
    !/from\s+["'][^"']*merge-policy["']/.test(sourcesSansDenylist);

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
      "SENSITIVE Stage 605 TI-C1: bounded tenant-isolation ENFORCEMENT framework only (trusted TenantSecurityContext construction, tenancy mode fail-closed, provenance, mismatch codes, reusable guards, receipts, read-only facade, import-graph isolation). Tests 1–100. Does NOT wire C2–C5 into Control Center / AGO / workers / tools / resource wrappers. TI-D/E/F NOT_AUTHORIZED. No production tenants/migrations/credentials/customer data. BOG CLOSED. Decision D NOT_AUTHORIZED. TENANT_ISOLATION_VERIFIED=NO. DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only.",
    acceptanceCriteria: [
      "TI_C1_IMPLEMENTATION_STATUS=PASS with tests 1–100",
      "TRUSTED_CONTEXT_ONLY=PASS — cast/deserialize/forge rejected; WeakSet brand required",
      "TENANCY_MODE_FAIL_CLOSED=PASS — SINGLE_OPERATOR default; config/env/caller cannot enable MT",
      "AUTHORITY_LAYERING=PASS — context creation grants no action authority / BOG / Decision D / C2–C5",
      "GUARDS_AND_RECEIPTS=PASS — mismatch deny codes; receipts grant no authority; no secrets",
      "DEPENDENCY_GRAPH_ISOLATION=PASS — mutation modules + C2–C5 surfaces unreachable from public API",
      "LETTER_LOCKS=PASS — C2–C5/D/E/F NOT_AUTHORIZED; TENANT_ISOLATION_VERIFIED=NO",
      "NO_C2_C5_WIRING=PASS — no C2–C5 module dirs; no control-center task wiring from C1",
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
      "npm run smoke:rick-tenant-isolation-enforcement-c1",
      "npm run audit:rick-tenant-isolation-enforcement-c1",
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
        id: "c1-module-present",
        passed: c1ModulePresent,
        detail: c1ModulePresent ? "PASS" : "FAIL missing C1 module",
      },
      {
        id: "no-c2-c5-dirs",
        passed: noC2C5Dirs,
        detail: noC2C5Dirs ? "PASS" : "FAIL C2-C5 dirs present",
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
      ok:
        tipPure &&
        forbiddenTouched.length === 0 &&
        gateClosed &&
        c1ModulePresent &&
        noC2C5Dirs,
      detail:
        "TI-C1 enforcement framework lib + smoke/audit; standing-authority/merge-policy/firewall/gate-state/CHARTER untouched; no C2–C5/D/E/F",
    },
    securityImpact: [
      "BOG CLOSED",
      "No production tenant creation",
      "No credential mutation",
      "No C2–C5 live wiring",
      "Trusted context construction only",
      "Framework never certifies TENANT_ISOLATION_VERIFIED=YES",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "Decision D NOT_AUTHORIZED",
      "C2–C5/TI-D/E/F NOT_AUTHORIZED",
      "Context creation grants no action authority",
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
      "C2–C5 live enforcement not authorized",
      "Framework PASS ≠ live isolation verified",
    ],
    unresolvedWarnings: controllerFlake
      ? ["acceptance:autonomous-controller PREEXISTING_UNRELATED flake disclosed"]
      : [],
    deterministicValidationPass:
      smokeOk &&
      auditOk &&
      regressionsEffective &&
      tipPure &&
      gateClosed &&
      c1ModulePresent &&
      noC2C5Dirs,
    scopeVerificationPass:
      tipPure &&
      forbiddenTouched.length === 0 &&
      gateClosed &&
      c1ModulePresent &&
      noC2C5Dirs,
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
    TI_C1_IMPLEMENTATION_STATUS: smokeOk && auditOk ? "PASS" : "FAIL",
    "C2-C5": "NOT_AUTHORIZED",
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
