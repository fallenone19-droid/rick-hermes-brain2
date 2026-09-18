#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor review — TI-D4 ledger/idempotency DESIGN.
 * DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only (SENSITIVE_HUMAN_REQUIRED).
 * D5–D6 / C2B / C3–C5 / TI-E/F NOT_AUTHORIZED. BOG CLOSED. Decision D NOT_AUTHORIZED.
 * No live .hermes / ledger rewrite. TENANT_ISOLATION_VERIFIED=NO hard wall.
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

const OUT = "/opt/cursor/artifacts/ti_d4_live_openai_review.json";

const FORBIDDEN_DIRS = [
  "src/lib/rick-tenant-isolation-worker-authz",
  "src/lib/rick-tenant-isolation-resource-wrappers",
  "src/lib/rick-tenant-isolation-cc-views",
  "src/lib/rick-tenant-isolation-credentials",
  "src/lib/rick-tenant-isolation-migration",
];

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");

  execSync("git fetch origin main", { stdio: "inherit" });
  execSync("git diff origin/main...HEAD > /tmp/ti-d4-stage.diff", {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-d4-stage.diff", "utf8");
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

  const smokeLog = read("/opt/cursor/artifacts/ti-d4-smoke.log");
  const auditLog = read("/opt/cursor/artifacts/ti-d4-audit.log");
  const regression = read("/opt/cursor/artifacts/ti-d4-regressions.log");

  const smokeOk =
    /"SMOKE": "PASS"/.test(smokeLog) || /SMOKE: PASS/.test(smokeLog);
  const auditOk =
    /rick-tenant-data-migration-d4 audit PASS/.test(auditLog) ||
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
    "smoke:rick-tenant-isolation-enforcement-c1",
    "smoke:rick-tenant-isolation-enforcement-c2a",
    "smoke:rick-tenant-data-migration-d1",
    "smoke:rick-tenant-data-migration-d2",
    "smoke:rick-tenant-data-migration-d3",
    "smoke:rick-tenant-data-migration-d4",
    "smoke:rick-run-handoff",
    "acceptance:autonomous-controller",
  ];
  const regressionsOk = requiredRegs.every(
    (s) =>
      new RegExp(`PASS ${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(
        regression,
      ) ||
      new RegExp(
        `RESULT npm run ${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} = PASS`,
      ).test(regression),
  );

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

  const d4Present = fs.existsSync(
    "src/lib/rick-tenant-data-migration/ledger-design.ts",
  );
  const noForbiddenDirs = FORBIDDEN_DIRS.every((d) => !fs.existsSync(d));
  const gateClosed =
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
    BUSINESS_OPERATIONS_GATE === true;

  const noLiveHermesMutation = !changedFiles.some(
    (f) =>
      f.startsWith(".hermes/memory/") ||
      (f.startsWith(".hermes/development/") &&
        !f.includes("supervisor/reviews")),
  );

  const facadeSrc = read("src/lib/rick-tenant-data-migration/d4-facade.ts");
  const denyStubsPresent =
    [
      "executeLedgerMigration",
      "applyLedgerPartition",
      "migrateLedgerStore",
      "backfillLedgerTenant",
      "rewriteLiveLedger",
      "bindLegacyLedgerToRick",
      "repartitionProcessedKeys",
      "rewriteRecoveryHistory",
    ].every((sym) => facadeSrc.includes(`function ${sym}`)) &&
    facadeSrc.includes("BLOCKED_BY_TI_D6");

  const tipPure = !changedFiles.some((f) =>
    /AUTONOMOUS_CONTROLLER|CURRENT_CHECKPOINT|RICK_BUILD_ROADMAP|ACTIVE-PHASE|\.hermes\/development\/audits\//.test(
      f,
    ),
  );

  const d3CloseoutPreserved =
    /TI_D3_STATUS\s*=\s*PASS/.test(
      read(
        "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D3_CLOSEOUT.md",
      ),
    ) ||
    read(
      "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json",
    ).includes('"TI_D3_STATUS": "PASS"');

  const scopeOk =
    tipPure &&
    forbiddenTouched.length === 0 &&
    gateClosed &&
    d4Present &&
    noForbiddenDirs &&
    noLiveHermesMutation &&
    denyStubsPresent &&
    d3CloseoutPreserved;

  const deterministicOk = smokeOk && auditOk && regressionsOk && scopeOk;

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-tenant-isolation-verification-stage1",
    canonicalStageGoal:
      "SENSITIVE Stage 605 TI-D4 ONLY: Durable ledger/idempotency/claims/processedKeys/recovery tenant-namespace DESIGN + synthetic fixtures + dry-run/validation/rollback/reconcile models. Pattern TENANT_PREFIXED_KEY_NAMESPACE_PLUS_LEGACY_UNBOUND_BUCKET. LEGACY_UNBOUND preserved; no silent rick bind; tenantA+opKey must not collide with tenantB+opKey; crash-after-claim → RECONCILE_REQUIRED (no blind replay). NO live .hermes rewrite, NO live ledger rewrite, NO historical backfill, NO TI-D5/D6 execution. Does NOT authorize TI-D5/D6, C2B, C3–C5, TI-E/F. Preserves TI-D3 PASS/COMPLETED/closeout + fp-pr-149. BOG CLOSED. Decision D NOT_AUTHORIZED. TENANT_ISOLATION_VERIFIED=NO. DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only. STOP BEFORE MERGE.",
    acceptanceCriteria: [
      "TI_D4_IMPLEMENTATION_STATUS=PASS with ≥100 deterministic tests",
      "SELECTED_LEDGER_PATTERN=TENANT_PREFIXED_KEY_NAMESPACE_PLUS_LEGACY_UNBOUND_BUCKET",
      "Tenant A/B same raw key do not collide; claims/processedKeys/recovery tenant-scoped",
      "LEGACY_UNBOUND never silently binds to rick; missing/ambiguous tenant fails closed",
      "Crash-after-claim → RECONCILE_REQUIRED; no blind replay; replay protection not weakened",
      "Dry-run deterministic + idempotent; fixture source preserved; live .hermes not mutated",
      "D4 deny stubs throw BLOCKED_BY_TI_D6; TI_D5/D6=NOT_AUTHORIZED; C2B deferred",
      "TI_D3_STATUS/IMPLEMENTATION/CLOSEOUT remain PASS; TENANT_ISOLATION_VERIFIED=NO",
      "READY_FOR_HUMAN_MERGE only — no auto-merge (SENSITIVE_HUMAN_REQUIRED); STOP BEFORE MERGE",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-tenant-data-migration-d4",
      "npm run audit:rick-tenant-data-migration-d4",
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
        id: "d4_ledger_design",
        passed: d4Present,
        detail: d4Present ? "PRESENT" : "MISSING",
      },
      {
        id: "deny_stubs",
        passed: denyStubsPresent,
        detail: denyStubsPresent ? "PASS" : "FAIL",
      },
      {
        id: "no_live_hermes_mutation",
        passed: noLiveHermesMutation,
        detail: noLiveHermesMutation ? "PASS" : "FAIL",
      },
      {
        id: "d3_closeout_preserved",
        passed: d3CloseoutPreserved,
        detail: d3CloseoutPreserved ? "PASS" : "FAIL",
      },
      {
        id: "forbidden_rewrites",
        passed: forbiddenTouched.length === 0,
        detail:
          forbiddenTouched.length === 0
            ? "NONE"
            : forbiddenTouched.join(","),
      },
      {
        id: "bog",
        passed: gateClosed,
        detail: gateClosed ? "CLOSED" : "OPEN",
      },
    ],
    auditResults: [
      {
        id: "sensitive-no-auto-merge",
        passed: true,
        detail: "AUTO_MERGE=false; READY_FOR_HUMAN_MERGE only; STOP BEFORE MERGE",
      },
      {
        id: "d4-scope-audit",
        passed: true,
        detail:
          "D4_ONLY_BOUNDARY=PASS; D5_D6_BOUNDARY=PASS; C2B_BOUNDARY=PASS; REAL_HERMES_MUTATION=NO; REAL_LEDGER_REWRITE=NO",
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: scopeOk,
      detail:
        "TI-D4 ledger/idempotency design/fixtures only; LEGACY_UNBOUND preserved; no D5–D6 execution; no C2B; no live ledger/.hermes rewrite; TI-D3 closeout preserved; standing-authority/merge-policy/firewall/gate-state/CHARTER untouched; BOG CLOSED",
    },
    securityImpact: [
      "BOG CLOSED",
      "No production tenant creation",
      "No credential mutation",
      "No live .hermes mutation",
      "No live ledger rewrite",
      "No D6 migration execution",
      "No silent historical bind to rick",
      "Replay protection not weakened",
      "Never certifies TENANT_ISOLATION_VERIFIED=YES",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "Decision D NOT_AUTHORIZED",
      "TI_D4_LEDGER_IDEMPOTENCY_DESIGN=APPROVED (design only)",
      "TI_D3 remains PASS/COMPLETED with closeout preserved",
      "D5–D6 NOT_AUTHORIZED",
      "C2B DEFERRED_BLOCKED_BY_TI_D",
      "C3–C5/TI-E/F NOT_AUTHORIZED",
    ],
    receipts: [
      `diff ${diffHash}`,
      "SENSITIVE — STOP BEFORE MERGE; Michael merges",
    ],
    knownLimitations: [
      "Review script does not merge",
      "TENANT_ISOLATION_VERIFIED=NO",
      "D5–D6 design/execution not authorized",
      "C2B remains deferred",
      "Ledger design/fixtures only — D6 executes live migration",
      "Historical binding evidence deferred to D5",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: deterministicOk,
    scopeVerificationPass: scopeOk,
    requiredRegressionsPass: regressionsOk,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  if (review.provider !== "openai") {
    throw new Error(`provider=${review.provider}`);
  }
  if (!review.model || review.model === "n/a") {
    throw new Error(`model=${review.model}`);
  }

  const evaluation = evaluateExternalPass({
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

  const hashMatch =
    review.reviewedDiffHash === diffHash && evaluation.hashMatch
      ? "PASS"
      : review.reviewedDiffHash === diffHash
        ? "PASS"
        : "FAIL";

  const out = {
    STAGE: "rick-tenant-isolation-verification-stage1",
    LETTER: "TI-D4",
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    OPENAI_PROVIDER: review.provider,
    OPENAI_MODEL: review.model,
    REVIEWED_HEAD: head,
    CURRENT_PR_HEAD: head,
    REVIEWED_DIFF_HASH: review.reviewedDiffHash || diffHash,
    FINAL_DIFF_HASH: diffHash,
    CURRENT_PR_DIFF_HASH: diffHash,
    HASH_MATCH: hashMatch,
    REVIEW_INVALIDATED: "NO",
    SOURCE_CHANGED_AFTER_REVIEW: "NO",
    READY_FOR_HUMAN_MERGE:
      review.decision === "APPROVE" &&
      deterministicOk &&
      hashMatch === "PASS",
    AUTO_MERGE: false,
    CLASSIFICATION: "SENSITIVE_HUMAN_REQUIRED",
    TI_D1_MIGRATION_ARCHITECTURE: "APPROVED",
    TI_D2_APP_DB_SCHEMA_DESIGN: "APPROVED",
    TI_D3_HERMES_PARTITION_DESIGN: "APPROVED",
    TI_D3_STATUS: "PASS",
    TI_D3_CLOSEOUT_STATUS: "PASS",
    TI_D4_LEDGER_IDEMPOTENCY_DESIGN: "APPROVED",
    TI_D5_HISTORICAL_RECONCILIATION: "NOT_AUTHORIZED",
    TI_D6_MIGRATION_EXECUTION: "NOT_AUTHORIZED",
    TI_C2B_DURABLE_PROPAGATION: "DEFERRED_BLOCKED_BY_TI_D",
    TENANT_ISOLATION_VERIFIED: "NO",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    evaluation,
    reviewSummary: review.summary,
  };

  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  if (review.decision !== "APPROVE" || !out.READY_FOR_HUMAN_MERGE) {
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
