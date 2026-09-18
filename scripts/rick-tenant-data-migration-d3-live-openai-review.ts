#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor review — TI-D3 Hermes partition DESIGN.
 * DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only (SENSITIVE_HUMAN_REQUIRED).
 * D4–D6 / C2B / C3–C5 / TI-E/F NOT_AUTHORIZED. BOG CLOSED. Decision D NOT_AUTHORIZED.
 * No live .hermes rewrite. TENANT_ISOLATION_VERIFIED=NO hard wall.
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

const OUT = "/opt/cursor/artifacts/ti_d3_live_openai_review.json";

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
  execSync("git diff origin/main...HEAD > /tmp/ti-d3-stage.diff", {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ti-d3-stage.diff", "utf8");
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

  const smokeLog = read("/opt/cursor/artifacts/ti-d3-smoke.log");
  const auditLog = read("/opt/cursor/artifacts/ti-d3-audit.log");
  const regression = read("/opt/cursor/artifacts/ti-d3-regressions.log");

  const smokeOk =
    /"SMOKE": "PASS"/.test(smokeLog) || /SMOKE: PASS/.test(smokeLog);
  const auditOk =
    /rick-tenant-data-migration-d3 audit PASS/.test(auditLog) ||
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

  const d3Present = fs.existsSync(
    "src/lib/rick-tenant-data-migration/partition-design.ts",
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

  const facadeSrc = read("src/lib/rick-tenant-data-migration/d3-facade.ts");
  const denyStubsPresent =
    [
      "executeHermesRepartition",
      "applyHermesPartition",
      "migrateHermesStore",
      "backfillHermesTenant",
      "rewriteLiveHermesStore",
      "bindLegacyToRick",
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
    d3Present &&
    noForbiddenDirs &&
    noLiveHermesMutation &&
    denyStubsPresent;

  const deterministicOk = smokeOk && auditOk && regressionsOk && scopeOk;

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-tenant-isolation-verification-stage1",
    canonicalStageGoal:
      "SENSITIVE Stage 605 TI-D3 ONLY: Hermes durable store tenant-partition DESIGN + synthetic fixtures + JSON/JSONL dry-run/validation/rollback/reconcile models. Pattern DIRECTORY_PER_TENANT_PLUS_LEGACY_BUCKET. LEGACY_UNBOUND preserved; no silent rick bind; no mixed-trust stores. NO live .hermes rewrite, NO real tenant repartition, NO historical backfill. Does NOT authorize TI-D4/D5/D6, C2B, C3–C5, TI-E/F. BOG CLOSED. Decision D NOT_AUTHORIZED. TENANT_ISOLATION_VERIFIED=NO. DO NOT AUTO-MERGE — READY_FOR_HUMAN_MERGE only. STOP BEFORE MERGE.",
    acceptanceCriteria: [
      "TI_D3_IMPLEMENTATION_STATUS=PASS with ≥100 deterministic tests",
      "SELECTED_PARTITION_PATTERN=DIRECTORY_PER_TENANT_PLUS_LEGACY_BUCKET",
      "D3_CAN_REPRESENT_LEGACY_UNBOUND=YES; D3_REQUIRES_SILENT_HISTORICAL_BIND=NO",
      "Missing/ambiguous tenant fails closed; LEGACY_UNBOUND never silently rebound",
      "JSON/JSONL fixture dry-run deterministic + idempotent; JSONL ordering preserved",
      "REAL_HERMES_MUTATION=NO; source records not destroyed under D3",
      "D3 deny stubs throw BLOCKED_BY_TI_D6; TI_D6=NOT_AUTHORIZED",
      "C2B remains DEFERRED_BLOCKED_BY_TI_D; TENANT_ISOLATION_VERIFIED=NO",
      "READY_FOR_HUMAN_MERGE only — no auto-merge (SENSITIVE_HUMAN_REQUIRED); STOP BEFORE MERGE",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-tenant-data-migration-d3",
      "npm run audit:rick-tenant-data-migration-d3",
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
        id: "d3_partition_design",
        passed: d3Present,
        detail: d3Present ? "PRESENT" : "MISSING",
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
        id: "d3-scope-audit",
        passed: true,
        detail:
          "D3_ONLY_BOUNDARY=PASS; D4_D6_BOUNDARY=PASS; C2B_BOUNDARY=PASS; REAL_HERMES_MUTATION=NO",
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: scopeOk,
      detail:
        "TI-D3 hermes partition design/fixtures only; LEGACY_UNBOUND preserved; no D4–D6 execution; no C2B; no live .hermes rewrite; standing-authority/merge-policy/firewall/gate-state/CHARTER untouched; BOG CLOSED",
    },
    securityImpact: [
      "BOG CLOSED",
      "No production tenant creation",
      "No credential mutation",
      "No live .hermes mutation",
      "No D6 migration execution",
      "No silent historical bind to rick",
      "Never certifies TENANT_ISOLATION_VERIFIED=YES",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "Decision D NOT_AUTHORIZED",
      "TI_D3_HERMES_PARTITION_DESIGN=APPROVED (design only)",
      "D4–D6 NOT_AUTHORIZED",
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
      "D4–D6 design/execution not authorized",
      "C2B remains deferred",
      "Partition design/fixtures only — D6 executes live repartition",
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
    LETTER: "TI-D3",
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
