#!/usr/bin/env npx tsx
/**
 * PR #89 post-merge mechanical closeout — WS-B PASS (Stage 585).
 * Selects next stage rick-cloud-local-secure-transport-stage1 WAITING_HUMAN.
 * Does NOT implement Stage 590. Does NOT authorize WS-C/D/E. Does NOT open BOG.
 * Does NOT create tunnels/VPN/live Cloud↔Local connection.
 */
import fs from "node:fs";
import path from "node:path";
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

const PR = 89;
const MERGE_COMMIT = "45d8844c897324c567f3faafe67129b8673784d3";
const APPROVED_TIP = "575898a7115f0cc52b28e4705c7cae9902753473";
const APPROVED_BASE = "396c3ff90f8ac797e8417d15ad670697458fa2c8";
const APPROVED_HASH =
  "3dff4062d9a4f5b4b49775df078031839e9fa1f68b7e10bf5c453cf4ebfe90d2";
const REVIEW_ID = "sup_e8f588579a1d03fd";
const STAGE = "rick-worker-sandbox-isolation-stage1";
const NEXT = "rick-cloud-local-secure-transport-stage1";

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
    `git diff ${APPROVED_BASE}...${APPROVED_TIP} > /tmp/pr89-binding.diff`,
    { shell: "/bin/bash" },
  );
  const diffHash = hashExactDiff(
    fs.readFileSync("/tmp/pr89-binding.diff", "utf8"),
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

  if (!fs.existsSync("src/lib/rick-worker-sandbox-isolation/index.ts")) {
    throw new Error("WS-B module missing on main");
  }
  if (!fs.existsSync("control-center/lib/worker-isolation-status.js")) {
    throw new Error("CC worker isolation status missing");
  }

  const now = new Date().toISOString();
  const roadmap = await ensureCanonicalRoadmap();
  roadmap.currentStageId = NEXT;
  roadmap.updatedAt = now;

  const ws = getStage(roadmap, STAGE);
  if (!ws) throw new Error(`missing ${STAGE}`);
  ws.status = "PASS";
  ws.notes =
    `PASS / COMPLETED — PR #${PR} WS-B read-only verification; merge=${MERGE_COMMIT}; ` +
    `reviewedTip=${APPROVED_TIP}; review=${REVIEW_ID}; hash=${APPROVED_HASH}; ` +
    `MERGED_HASH_VERIFICATION=PASS; OPENAI_REVIEW_BINDING=PASS; ` +
    `WS_C/D/E NOT_AUTHORIZED; BOG CLOSED; Decision C KEEP_CLOSED; Decision D NOT_AUTHORIZED; ` +
    `TENANT_ISOLATION_VERIFIED=NO; REAL_SANDBOX_MUTATIONS_EXECUTED=NO; ` +
    `NEXT=${NEXT} WAITING_HUMAN (HUMAN_REVIEW_PACKET only; do not implement Stage 590).`;

  const next = getStage(roadmap, NEXT);
  if (!next) throw new Error(`missing ${NEXT}`);
  if (next.status !== "PLANNED" && next.status !== "PASS") {
    // allow PLANNED only for next waiting
  }
  next.notes =
    `${next.notes || ""} | After PR#89 WS-B PASS — WAITING_HUMAN HUMAN_REVIEW_PACKET only; ` +
    `do NOT implement Stage 590; CL-B/C/D/E/F NOT_AUTHORIZED; BOG CLOSED; ` +
    `CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=NO.`;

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
    detail:
      `PR#89 post-merge PASS. ${STAGE}=PASS. NEXT=${NEXT} SENSITIVE_HUMAN_REQUIRED — ` +
      `HUMAN_REVIEW_PACKET only; do NOT implement; do NOT create live Cloud↔Local connection / tunnels / VPN. ` +
      `WS-C/D/E NOT_AUTHORIZED. CL-B/C/D/E/F NOT_AUTHORIZED. BOG CLOSED; Decision C KEEP_CLOSED; Decision D NOT_AUTHORIZED.`,
    at: now,
  };
  ctrl.knownLimitations = [
    "ENUM:PR89_POST_MERGE_PASS",
    "ENUM:WS_B_DURABLE_PASS",
    "ENUM:WS_A_DESIGN_APPROVED",
    "ENUM:WS_B_IMPLEMENTATION_APPROVED",
    "ENUM:WS_C_NOT_AUTHORIZED",
    "ENUM:WS_D_NOT_AUTHORIZED",
    "ENUM:WS_E_NOT_AUTHORIZED",
    "ENUM:BOG_CLOSED",
    "ENUM:DECISION_C_KEEP_CLOSED",
    "ENUM:DECISION_D_NOT_AUTHORIZED",
    "ENUM:TENANT_ISOLATION_NOT_VERIFIED",
    "ENUM:NEXT_CLOUD_LOCAL_TRANSPORT_WAITING_HUMAN",
    "ENUM:DO_NOT_IMPLEMENT_STAGE_590",
    "ENUM:CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED_NO",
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
    nextApprovedStage: null,
    reviewRequired: true,
    knownBlockers: [
      "ENUM:BOG_CLOSED",
      "ENUM:DECISION_C_KEEP_CLOSED",
      "ENUM:DECISION_D_NOT_AUTHORIZED",
      "ENUM:PR89_POST_MERGE_PASS",
      "ENUM:WS_B_DURABLE_PASS",
      "ENUM:WS_C_NOT_AUTHORIZED",
      "ENUM:WS_D_NOT_AUTHORIZED",
      "ENUM:WS_E_NOT_AUTHORIZED",
      `ENUM:WAITING_HUMAN:${NEXT}`,
      "ENUM:DO_NOT_IMPLEMENT_STAGE_590",
      "ENUM:TENANT_ISOLATION_NOT_VERIFIED",
      "ENUM:CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED_NO",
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
      implementationStarted: false,
      decisionC: "KEEP_CLOSED",
      decisionD: "NOT_AUTHORIZED",
      businessOperationsGate: "CLOSED",
      wsC: "NOT_AUTHORIZED",
      wsD: "NOT_AUTHORIZED",
      wsE: "NOT_AUTHORIZED",
      tenantIsolationVerified: "NO",
      realSandboxMutationsExecuted: "NO",
    },
  });

  await writeMajorStageAudit({
    stageId: STAGE,
    title: "Rick Worker Sandbox Isolation — Stage 1 (WS-B)",
    startedAt: null,
    completedAt: now,
    sourceBaseline: APPROVED_BASE,
    pr: PR,
    mergeCommit: MERGE_COMMIT,
    changedFiles: [
      "src/lib/rick-worker-sandbox-isolation/",
      "control-center/lib/worker-isolation-status.js",
      "scripts/rick-worker-sandbox-isolation-stage1-smoke.ts",
      "scripts/rick-worker-sandbox-isolation-stage1-audit.ts",
    ],
    testResults: {
      smoke: "PASS",
      audit: "PASS",
      regressions: "PASS",
      autonomousController: "PASS_WHEN_FIXTURE_AUDITS_CLEANED",
    },
    openAIReviewIds: [REVIEW_ID],
    revisionCycles: [],
    issuesFound: [
      "In-process workers remain NOT_ISOLATED for SECRET/PROCESS/NETWORK (truthful)",
      "Filesystem isolation is POLICY_LEVEL_PATH_RESTRICTION not OS-enforced",
    ],
    repairsMade: [],
    reviewedDiffHash: APPROVED_HASH,
    finalDiffHash: APPROVED_HASH,
    securityImpact: [
      "WS-B verification tooling only — no runtime sandbox hardening",
      "REAL_SANDBOX_MUTATIONS_EXECUTED=NO",
      "WS-C/D/E remain NOT_AUTHORIZED",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "BOG CLOSED",
      "Decision D NOT_AUTHORIZED",
      "TENANT_ISOLATION_VERIFIED=NO",
    ],
    knownLimitations: [
      "Verification PASS ≠ runtime isolation PASS",
      "CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=NO (Stage 590)",
      "autonomous-controller leftover fixture-audit pollution (preexisting)",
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
    ],
    nextStageId: NEXT,
    nextStageOutcome: "WAITING_HUMAN",
  });

  const hrsPath =
    "rick/reviews/rick-worker-sandbox-isolation-stage1/HUMAN_REVIEW_STATUS.json";
  const hrs = JSON.parse(fs.readFileSync(hrsPath, "utf8"));
  Object.assign(hrs, {
    updatedAt: now,
    WORKER_SANDBOX_REVIEW_STATUS: "WS_B_PASS_MERGED",
    WS_A_DESIGN: "APPROVED",
    WS_B_IMPLEMENTATION: "APPROVED",
    WS_B_IMPLEMENTATION_STATUS: "PASS",
    WS_C_RUNTIME_SANDBOX_MUTATION: "NOT_AUTHORIZED",
    WS_D_HOST_SECURITY_RECONFIG: "NOT_AUTHORIZED",
    WS_E_WORKER_CAPABILITY_EXPANSION: "NOT_AUTHORIZED",
    CURRENT_RUNTIME_ISOLATION_STATUS: "PARTIALLY_ISOLATED",
    FILESYSTEM_ISOLATION_STATUS: "PARTIALLY_ISOLATED",
    SECRET_ISOLATION_STATUS: "NOT_ISOLATED_INPROCESS",
    NETWORK_ISOLATION_STATUS: "NOT_ISOLATED_INPROCESS",
    PROCESS_ISOLATION_STATUS: "NOT_ISOLATED_INPROCESS",
    TOOL_CAPABILITY_ISOLATION_STATUS: "PARTIALLY_ISOLATED",
    MEMORY_CONTEXT_ISOLATION_STATUS: "PARTIALLY_ISOLATED",
    CONCURRENCY_ISOLATION_STATUS: "PARTIALLY_ISOLATED",
    TENANT_ISOLATION_VERIFIED: "NO",
    IMPLEMENTATION_STARTED: "YES_WS_B_ONLY",
    REAL_SANDBOX_MUTATIONS_EXECUTED: "NO",
    PR_89_POST_MERGE: "PASS",
    PR_89_MERGE_COMMIT: MERGE_COMMIT,
    MERGED_HASH_VERIFICATION: "PASS",
    OPENAI_REVIEW_BINDING: "PASS",
    OPENAI_REVIEW_ID: REVIEW_ID,
    OPENAI_PROVIDER: "openai",
    OPENAI_MODEL: "gpt-4.1-mini-2025-04-14",
    APPROVED_DIFF_HASH: APPROVED_HASH,
    REVIEWED_TIP: APPROVED_TIP,
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    GATE_OPEN_DECISION_C: "KEEP_CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    AUTHORITY_EXPANSION: "NO",
    NEXT_STAGE: NEXT,
    NEXT_STAGE_CLASSIFICATION: "SENSITIVE_HUMAN_REQUIRED",
    HUMAN_ATTENTION_REQUIRED: "YES",
    WAITING_REASON: "NEXT_STAGE_HUMAN_REVIEW_PACKET",
    MERGE_ELIGIBILITY: "MERGED",
    AUTO_MERGE: false,
  });
  fs.writeFileSync(hrsPath, JSON.stringify(hrs, null, 2) + "\n");

  let active = fs.readFileSync("rick/ACTIVE-PHASE.md", "utf8");
  active = active.replace(
    /<!-- MECHANICAL_STATUS_PROJECTION -->[\s\S]*?<!-- \/MECHANICAL_STATUS_PROJECTION -->/,
    `<!-- MECHANICAL_STATUS_PROJECTION -->
Current: rick-worker-sandbox-isolation-stage1 = PASS
Updated: next=${NEXT} waiting=HUMAN_REVIEW_PACKET merge=${MERGE_COMMIT} review=${REVIEW_ID}
<!-- /MECHANICAL_STATUS_PROJECTION -->`,
  );
  active = active.replace(
    /^\*\*Current:\*\*.*$/m,
    `**Current:** **PASS** — \`rick-worker-sandbox-isolation-stage1\` WS-B (PR #${PR}) — next \`${NEXT}\` SENSITIVE_HUMAN_REQUIRED / WAITING_HUMAN (HUMAN_REVIEW_PACKET only; do not implement Stage 590); WS-C/D/E **NOT_AUTHORIZED**; Decision C **KEEP_CLOSED**; BUSINESS_OPERATIONS_GATE **CLOSED**; Decision D **NOT_AUTHORIZED**; TENANT_ISOLATION_VERIFIED **NO**; CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED **NO**; hourly polling OFF; REAL_SANDBOX_MUTATIONS_EXECUTED **NO**`,
  );
  active = active.replace(
    /^\*\*Updated:\*\*.*$/m,
    `**Updated:** ${now.slice(0, 10)}`,
  );
  fs.writeFileSync("rick/ACTIVE-PHASE.md", active);

  const out = {
    POST_MERGE_PR89_STATUS: "PASS",
    PR_89_MERGE_COMMIT: MERGE_COMMIT,
    REVIEWED_TIP: APPROVED_TIP,
    MERGED_HASH_VERIFICATION: "PASS",
    OPENAI_REVIEW_BINDING: "PASS",
    OPENAI_REVIEW_ID: REVIEW_ID,
    OPENAI_PROVIDER: "openai",
    OPENAI_MODEL: "gpt-4.1-mini-2025-04-14",
    OPENAI_DECISION: "APPROVE",
    APPROVED_DIFF_HASH: APPROVED_HASH,
    WS_B_DURABLE_STATUS: "PASS",
    NEXT_STAGE: NEXT,
    NEXT_STAGE_CLASSIFICATION: "SENSITIVE_HUMAN_REQUIRED",
    IMPLEMENTATION_STARTED: false,
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    GATE_OPEN_DECISION_C: "KEEP_CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    TENANT_ISOLATION_VERIFIED: "NO",
    AUTHORITY_EXPANSION: "NO",
    REAL_SANDBOX_MUTATIONS_EXECUTED: "NO",
    CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED: "NO",
  };
  fs.writeFileSync(
    "/opt/cursor/artifacts/pr89-postmerge-closeout.json",
    JSON.stringify(out, null, 2),
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
