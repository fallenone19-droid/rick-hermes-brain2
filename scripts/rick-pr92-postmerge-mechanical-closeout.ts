#!/usr/bin/env npx tsx
/**
 * PR #92 post-merge mechanical closeout — Stage 595 Monitoring PASS.
 * Selects next stage rick-recovery-validation-stage1 (ORDINARY).
 * Does NOT open BOG. Does NOT authorize Decision D. Does NOT expand CL-C/D/E/F.
 */
import fs from "node:fs";
import { execSync } from "node:child_process";
import {
  ensureCanonicalRoadmap,
  getStage,
} from "../src/lib/rick-dev-orchestrator/roadmap";
import {
  loadCheckpoint,
  saveCheckpoint,
  saveRoadmap,
} from "../src/lib/rick-dev-orchestrator/persistence";
import {
  loadControllerState,
  saveControllerState,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";
import { hashExactDiff } from "../src/lib/rick-development-supervisor";
import { writeMajorStageAudit } from "../src/lib/rick-development-supervisor/stage-audit";

const PR = 92;
const MERGE_COMMIT = "95e2504f9a817e1686d00a41b6ce9b5f283be104";
const APPROVED_TIP = "f3cdb5c455151de4ee39a127b2e334137d6db056";
const APPROVED_BASE = "be80177cc7ab42553a850bb11707c047cf44d3ac";
const APPROVED_HASH =
  "5a48426eab55a00f5db40ba249886e9297439b84109b368b249f21755aa374b5";
const REVIEW_ID = "sup_bee46ada82eae676";
const STAGE = "rick-monitoring-alerting-foundation-stage1";
const NEXT = "rick-recovery-validation-stage1";

async function main() {
  if (
    BUSINESS_OPERATIONS_GATE !== true ||
    BUSINESS_OPERATIONS_GATE_STATE !== "CLOSED"
  ) {
    throw new Error("BOG must remain CLOSED");
  }
  if (TENANT_ISOLATION_VERIFIED !== false) {
    throw new Error("TENANT_ISOLATION_VERIFIED must remain false");
  }

  const tipOk = execSync(
    `git merge-base --is-ancestor ${APPROVED_TIP} HEAD && echo YES`,
    { encoding: "utf8" },
  ).includes("YES");
  if (!tipOk) throw new Error(`reviewed tip ${APPROVED_TIP} not in history`);

  const mergeOk = execSync(
    `git merge-base --is-ancestor ${MERGE_COMMIT} HEAD && echo YES`,
    { encoding: "utf8" },
  ).includes("YES");
  if (!mergeOk) throw new Error(`merge ${MERGE_COMMIT} not in HEAD`);

  const reviewedTree = execSync(`git rev-parse ${APPROVED_TIP}^{tree}`, {
    encoding: "utf8",
  }).trim();
  const mergeTree = execSync(`git rev-parse ${MERGE_COMMIT}^{tree}`, {
    encoding: "utf8",
  }).trim();
  if (reviewedTree !== mergeTree) {
    throw new Error(
      `tree mismatch reviewed=${reviewedTree} merge=${mergeTree}`,
    );
  }

  execSync(
    `git diff ${APPROVED_BASE}...${APPROVED_TIP} > /tmp/pr92-binding.diff`,
    { shell: "/bin/bash" },
  );
  const diffHash = hashExactDiff(
    fs.readFileSync("/tmp/pr92-binding.diff", "utf8"),
  );
  if (diffHash !== APPROVED_HASH) {
    throw new Error(`HASH mismatch ${diffHash} != ${APPROVED_HASH}`);
  }

  const reviewPath = `.hermes/development/supervisor/reviews/${REVIEW_ID}.json`;
  if (!fs.existsSync(reviewPath)) {
    throw new Error(`missing OpenAI review record ${REVIEW_ID}`);
  }
  const reviewRec = JSON.parse(fs.readFileSync(reviewPath, "utf8"));
  if (reviewRec.review?.decision !== "APPROVE") {
    throw new Error(`review decision ${reviewRec.review?.decision}`);
  }
  if (reviewRec.review?.provider !== "openai") {
    throw new Error(`provider ${reviewRec.review?.provider}`);
  }
  if (reviewRec.review?.model !== "gpt-4.1-mini-2025-04-14") {
    throw new Error(`model ${reviewRec.review?.model}`);
  }
  if (reviewRec.review?.reviewedDiffHash !== APPROVED_HASH) {
    throw new Error("OPENAI_REVIEW_BINDING hash mismatch");
  }

  if (!fs.existsSync("src/lib/rick-monitoring-alerting-foundation/index.ts")) {
    throw new Error("monitoring foundation missing on main");
  }
  if (!fs.existsSync("control-center/lib/monitoring-status.js")) {
    throw new Error("CC monitoring status missing");
  }

  const now = new Date().toISOString();
  const roadmap = await ensureCanonicalRoadmap();
  roadmap.currentStageId = NEXT;
  roadmap.updatedAt = now;

  const mon = getStage(roadmap, STAGE);
  if (!mon) throw new Error(`missing ${STAGE}`);
  mon.status = "PASS";
  mon.notes =
    `PASS / COMPLETED — PR #${PR} monitoring/alerting foundation; merge=${MERGE_COMMIT}; ` +
    `reviewedTip=${APPROVED_TIP}; review=${REVIEW_ID}; hash=${APPROVED_HASH}; ` +
    `MERGED_HASH_VERIFICATION=PASS; OPENAI_REVIEW_BINDING=PASS; TREE_MATCH=PASS; ` +
    `INTERNAL_ONLY; LIVE_HEALTH_CERTIFIED_FROM_FIXTURE=NO; BOG CLOSED; Decision D NOT_AUTHORIZED; ` +
    `TENANT_ISOLATION_VERIFIED=NO; AUTHORITY_EXPANSION=NO; CL-C/D/E/F NOT_AUTHORIZED; ` +
    `PHASE12_PREEXISTING_UNRELATED; NEXT=${NEXT} ORDINARY_DEVELOPMENT (autonomous continue).`;

  const next = getStage(roadmap, NEXT);
  if (!next) throw new Error(`missing ${NEXT}`);
  next.notes =
    `${next.notes || ""} | After PR#92 Stage 595 PASS — next ordinary stage ready; ` +
    `fixture/sandbox/non-destructive only; BOG CLOSED.`;

  await saveRoadmap(roadmap);

  const ctrl = await loadControllerState();
  ctrl.phase = "IDLE";
  ctrl.activeStageId = null;
  ctrl.activeRunId = null;
  ctrl.activeBranch = null;
  ctrl.activePr = null;
  ctrl.lastPassStageId = STAGE;
  ctrl.nextStageId = NEXT;
  ctrl.lastReviewId = REVIEW_ID;
  ctrl.lastReviewedDiffHash = APPROVED_HASH;
  ctrl.lastDecision = "APPROVE";
  ctrl.interruption = null;
  ctrl.knownLimitations = [
    "ENUM:PR92_POST_MERGE_PASS",
    "ENUM:STAGE_595_MONITORING_DURABLE_PASS",
    "ENUM:MONITORING_INTERNAL_ONLY",
    "ENUM:LIVE_HEALTH_CERTIFIED_FROM_FIXTURE_NO",
    "ENUM:BOG_CLOSED",
    "ENUM:DECISION_D_NOT_AUTHORIZED",
    "ENUM:CL_C_NOT_AUTHORIZED",
    "ENUM:CL_D_NOT_AUTHORIZED",
    "ENUM:CL_E_NOT_AUTHORIZED",
    "ENUM:CL_F_NOT_AUTHORIZED",
    "ENUM:TENANT_ISOLATION_NOT_VERIFIED",
    "ENUM:PHASE12_PREEXISTING_UNRELATED",
    "ENUM:NEXT_RECOVERY_VALIDATION_ORDINARY",
    "ENUM:HOURLY_POLLING_OFF",
    "ENUM:AMBIENT_TOKEN_PRECEDENCE_REPAIRED_PR94",
  ];
  ctrl.updatedAt = now;
  await saveControllerState(ctrl);

  const cp = (await loadCheckpoint())!;
  await saveCheckpoint({
    ...cp,
    lastStage: STAGE,
    lastStatus: "PASS",
    nextPlannedStage: NEXT,
    nextApprovedStage: NEXT,
    reviewRequired: false,
    knownBlockers: [
      "ENUM:BOG_CLOSED",
      "ENUM:DECISION_D_NOT_AUTHORIZED",
      "ENUM:PR92_POST_MERGE_PASS",
      "ENUM:STAGE_595_MONITORING_DURABLE_PASS",
      "ENUM:CL_C_NOT_AUTHORIZED",
      "ENUM:CL_D_NOT_AUTHORIZED",
      "ENUM:CL_E_NOT_AUTHORIZED",
      "ENUM:CL_F_NOT_AUTHORIZED",
      "ENUM:TENANT_ISOLATION_NOT_VERIFIED",
      "ENUM:PHASE12_PREEXISTING_UNRELATED",
      "ENUM:HOURLY_POLLING_OFF",
    ],
    updatedAt: now,
    lastCompletedEvidence: {
      stageId: STAGE,
      status: "PASS",
      mergedPr: PR,
      mergeCommit: MERGE_COMMIT,
      reviewedTip: APPROVED_TIP,
      openAIReviewId: REVIEW_ID,
      approvedDiffHash: APPROVED_HASH,
      mergedHashVerification: "PASS",
      openaiReviewBinding: "PASS",
      nextStage: NEXT,
      nextClassification: "ORDINARY_DEVELOPMENT",
      decisionD: "NOT_AUTHORIZED",
      businessOperationsGate: "CLOSED",
      monitoringInternalOnly: "YES",
      liveHealthCertifiedFromFixture: "NO",
      phase12: "PREEXISTING_UNRELATED",
    },
  });

  await writeMajorStageAudit({
    stageId: STAGE,
    title: "Rick Monitoring & Alerting Foundation — Stage 1",
    startedAt: null,
    completedAt: now,
    sourceBaseline: APPROVED_BASE,
    pr: PR,
    mergeCommit: MERGE_COMMIT,
    changedFiles: [
      "src/lib/rick-monitoring-alerting-foundation/",
      "control-center/lib/monitoring-status.js",
      "scripts/rick-monitoring-alerting-foundation-stage1-smoke.ts",
      "scripts/rick-monitoring-alerting-foundation-stage1-audit.ts",
    ],
    testResults: {
      smoke: "PASS",
      audit: "PASS",
      regressions: "PASS",
      phase12: "FAIL_PREEXISTING_UNRELATED",
      autonomousController: "PASS_CLEAN_RERUN",
    },
    openAIReviewIds: [REVIEW_ID],
    revisionCycles: [],
    issuesFound: [
      "Phase12 smoke STRAY assertion outdated (preexisting)",
      "Fixture health never certifies live health",
    ],
    repairsMade: [],
    reviewedDiffHash: APPROVED_HASH,
    finalDiffHash: APPROVED_HASH,
    securityImpact: [
      "INTERNAL monitoring only",
      "No live transport / credential / customer messaging",
      "Alerts grant no action authority",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "BOG CLOSED",
      "Decision D NOT_AUTHORIZED",
      "TENANT_ISOLATION_VERIFIED=NO",
    ],
    knownLimitations: [
      "LIVE_HEALTH_CERTIFIED_FROM_FIXTURE=NO",
      "phase12 preexisting STRAY/smoke mismatch",
    ],
    receipts: [
      `PR #${PR} merge ${MERGE_COMMIT}`,
      `OpenAI ${REVIEW_ID} APPROVE`,
      `hash ${APPROVED_HASH}`,
      "MERGED_HASH_VERIFICATION=PASS",
      "OPENAI_REVIEW_BINDING=PASS",
    ],
    usageTelemetry: {},
    finalPassEvidence: [
      "post-merge smoke+audit PASS",
      "tree(reviewedTip)==tree(mergeCommit)",
      "diff hash match",
      "phase12 PREEXISTING_UNRELATED",
    ],
    nextStageId: NEXT,
    nextStageOutcome: "ORDINARY_AUTONOMOUS_CONTINUE",
  });

  const activePhase = fs.readFileSync("rick/ACTIVE-PHASE.md", "utf8");
  const projection = `<!-- MECHANICAL_STATUS_PROJECTION -->
Current: rick-monitoring-alerting-foundation-stage1 = PASS
Updated: next=${NEXT} ordinary bog=CLOSED monitoring=INTERNAL_ONLY
<!-- /MECHANICAL_STATUS_PROJECTION -->`;
  let nextActive = activePhase.replace(
    /<!-- MECHANICAL_STATUS_PROJECTION -->[\s\S]*?<!-- \/MECHANICAL_STATUS_PROJECTION -->/,
    projection,
  );
  nextActive = nextActive.replace(
    /\*\*Current:\*\*[^\n]+/,
    `**Current:** **PASS** — \`${STAGE}\` merged (PR #${PR} / ${MERGE_COMMIT}); monitoring INTERNAL_ONLY; LIVE_HEALTH_CERTIFIED_FROM_FIXTURE **NO**; BUSINESS_OPERATIONS_GATE **CLOSED**; NEXT=\`${NEXT}\` **ORDINARY_DEVELOPMENT** (autonomous continue)`,
  );
  fs.writeFileSync("rick/ACTIVE-PHASE.md", nextActive);

  console.log(
    JSON.stringify(
      {
        STAGE_595: "PASS",
        PR: PR,
        MERGE_COMMIT,
        MERGED_HASH_VERIFICATION: "PASS",
        OPENAI_REVIEW_BINDING: "PASS",
        NEXT_STAGE: NEXT,
        NEXT_CLASSIFICATION: "ORDINARY_DEVELOPMENT",
        BUSINESS_OPERATIONS_GATE: "CLOSED",
        LIVE_HEALTH_CERTIFIED_FROM_FIXTURE: "NO",
        PHASE12_CLASSIFICATION: "PREEXISTING_UNRELATED",
        HUMAN_ATTENTION_REQUIRED: "NO",
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
