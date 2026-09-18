#!/usr/bin/env npx tsx
/**
 * PR #96 post-merge mechanical closeout — Stage 600 Recovery Validation PASS.
 * Selects next stage rick-tenant-isolation-verification-stage1 (SENSITIVE).
 * Enters WAITING_HUMAN. Does NOT implement Stage 605.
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

const PR = 96;
const MERGE_COMMIT = "0aa1a7d875efa1ec5251bbde7e1e07c390f3d205";
const APPROVED_TIP = "6c9bb4f766f2bfaa63b878748c3ed0e01c5997ba";
const APPROVED_BASE = "25c323b5aeef813818be381d72ceb1b21545c8f1";
const APPROVED_HASH =
  "136ed36be885b71999fe3486cbfe6cc30c266d2dfb137123390a6a863b76ecad";
const REVIEW_ID = "sup_eb4290994bafb01b";
const STAGE = "rick-recovery-validation-stage1";
const NEXT = "rick-tenant-isolation-verification-stage1";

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
    `git diff ${APPROVED_BASE}...${APPROVED_TIP} > /tmp/pr96-binding.diff`,
    { shell: "/bin/bash" },
  );
  const diffHash = hashExactDiff(
    fs.readFileSync("/tmp/pr96-binding.diff", "utf8"),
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

  if (!fs.existsSync("src/lib/rick-recovery-validation/index.ts")) {
    throw new Error("recovery validation missing on main");
  }

  const now = new Date().toISOString();
  const roadmap = await ensureCanonicalRoadmap();
  roadmap.currentStageId = NEXT;
  roadmap.updatedAt = now;

  const rec = getStage(roadmap, STAGE);
  if (!rec) throw new Error(`missing ${STAGE}`);
  rec.status = "PASS";
  rec.notes =
    `PASS / COMPLETED — PR #${PR} fixture/sandbox recovery validation; merge=${MERGE_COMMIT}; ` +
    `reviewedTip=${APPROVED_TIP}; review=${REVIEW_ID}; hash=${APPROVED_HASH}; ` +
    `MERGED_HASH_VERIFICATION=PASS; OPENAI_REVIEW_BINDING=PASS; AUTO_MERGED via CURSOR_API_KEY child-env; ` +
    `LIVE_RECOVERY_VERIFIED=NO; LIVE_RECOVERY_AUTHORIZED=NO; BOG CLOSED; Decision D NOT_AUTHORIZED; ` +
    `TENANT_ISOLATION_VERIFIED=NO; NEXT=${NEXT} SENSITIVE_HUMAN_REQUIRED (WAITING_HUMAN — do not implement).`;

  const next = getStage(roadmap, NEXT);
  if (!next) throw new Error(`missing ${NEXT}`);
  next.status = "WAITING_HUMAN";
  next.notes =
    `WAITING_HUMAN — SENSITIVE_HUMAN_REQUIRED. Human review/design packet only. ` +
    `Do NOT implement. TENANT_ISOLATION_VERIFIED remains NO until evidence + human acceptance. ` +
    `BOG CLOSED. Decision D NOT_AUTHORIZED. After Stage 600 PASS (${MERGE_COMMIT}).`;

  await saveRoadmap(roadmap);

  const ctrl = await loadControllerState();
  ctrl.phase = "WAITING_HUMAN";
  ctrl.activeStageId = null;
  ctrl.activeRunId = null;
  ctrl.activeBranch = null;
  ctrl.activePr = null;
  ctrl.lastPassStageId = STAGE;
  ctrl.nextStageId = NEXT;
  ctrl.lastReviewId = REVIEW_ID;
  ctrl.lastReviewedDiffHash = APPROVED_HASH;
  ctrl.lastDecision = "APPROVE";
  ctrl.interruption = {
    kind: "HUMAN_REQUIRED",
    reason: "STAGE_605_TENANT_ISOLATION_SENSITIVE_REVIEW_REQUIRED",
    at: now,
  };
  ctrl.knownLimitations = [
    "ENUM:PR96_POST_MERGE_PASS",
    "ENUM:STAGE_600_RECOVERY_DURABLE_PASS",
    "ENUM:LIVE_RECOVERY_VERIFIED_NO",
    "ENUM:LIVE_RECOVERY_AUTHORIZED_NO",
    "ENUM:BOG_CLOSED",
    "ENUM:DECISION_D_NOT_AUTHORIZED",
    "ENUM:TENANT_ISOLATION_NOT_VERIFIED",
    "ENUM:STAGE_605_WAITING_HUMAN",
    "ENUM:DO_NOT_IMPLEMENT_STAGE_605",
    "ENUM:HOURLY_POLLING_OFF",
    "ENUM:AMBIENT_TOKEN_PRECEDENCE_REPAIRED",
  ];
  ctrl.updatedAt = now;
  await saveControllerState(ctrl);

  const cp = (await loadCheckpoint())!;
  await saveCheckpoint({
    ...cp,
    lastStage: STAGE,
    lastStatus: "PASS",
    nextPlannedStage: NEXT,
    nextApprovedStage: null,
    reviewRequired: true,
    knownBlockers: [
      "ENUM:STAGE_605_WAITING_HUMAN",
      "ENUM:TENANT_ISOLATION_SENSITIVE",
      "ENUM:BOG_CLOSED",
      "ENUM:DECISION_D_NOT_AUTHORIZED",
      "ENUM:TENANT_ISOLATION_NOT_VERIFIED",
      "ENUM:DO_NOT_IMPLEMENT_STAGE_605",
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
      autoMerged: true,
      nextStage: NEXT,
      nextClassification: "SENSITIVE_HUMAN_REQUIRED",
      liveRecoveryVerified: "NO",
      liveRecoveryAuthorized: "NO",
      businessOperationsGate: "CLOSED",
      tenantIsolationVerified: "NO",
    },
  });

  await writeMajorStageAudit({
    stageId: STAGE,
    title: "Rick Recovery Validation — Stage 1",
    startedAt: null,
    completedAt: now,
    sourceBaseline: APPROVED_BASE,
    pr: PR,
    mergeCommit: MERGE_COMMIT,
    changedFiles: [
      "src/lib/rick-recovery-validation/",
      "control-center/lib/recovery-status.js",
      "scripts/rick-recovery-validation-stage1-smoke.ts",
      "scripts/rick-recovery-validation-stage1-audit.ts",
    ],
    testResults: {
      smoke: "PASS",
      audit: "PASS",
      postMergeSmoke: "PASS",
      postMergeAudit: "PASS",
    },
    openAIReviewIds: [REVIEW_ID],
    revisionCycles: [],
    issuesFound: [
      "Fixture recovery PASS never certifies live recovery",
      "Live targets rejected fail-closed",
    ],
    repairsMade: [],
    reviewedDiffHash: APPROVED_HASH,
    finalDiffHash: APPROVED_HASH,
    securityImpact: [
      "Fixture/sandbox/temp targets only",
      "LIVE_RECOVERY_VERIFIED=NO",
      "No production restore / credential mutation",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "BOG CLOSED",
      "Decision D NOT_AUTHORIZED",
      "TENANT_ISOLATION_VERIFIED=NO",
    ],
    knownLimitations: [
      "LIVE_RECOVERY_AUTHORIZED=NO",
      "Stage 605 not implemented",
    ],
    receipts: [
      `PR #${PR} merge ${MERGE_COMMIT}`,
      `OpenAI ${REVIEW_ID} APPROVE`,
      `hash ${APPROVED_HASH}`,
      "AUTO_MERGED via CURSOR_API_KEY child-env",
    ],
    usageTelemetry: {},
    finalPassEvidence: [
      "post-merge smoke+audit PASS",
      "tree match + hash match",
      "auto-merge PASS",
    ],
    nextStageId: NEXT,
    nextStageOutcome: "WAITING_HUMAN_SENSITIVE",
  });

  const activePhase = fs.readFileSync("rick/ACTIVE-PHASE.md", "utf8");
  const projection = `<!-- MECHANICAL_STATUS_PROJECTION -->
Current: rick-recovery-validation-stage1 = PASS
Updated: next=${NEXT} SENSITIVE WAITING_HUMAN bog=CLOSED liveRecovery=NO
<!-- /MECHANICAL_STATUS_PROJECTION -->`;
  let nextActive = activePhase.replace(
    /<!-- MECHANICAL_STATUS_PROJECTION -->[\s\S]*?<!-- \/MECHANICAL_STATUS_PROJECTION -->/,
    projection,
  );
  nextActive = nextActive.replace(
    /\*\*Current:\*\*[^\n]+/,
    `**Current:** **PASS** — \`${STAGE}\` merged (PR #${PR} / ${MERGE_COMMIT}); LIVE_RECOVERY_VERIFIED **NO**; BUSINESS_OPERATIONS_GATE **CLOSED**; NEXT=\`${NEXT}\` **SENSITIVE_HUMAN_REQUIRED** (**WAITING_HUMAN** — do not implement)`,
  );
  fs.writeFileSync("rick/ACTIVE-PHASE.md", nextActive);

  console.log(
    JSON.stringify(
      {
        STAGE_600: "PASS",
        PR: PR,
        MERGE_COMMIT,
        MERGED_HASH_VERIFICATION: "PASS",
        OPENAI_REVIEW_BINDING: "PASS",
        NEXT_STAGE: NEXT,
        NEXT_CLASSIFICATION: "SENSITIVE_HUMAN_REQUIRED",
        CONTROLLER: "WAITING_HUMAN",
        BUSINESS_OPERATIONS_GATE: "CLOSED",
        LIVE_RECOVERY_VERIFIED: "NO",
        TENANT_ISOLATION_VERIFIED: "NO",
        HUMAN_ATTENTION_REQUIRED: "YES",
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
