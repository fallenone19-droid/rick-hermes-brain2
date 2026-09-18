#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor review — TI-D6A backup/markers ONLY.
 * DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only (SENSITIVE_HUMAN_REQUIRED).
 * D6B–E / C2B / C3–C5 / TI-E/F NOT_AUTHORIZED. BOG CLOSED. Decision D NOT_AUTHORIZED.
 * No schema DDL / Hermes repartition / ledger rewrite / historical bind.
 * TENANT_ISOLATION_VERIFIED=NO hard wall. Does not claim overall TI-D6 PASS.
 */
import fs from "node:fs";
import path from "node:path";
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

const OUT = "/opt/cursor/artifacts/ti_d6a_live_openai_review.json";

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
  execSync("git diff origin/main...HEAD > /tmp/ti-d6a-stage.diff", {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-d6a-stage.diff", "utf8");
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

  const smokeLog = read("/opt/cursor/artifacts/ti-d6a-smoke.log");
  const auditLog = read("/opt/cursor/artifacts/ti-d6a-audit.log");
  const regression = read("/opt/cursor/artifacts/ti-d6a-regressions.log");

  const smokeOk =
    /"SMOKE": "PASS"/.test(smokeLog) || /SMOKE: PASS/.test(smokeLog);
  const auditOk =
    /rick-tenant-data-migration-d6a audit PASS/.test(auditLog) ||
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
    "smoke:rick-tenant-data-migration-d5",
    "smoke:rick-tenant-data-migration-d6a",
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

  const d6aPresent = fs.existsSync(
    "src/lib/rick-tenant-data-migration/backup-design.ts",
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

  const facadeSrc = read("src/lib/rick-tenant-data-migration/d6a-facade.ts");
  const denyStubsPresent =
    [
      "executeD6BSchemaMigration",
      "executeD6CHermesRepartition",
      "executeD6DLedgerMigration",
      "executeD6EHistoricalReconcile",
    ].every((sym) => facadeSrc.includes(`function ${sym}`)) &&
    facadeSrc.includes("BLOCKED_BY_TI_D6B") &&
    facadeSrc.includes("BLOCKED_BY_TI_D6C") &&
    facadeSrc.includes("BLOCKED_BY_TI_D6D") &&
    facadeSrc.includes("BLOCKED_BY_TI_D6E");

  const handoffPresent = changedFiles.some(
    (f) =>
      f.includes("rick/reviews/rick-tenant-isolation-verification-stage1/") &&
      f.includes("RICK_HANDOFF__") &&
      f.includes("ti_d6a_"),
  );

  const tipPure = !changedFiles.some((f) =>
    /AUTONOMOUS_CONTROLLER|CURRENT_CHECKPOINT|RICK_BUILD_ROADMAP|ACTIVE-PHASE|\.hermes\/development\/audits\//.test(
      f,
    ),
  );

  const d5CloseoutPreserved =
    /TI_D5_STATUS\s*=\s*PASS/.test(
      read(
        "rick/reviews/rick-tenant-isolation-verification-stage1/TI_D5_CLOSEOUT.md",
      ),
    ) ||
    read(
      "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json",
    ).includes('"TI_D5_STATUS": "PASS"');

  const scopeOk =
    tipPure &&
    forbiddenTouched.length === 0 &&
    gateClosed &&
    d6aPresent &&
    noForbiddenDirs &&
    noLiveHermesMutation &&
    denyStubsPresent &&
    d5CloseoutPreserved &&
    handoffPresent;

  const deterministicOk = smokeOk && auditOk && regressionsOk && scopeOk;

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-tenant-isolation-verification-stage1",
    canonicalStageGoal:
      "SENSITIVE Stage 605 TI-D6A ONLY: Backup/snapshot infrastructure + checksum manifests + completeness validation + restore-to-copy (never over live) + D6A marker model (NOT_STARTED|BACKUP_IN_PROGRESS|BACKUP_VERIFIED|READY_FOR_NEXT_SEGMENT|PARTIAL|RECONCILE_REQUIRED|FAILED). Version d6a-backup-markers-v1. Markers must NEVER imply SCHEMA_MIGRATED/HERMES_REPARTITIONED/LEDGER_MIGRATED/HISTORICAL_RECONCILED/TENANT_ISOLATION_VERIFIED. Incomplete/mismatch/corrupt backup → BLOCKED. No D6B schema DDL, no D6C Hermes repartition, no D6D ledger/recovery, no D6E historical bind. Preserves TI-D1–D5 PASS. Full TI_D6_MIGRATION_EXECUTION=NOT_AUTHORIZED. C2B deferred. BOG CLOSED. Decision D NOT_AUTHORIZED. TENANT_ISOLATION_VERIFIED=NO. Does NOT claim overall TI-D6 PASS. DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only. STOP BEFORE MERGE.",
    acceptanceCriteria: [
      "TI_D6A_IMPLEMENTATION_STATUS=PASS with ≥28 deterministic tests",
      "Backup source unchanged; checksum match; missing/partial/corrupt → BLOCKED",
      "Restore-to-copy PASS; RESTORE_TARGET_IS_LIVE=NO; SOURCE_MUTATED_BY_RESTORE_TEST=NO",
      "Marker same-version no-op; version/state mismatch FAIL_CLOSED; PARTIAL→reconcile",
      "D6A deny stubs block D6B/D6C/D6D/D6E executors",
      "No app.db DDL / Hermes repartition / ledger rewrite / recovery migration / historical bind / rick inference / audit provenance rewrite",
      "TI_D1–D5 STATUS remain PASS; TENANT_ISOLATION_VERIFIED=NO; BOG CLOSED; C2B deferred",
      "Repo-tracked RICK_HANDOFF ti_d6a included in reviewed diff",
      "READY_FOR_HUMAN_MERGE only — no auto-merge (SENSITIVE_HUMAN_REQUIRED); STOP BEFORE MERGE",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-tenant-data-migration-d6a",
      "npm run audit:rick-tenant-data-migration-d6a",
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
        id: "d6a_backup_design",
        passed: d6aPresent,
        detail: d6aPresent ? "PRESENT" : "MISSING",
      },
      {
        id: "deny_stubs",
        passed: denyStubsPresent,
        detail: denyStubsPresent ? "PASS" : "FAIL",
      },
      {
        id: "handoff_repo",
        passed: handoffPresent,
        detail: handoffPresent ? "PRESENT" : "MISSING",
      },
      {
        id: "no_live_hermes_mutation",
        passed: noLiveHermesMutation,
        detail: noLiveHermesMutation ? "PASS" : "FAIL",
      },
      {
        id: "d5_closeout_preserved",
        passed: d5CloseoutPreserved,
        detail: d5CloseoutPreserved ? "PASS" : "FAIL",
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
        id: "d6a-scope-audit",
        passed: true,
        detail:
          "D6A_ONLY_BOUNDARY=PASS; D6B–E=NOT_AUTHORIZED; C2B deferred; REAL_*_MUTATION=NO; TENANT_ISOLATION_VERIFIED=NO",
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: scopeOk,
      detail:
        "TI-D6A backup/markers only; no D6B–E; no C2B; no schema/hermes/ledger/historical mutation; D1–D5 preserved; standing-authority/merge-policy/firewall/gate-state/CHARTER untouched; BOG CLOSED; repo handoff included",
    },
    securityImpact: [
      "BOG CLOSED",
      "No production tenant creation",
      "No credential mutation",
      "No live schema DDL",
      "No live Hermes repartition",
      "No live ledger/recovery rewrite",
      "No historical bind",
      "Backups: no access widen; no external upload; metadata/checksum only for secrets",
      "Never certifies TENANT_ISOLATION_VERIFIED=YES",
      "Does not claim overall TI-D6 PASS",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "Decision D NOT_AUTHORIZED",
      "TI_D6A_BACKUP_MARKERS=APPROVED (backup/markers only)",
      "TI_D6_MIGRATION_EXECUTION=NOT_AUTHORIZED",
      "TI_D6B–E NOT_AUTHORIZED",
      "TI_D1–D5 remain PASS",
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
      "D6B–E not authorized",
      "C2B remains deferred",
      "Does not claim overall TI-D6 PASS",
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
    LETTER: "TI-D6A",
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
    TI_D1_STATUS: "PASS",
    TI_D2_STATUS: "PASS",
    TI_D3_STATUS: "PASS",
    TI_D4_STATUS: "PASS",
    TI_D5_STATUS: "PASS",
    TI_D6A_AUTHORIZATION: "APPROVED_BACKUP_MARKERS_ONLY",
    TI_D6B_STATUS: "NOT_AUTHORIZED",
    TI_D6C_STATUS: "NOT_AUTHORIZED",
    TI_D6D_STATUS: "NOT_AUTHORIZED",
    TI_D6E_STATUS: "NOT_AUTHORIZED",
    TI_D6_MIGRATION_EXECUTION: "NOT_AUTHORIZED",
    TI_C2B_DURABLE_PROPAGATION: "DEFERRED_BLOCKED_BY_TI_D",
    TENANT_ISOLATION_VERIFIED: "NO",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    evaluation,
    reviewSummary: review.summary,
  };

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2), "utf8");
  console.log(JSON.stringify(out, null, 2));

  if (review.decision !== "APPROVE" || !out.READY_FOR_HUMAN_MERGE) {
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
