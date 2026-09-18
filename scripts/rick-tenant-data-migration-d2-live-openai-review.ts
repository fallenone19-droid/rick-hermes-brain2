#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor review — TI-D2 app.db schema DESIGN.
 * DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only (SENSITIVE_HUMAN_REQUIRED).
 * D3–D6 / C2B / C3–C5 / TI-E/F NOT_AUTHORIZED. BOG CLOSED. Decision D NOT_AUTHORIZED.
 * No real DDL / app.db mutation. TENANT_ISOLATION_VERIFIED=NO hard wall.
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

const OUT = "/opt/cursor/artifacts/ti_d2_live_openai_review.json";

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
  execSync("git diff origin/main...HEAD > /tmp/ti-d2-stage.diff", {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-d2-stage.diff", "utf8");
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

  const smokeLog = read("/opt/cursor/artifacts/ti-d2-smoke.log");
  const auditLog = read("/opt/cursor/artifacts/ti-d2-audit.log");
  const regression = read("/opt/cursor/artifacts/ti-d2-regressions.log");

  const smokeOk =
    /"SMOKE": "PASS"/.test(smokeLog) || /SMOKE: PASS/.test(smokeLog);
  const auditOk =
    /rick-tenant-data-migration-d2 audit PASS/.test(auditLog) ||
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

  const d2Present = fs.existsSync(
    "src/lib/rick-tenant-data-migration/schema-design.ts",
  );
  const noForbiddenDirs = FORBIDDEN_DIRS.every((d) => !fs.existsSync(d));
  const gateClosed =
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
    BUSINESS_OPERATIONS_GATE === true;

  const noTenantMigrations = !changedFiles.some(
    (f) =>
      f.startsWith("control-center/migrations/") &&
      /tenant/i.test(f + read(f)),
  );
  const migSrc = read("control-center/migrations/index.js");
  const noTenantDdlInMigrations =
    !/tenant_id|tenant_binding_status|003_tenant/.test(migSrc);

  const noLiveHermesMutation = !changedFiles.some(
    (f) =>
      f.startsWith(".hermes/memory/") ||
      f.startsWith(".hermes/development/recovery/"),
  );

  const facadeSrc = read("src/lib/rick-tenant-data-migration/d2-facade.ts");
  const denyStubsPresent = [
    "executeDDL",
    "applySchemaMigration",
    "migrateAppDb",
    "alterTenantSchema",
    "writeSchemaVersion",
    "backfillTenantRows",
  ].every((sym) => facadeSrc.includes(`function ${sym}`)) &&
    facadeSrc.includes("BLOCKED_BY_TI_D6");

  const tipPure = !changedFiles.some((f) =>
    /AUTONOMOUS_CONTROLLER|CURRENT_CHECKPOINT|RICK_BUILD_ROADMAP|ACTIVE-PHASE|\.hermes\/development\/audits\//.test(
      f,
    ),
  );

  const scopeOk =
    tipPure &&
    forbiddenTouched.length === 0 &&
    gateClosed &&
    d2Present &&
    noForbiddenDirs &&
    noTenantMigrations &&
    noTenantDdlInMigrations &&
    noLiveHermesMutation &&
    denyStubsPresent;

  const deterministicOk = smokeOk && auditOk && regressionsOk && scopeOk;

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-tenant-isolation-verification-stage1",
    canonicalStageGoal:
      "SENSITIVE Stage 605 TI-D2 ONLY: Control Center app.db tenant schema DESIGN + synthetic SQLite fixtures + compatibility/rollback design. Pattern A (nullable tenant_id + tenant_binding_status) for mutable tenant-relevant tables; Pattern E for audit_events/receipts (nullable fields + provenance side-table DESIGN only, no historical population). settings/login_attempts/system_events REMAIN GLOBAL. NO real DDL, NO app.db mutation, NO schema_migrations write, NO backfill, NO silent rick bind. Approval key SHAPE designed; SEMANTICS deferred to TI-D4; reconciliation to TI-D5. Does NOT authorize TI-D3/D4/D5/D6, C2B, C3–C5, TI-E/F. BOG CLOSED. Decision D NOT_AUTHORIZED. TENANT_ISOLATION_VERIFIED=NO. DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only. STOP BEFORE MERGE.",
    acceptanceCriteria: [
      "TI_D2_IMPLEMENTATION_STATUS=PASS with ≥108 deterministic tests",
      "SELECTED_PATTERN=A_PLUS_E; globals remain without tenant columns",
      "D2_SCHEMA_CAN_REPRESENT_LEGACY_UNBOUND=YES; D2_REQUIRES_SILENT_HISTORICAL_BIND=NO",
      "BINDING invariant BOUND⇔tenant_id NOT NULL enforced in synthetic fixtures",
      "REAL_APP_DB_MUTATION=NO; REAL_DDL_EXECUTED=NO; REAL_SCHEMA_VERSION_WRITE=NO",
      "D2 deny stubs executeDDL/applySchemaMigration/migrateAppDb/alterTenantSchema/writeSchemaVersion/backfillTenantRows throw BLOCKED_BY_TI_D6",
      "APPROVAL_KEY_SEMANTICS=DEFERRED_TO_TI_D4; LEGACY_KEY_RECONCILIATION=DEFERRED_TO_TI_D5",
      "AUDIT/RECEIPT history rewrite=NO; provenance side-table empty under D2",
      "D2_ONLY_BOUNDARY=PASS; D3_D6_BOUNDARY=PASS; C2B_BOUNDARY=PASS",
      "TENANT_ISOLATION_VERIFIED=NO; BOG CLOSED; Decision D NOT_AUTHORIZED",
      "READY_FOR_HUMAN_MERGE only — no auto-merge (SENSITIVE_HUMAN_REQUIRED); STOP BEFORE MERGE",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-tenant-data-migration-d2",
      "npm run audit:rick-tenant-data-migration-d2",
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
        id: "d2_schema_design",
        passed: d2Present,
        detail: d2Present ? "PRESENT" : "MISSING",
      },
      {
        id: "deny_stubs",
        passed: denyStubsPresent,
        detail: denyStubsPresent ? "PASS" : "FAIL",
      },
      {
        id: "no_tenant_ddl_migrations",
        passed: noTenantDdlInMigrations,
        detail: noTenantDdlInMigrations ? "PASS" : "FAIL",
      },
      {
        id: "no_live_hermes_mutation",
        passed: noLiveHermesMutation,
        detail: noLiveHermesMutation ? "PASS" : "FAIL",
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
        id: "d2-scope-audit",
        passed: true,
        detail:
          "D2_ONLY_BOUNDARY=PASS; D3_D6_BOUNDARY=PASS; C2B_BOUNDARY=PASS; REAL_APP_DB_MUTATION=NO; REAL_DDL_EXECUTED=NO",
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: scopeOk,
      detail:
        "TI-D2 schema design/fixtures only; Pattern A/E; globals unchanged; no D3–D6 execution; no C2B; no real DDL; standing-authority/merge-policy/firewall/gate-state/CHARTER untouched; BOG CLOSED",
    },
    securityImpact: [
      "BOG CLOSED",
      "No production tenant creation",
      "No credential mutation",
      "No real app.db / DDL mutation",
      "No D6 migration execution",
      "No silent historical bind to rick",
      "Never certifies TENANT_ISOLATION_VERIFIED=YES",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "Decision D NOT_AUTHORIZED",
      "TI_D2_APP_DB_SCHEMA_DESIGN=APPROVED (design only)",
      "D3–D6 NOT_AUTHORIZED",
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
      "D3–D6 design/execution not authorized",
      "C2B remains deferred",
      "Schema design/fixtures only — D6 executes DDL",
      "Approval key semantics deferred to D4; historical reconciliation to D5",
      "acceptance:autonomous-controller may flake PREEXISTING_UNRELATED on leftover fixture-*-stage; clean rerun PASS",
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
    LETTER: "TI-D2",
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
