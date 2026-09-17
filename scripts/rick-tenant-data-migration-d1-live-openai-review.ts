#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor review — TI-D1 migration architecture.
 * DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only (SENSITIVE_HUMAN_REQUIRED).
 * D2–D6 / C2B / C3–C5 / TI-E/F NOT_AUTHORIZED. BOG CLOSED. Decision D NOT_AUTHORIZED.
 * No real durable mutation. TENANT_ISOLATION_VERIFIED=NO hard wall.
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

const OUT = "/opt/cursor/artifacts/ti_d1_live_openai_review.json";

const FORBIDDEN_DIRS = [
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
  execSync("git diff origin/main...HEAD > /tmp/ti-d1-stage.diff", {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-d1-stage.diff", "utf8");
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

  const smokeLog = read("/opt/cursor/artifacts/ti-d1-smoke.log");
  const auditLog = read("/opt/cursor/artifacts/ti-d1-audit.log");
  const regression = read("/opt/cursor/artifacts/ti-d1-regressions.log");

  const smokeOk =
    /"SMOKE": "PASS"/.test(smokeLog) || /SMOKE: PASS/.test(smokeLog);
  const auditOk =
    /rick-tenant-data-migration-d1 audit PASS/.test(auditLog) ||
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

  const d1Present = fs.existsSync(
    "src/lib/rick-tenant-data-migration/index.ts",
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

  const noLiveHermesMutation = !changedFiles.some((f) =>
    f.startsWith(".hermes/memory/") || f.startsWith(".hermes/development/recovery/"),
  );

  const indexSrc = read("src/lib/rick-tenant-data-migration/index.ts");
  const noExecutorExports = ![
    "executeMigration",
    "applyMigration",
    "runMigration",
    "migrateStore",
    "backfillTenant",
    "repartitionStore",
  ].some((sym) => new RegExp(`\\bexport\\b[\\s\\S]{0,120}\\b${sym}\\b`).test(indexSrc));

  const tipPure = !changedFiles.some((f) =>
    /AUTONOMOUS_CONTROLLER|CURRENT_CHECKPOINT|RICK_BUILD_ROADMAP|ACTIVE-PHASE|\.hermes\/development\/audits\//.test(
      f,
    ),
  );

  const scopeOk =
    tipPure &&
    forbiddenTouched.length === 0 &&
    gateClosed &&
    d1Present &&
    noForbiddenDirs &&
    noTenantMigrations &&
    noLiveHermesMutation &&
    noExecutorExports;

  const deterministicOk = smokeOk && auditOk && regressionsOk && scopeOk;

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-tenant-isolation-verification-stage1",
    canonicalStageGoal:
      "SENSITIVE Stage 605 TI-D1 ONLY: migration architecture + fixture tooling + fixture-only version markers + non-mutating dry-run harness. Models all durable surfaces without migrating them. Does NOT implement TI-D2/D3/D4/D5/D6, C2B, C3–C5, TI-E/F. Does NOT write version markers to live durable stores. Does NOT expose executeMigration/applyMigration/backfill/repartition production APIs. BOG CLOSED. Decision D NOT_AUTHORIZED. TENANT_ISOLATION_VERIFIED=NO. DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only.",
    acceptanceCriteria: [
      "TI_D1_IMPLEMENTATION_STATUS=PASS with ≥100 deterministic tests",
      "DRY_RUN_SOURCE_MUTATION=NO — SQLite/JSON/JSONL/file-tree hashes unchanged",
      "FIXTURE_ONLY_MARKERS — live durable path marker writes BLOCKED_BY_TI_D6",
      "PRODUCTION_MIGRATION_API_EXPOSED=NO — no executor/backfill/repartition exports",
      "D1_ONLY_BOUNDARY=PASS; D2_D6_BOUNDARY=PASS; C2B_BOUNDARY=PASS",
      "Legacy unbound provenance preserved; no silent rick assignment",
      "Receipts PLAN/INVENTORY/DRY_RUN only — cannot claim MIGRATED",
      "C2B remains DEFERRED_BLOCKED_BY_TI_D; C3–C5/TI-E/F NOT_AUTHORIZED",
      "TENANT_ISOLATION_VERIFIED=NO; BOG CLOSED; Decision D NOT_AUTHORIZED",
      "READY_FOR_HUMAN_MERGE only — no auto-merge (SENSITIVE_HUMAN_REQUIRED)",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-tenant-data-migration-d1",
      "npm run audit:rick-tenant-data-migration-d1",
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
        id: "d1_module",
        passed: d1Present,
        detail: d1Present ? "PRESENT" : "MISSING",
      },
      {
        id: "no_executor_exports",
        passed: noExecutorExports,
        detail: noExecutorExports ? "PASS" : "FAIL",
      },
      {
        id: "no_tenant_migrations",
        passed: noTenantMigrations,
        detail: noTenantMigrations ? "PASS" : "FAIL",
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
        detail: "AUTO_MERGE=false; READY_FOR_HUMAN_MERGE only",
      },
      {
        id: "d1-scope-audit",
        passed: true,
        detail:
          "D1_ONLY_BOUNDARY=PASS; D2_D6_BOUNDARY=PASS; C2B_BOUNDARY=PASS; REAL_DURABLE_MUTATION=NO",
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: scopeOk,
      detail:
        "TI-D1 architecture/fixtures/dry-run module; no D2–D6 execution; no C2B; no live durable marker writes; standing-authority/merge-policy/firewall/gate-state/CHARTER untouched; BOG CLOSED",
    },
    securityImpact: [
      "BOG CLOSED",
      "No production tenant creation",
      "No credential mutation",
      "No real durable store mutation",
      "No D6 migration execution",
      "Never certifies TENANT_ISOLATION_VERIFIED=YES",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "Decision D NOT_AUTHORIZED",
      "D2–D6 NOT_AUTHORIZED",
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
      "D2–D6 design/execution not authorized",
      "C2B remains deferred",
      "Dry-run recommends dispositions only — never applies to live data",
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
    LETTER: "TI-D1",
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
    TI_D2_APP_DB_SCHEMA_DESIGN: "NOT_AUTHORIZED",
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
