#!/usr/bin/env npx tsx
/**
 * PR #91 post-merge mechanical closeout — Stage 590 CL-B PASS.
 * Selects next stage rick-monitoring-alerting-foundation-stage1 (ORDINARY).
 * Does NOT authorize CL-C/D/E/F. Does NOT open BOG. Does NOT create live transport.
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

const PR = 91;
const MERGE_COMMIT = "be80177cc7ab42553a850bb11707c047cf44d3ac";
const APPROVED_TIP = "947611faf83fcb824ff4feacbe801e0c395f6cda";
const APPROVED_BASE = "45d8844c897324c567f3faafe67129b8673784d3";
const APPROVED_HASH =
  "5f41bf0504cf1e18899aff214ead17a0c55b1e66293adf7605e7dd640037f59f";
const REVIEW_ID = "sup_faeda91c411f060a";
const STAGE = "rick-cloud-local-secure-transport-stage1";
const NEXT = "rick-monitoring-alerting-foundation-stage1";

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

  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const mergeOk =
    head === MERGE_COMMIT ||
    execSync(`git merge-base --is-ancestor ${MERGE_COMMIT} HEAD && echo YES`, {
      encoding: "utf8",
    }).includes("YES");
  if (!mergeOk) throw new Error(`merge ${MERGE_COMMIT} not in HEAD`);

  const tipOk = execSync(
    `git merge-base --is-ancestor ${APPROVED_TIP} HEAD && echo YES`,
    { encoding: "utf8" },
  ).includes("YES");
  if (!tipOk) throw new Error(`reviewed tip ${APPROVED_TIP} not in history`);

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
    `git diff ${APPROVED_BASE}...${APPROVED_TIP} > /tmp/pr91-binding.diff`,
    { shell: "/bin/bash" },
  );
  const diffHash = hashExactDiff(
    fs.readFileSync("/tmp/pr91-binding.diff", "utf8"),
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
  if (reviewRec.review?.reviewId !== REVIEW_ID) {
    throw new Error("OPENAI_REVIEW_BINDING id mismatch");
  }

  if (!fs.existsSync("src/lib/rick-cloud-local-secure-transport/index.ts")) {
    throw new Error("CL-B module missing on main");
  }
  if (!fs.existsSync("control-center/lib/cloud-local-transport-status.js")) {
    throw new Error("CC cloud-local transport status missing");
  }

  const now = new Date().toISOString();
  const roadmap = await ensureCanonicalRoadmap();
  roadmap.currentStageId = NEXT;
  roadmap.updatedAt = now;

  const cl = getStage(roadmap, STAGE);
  if (!cl) throw new Error(`missing ${STAGE}`);
  cl.status = "PASS";
  cl.notes =
    `PASS / COMPLETED — PR #${PR} CL-B verification tooling/fixtures; merge=${MERGE_COMMIT}; ` +
    `reviewedTip=${APPROVED_TIP}; review=${REVIEW_ID}; hash=${APPROVED_HASH}; ` +
    `MERGED_HASH_VERIFICATION=PASS; OPENAI_REVIEW_BINDING=PASS; TREE_MATCH=PASS; ` +
    `CL_A=APPROVED; CL_B=APPROVED; CL_C/D/E/F NOT_AUTHORIZED; BOG CLOSED; Decision C KEEP_CLOSED; Decision D NOT_AUTHORIZED; ` +
    `TENANT_ISOLATION_VERIFIED=NO; CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=NO; CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED=NO; ` +
    `REAL_TRANSPORT_MUTATIONS_EXECUTED=NO; PHASE12_PREEXISTING_UNRELATED; ` +
    `NEXT=${NEXT} ORDINARY_DEVELOPMENT (autonomous continue).`;

  const next = getStage(roadmap, NEXT);
  if (!next) throw new Error(`missing ${NEXT}`);
  next.notes =
    `${next.notes || ""} | After PR#91 Stage 590 PASS — next ordinary stage ready; ` +
    `CL-C/D/E/F remain NOT_AUTHORIZED; BOG CLOSED; CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=NO.`;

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
    "ENUM:PR91_POST_MERGE_PASS",
    "ENUM:STAGE_590_CL_B_DURABLE_PASS",
    "ENUM:CL_A_DESIGN_APPROVED",
    "ENUM:CL_B_IMPLEMENTATION_APPROVED",
    "ENUM:CL_C_NOT_AUTHORIZED",
    "ENUM:CL_D_NOT_AUTHORIZED",
    "ENUM:CL_E_NOT_AUTHORIZED",
    "ENUM:CL_F_NOT_AUTHORIZED",
    "ENUM:BOG_CLOSED",
    "ENUM:DECISION_C_KEEP_CLOSED",
    "ENUM:DECISION_D_NOT_AUTHORIZED",
    "ENUM:TENANT_ISOLATION_NOT_VERIFIED",
    "ENUM:CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED_NO",
    "ENUM:CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED_NO",
    "ENUM:REAL_TRANSPORT_MUTATIONS_EXECUTED_NO",
    "ENUM:PHASE12_PREEXISTING_UNRELATED",
    "ENUM:NEXT_MONITORING_ALERTING_ORDINARY",
    "ENUM:HOURLY_POLLING_OFF",
    "ENUM:AUTONOMOUS_CONTROLLER_FIXTURE_AUDIT_POLLUTION",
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
      "ENUM:DECISION_C_KEEP_CLOSED",
      "ENUM:DECISION_D_NOT_AUTHORIZED",
      "ENUM:PR91_POST_MERGE_PASS",
      "ENUM:STAGE_590_CL_B_DURABLE_PASS",
      "ENUM:CL_C_NOT_AUTHORIZED",
      "ENUM:CL_D_NOT_AUTHORIZED",
      "ENUM:CL_E_NOT_AUTHORIZED",
      "ENUM:CL_F_NOT_AUTHORIZED",
      "ENUM:TENANT_ISOLATION_NOT_VERIFIED",
      "ENUM:CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED_NO",
      "ENUM:CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED_NO",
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
      decisionC: "KEEP_CLOSED",
      decisionD: "NOT_AUTHORIZED",
      businessOperationsGate: "CLOSED",
      clC: "NOT_AUTHORIZED",
      clD: "NOT_AUTHORIZED",
      clE: "NOT_AUTHORIZED",
      clF: "NOT_AUTHORIZED",
      tenantIsolationVerified: "NO",
      currentLiveSecureTransportVerified: "NO",
      currentWindowsLocalEndpointVerified: "NO",
      realTransportMutationsExecuted: "NO",
      phase12: "PREEXISTING_UNRELATED",
    },
  });

  await writeMajorStageAudit({
    stageId: STAGE,
    title: "Rick Cloud↔Local Secure Transport — Stage 1 (CL-B)",
    startedAt: null,
    completedAt: now,
    sourceBaseline: APPROVED_BASE,
    pr: PR,
    mergeCommit: MERGE_COMMIT,
    changedFiles: [
      "src/lib/rick-cloud-local-secure-transport/",
      "control-center/lib/cloud-local-transport-status.js",
      "scripts/rick-cloud-local-secure-transport-stage1-smoke.ts",
      "scripts/rick-cloud-local-secure-transport-stage1-audit.ts",
    ],
    testResults: {
      smoke: "PASS",
      audit: "PASS",
      regressions: "PASS",
      phase12: "FAIL_PREEXISTING_UNRELATED",
      autonomousController: "PASS_WHEN_FIXTURE_AUDITS_CLEANED",
    },
    openAIReviewIds: [REVIEW_ID],
    revisionCycles: [],
    issuesFound: [
      "Phase12 smoke STRAY assertion outdated vs FACTORY_STRAY_RE (preexisting on base 45d8844)",
      "Fixtures never certify live secure transport",
    ],
    repairsMade: [],
    reviewedDiffHash: APPROVED_HASH,
    finalDiffHash: APPROVED_HASH,
    securityImpact: [
      "CL-B verification tooling only — no live Cloud↔Local connector",
      "REAL_TRANSPORT_MUTATIONS_EXECUTED=NO",
      "CL-C/D/E/F remain NOT_AUTHORIZED",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "BOG CLOSED",
      "Decision D NOT_AUTHORIZED",
      "TENANT_ISOLATION_VERIFIED=NO",
      "CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=NO",
    ],
    knownLimitations: [
      "Verification PASS ≠ live secure transport PASS",
      "CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED=NO",
      "phase12 preexisting STRAY/smoke mismatch",
      "autonomous-controller leftover fixture-audit pollution (preexisting)",
    ],
    receipts: [
      `PR #${PR} merge ${MERGE_COMMIT}`,
      `OpenAI ${REVIEW_ID} APPROVE`,
      `hash ${APPROVED_HASH}`,
      "MERGED_HASH_VERIFICATION=PASS",
      "OPENAI_REVIEW_BINDING=PASS",
      "TREE_MATCH=PASS",
    ],
    usageTelemetry: {},
    finalPassEvidence: [
      "post-merge smoke+audit PASS",
      "tree(reviewedTip)==tree(mergeCommit)",
      "diff hash match",
      "phase12 identical failure on base — PREEXISTING_UNRELATED",
    ],
    nextStageId: NEXT,
    nextStageOutcome: "ORDINARY_AUTONOMOUS_CONTINUE",
  });

  const hrsPath =
    "rick/reviews/rick-cloud-local-secure-transport-stage1/HUMAN_REVIEW_STATUS.json";
  const hrs = JSON.parse(fs.readFileSync(hrsPath, "utf8"));
  Object.assign(hrs, {
    updatedAt: now,
    CLOUD_LOCAL_REVIEW_STATUS: "CL_B_PASS_MERGED",
    CL_A_DESIGN: "APPROVED",
    CL_B_IMPLEMENTATION: "APPROVED",
    CL_B_IMPLEMENTATION_STATUS: "PASS",
    CL_C_PERSISTENT_CONNECTION: "NOT_AUTHORIZED",
    CL_D_NETWORK_TUNNEL_RELAY: "NOT_AUTHORIZED",
    CL_E_REMOTE_EXECUTION: "NOT_AUTHORIZED",
    CL_F_CREDENTIAL_MUTATION: "NOT_AUTHORIZED",
    CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED: "NO",
    CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED: "NO",
    SECURE_TRANSPORT_VERIFIED: "NO",
    REAL_TRANSPORT_MUTATIONS_EXECUTED: "NO",
    MODULE_EXISTS: "YES",
    IMPLEMENTATION_STARTED: "YES",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    GATE_OPEN_DECISION_C: "KEEP_CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    TENANT_ISOLATION_VERIFIED: "NO",
    AUTHORITY_EXPANSION: "NO",
    MERGED_HASH_VERIFICATION: "PASS",
    OPENAI_REVIEW_BINDING: "PASS",
    PR_91_MERGE_COMMIT: MERGE_COMMIT,
    PR_91_REVIEWED_TIP: APPROVED_TIP,
    PR_91_APPROVED_HASH: APPROVED_HASH,
    PR_91_OPENAI_REVIEW_ID: REVIEW_ID,
    PHASE12_CLASSIFICATION: "PREEXISTING_UNRELATED",
    HUMAN_ATTENTION_REQUIRED: "NO",
    WAITING_REASON: null,
    CONTROLLER_STATUS: "IDLE_NEXT_ORDINARY",
    NEXT_STAGE: NEXT,
    NEXT_STAGE_CLASSIFICATION: "ORDINARY_DEVELOPMENT",
    MERGE_ELIGIBILITY: "MERGED",
    AUTO_MERGE: false,
  });
  fs.writeFileSync(hrsPath, `${JSON.stringify(hrs, null, 2)}\n`);

  const activePhase = fs.readFileSync("rick/ACTIVE-PHASE.md", "utf8");
  const projection = `<!-- MECHANICAL_STATUS_PROJECTION -->
Current: rick-cloud-local-secure-transport-stage1 = PASS
Updated: next=${NEXT} ordinary bog=CLOSED liveTransport=NO
<!-- /MECHANICAL_STATUS_PROJECTION -->`;
  let nextActive = activePhase.replace(
    /<!-- MECHANICAL_STATUS_PROJECTION -->[\s\S]*?<!-- \/MECHANICAL_STATUS_PROJECTION -->/,
    projection,
  );
  nextActive = nextActive.replace(
    /\*\*Current:\*\*[^\n]+/,
    `**Current:** **PASS** — \`${STAGE}\` CL-B merged (PR #${PR} / ${MERGE_COMMIT}); CL-C/D/E/F **NOT_AUTHORIZED**; CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED **NO**; BUSINESS_OPERATIONS_GATE **CLOSED**; NEXT=\`${NEXT}\` **ORDINARY_DEVELOPMENT** (autonomous continue)`,
  );
  fs.writeFileSync("rick/ACTIVE-PHASE.md", nextActive);

  console.log(
    JSON.stringify(
      {
        STAGE_590: "PASS",
        PR: PR,
        MERGE_COMMIT,
        MERGED_HASH_VERIFICATION: "PASS",
        OPENAI_REVIEW_BINDING: "PASS",
        NEXT_STAGE: NEXT,
        NEXT_CLASSIFICATION: "ORDINARY_DEVELOPMENT",
        BUSINESS_OPERATIONS_GATE: "CLOSED",
        CL_C_PERSISTENT_CONNECTION: "NOT_AUTHORIZED",
        CL_D_NETWORK_TUNNEL_RELAY: "NOT_AUTHORIZED",
        CL_E_REMOTE_EXECUTION: "NOT_AUTHORIZED",
        CL_F_CREDENTIAL_MUTATION: "NOT_AUTHORIZED",
        CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED: "NO",
        REAL_TRANSPORT_MUTATIONS_EXECUTED: "NO",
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
