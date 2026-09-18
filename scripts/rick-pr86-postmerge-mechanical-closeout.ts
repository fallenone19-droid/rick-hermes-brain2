#!/usr/bin/env npx tsx
/**
 * PR #86 post-merge mechanical closeout — HP-B PASS.
 * Selects next stage rick-worker-sandbox-isolation-stage1 WAITING_HUMAN.
 * Does NOT implement Stage 585. Does NOT authorize HP-C/D/E. Does NOT open BOG.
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
} from "../src/lib/rick-business-operations-gate";
import { hashExactDiff } from "../src/lib/rick-development-supervisor";

const PR = 86;
const MERGE_COMMIT = "396c3ff90f8ac797e8417d15ad670697458fa2c8";
const APPROVED_TIP = "6908581555f2340c5b0e8ba96397f31cd30b4272";
const APPROVED_BASE = "24b6ddbc190f083b5f0112da81ed8f5a36119a55";
const APPROVED_HASH =
  "a2f8760129125a1a6b817cda147890f85d77146bf0b534c821a86d8213de733f";
const REVIEW_ID = "sup_453dbe3b4b507aea";
const STAGE = "rick-host-perimeter-attestation-stage1";
const NEXT = "rick-worker-sandbox-isolation-stage1";

async function main() {
  if (
    BUSINESS_OPERATIONS_GATE !== true ||
    BUSINESS_OPERATIONS_GATE_STATE !== "CLOSED"
  ) {
    throw new Error("BOG must remain CLOSED");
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

  execSync(
    `git diff ${APPROVED_BASE}...${APPROVED_TIP} > /tmp/pr86-binding.diff`,
    { shell: "/bin/bash" },
  );
  const diffHash = hashExactDiff(
    fs.readFileSync("/tmp/pr86-binding.diff", "utf8"),
  );
  if (diffHash !== APPROVED_HASH) {
    throw new Error(`HASH mismatch ${diffHash} != ${APPROVED_HASH}`);
  }

  if (!fs.existsSync("src/lib/rick-host-perimeter-attestation/index.ts")) {
    throw new Error("HP-B module missing on main");
  }

  const now = new Date().toISOString();
  const roadmap = await ensureCanonicalRoadmap();
  roadmap.currentStageId = NEXT;
  roadmap.updatedAt = now;

  const hp = getStage(roadmap, STAGE);
  if (!hp) throw new Error(`missing ${STAGE}`);
  hp.status = "PASS";
  hp.notes =
    `PASS / COMPLETED — PR #${PR} HP-B read-only attestation; merge=${MERGE_COMMIT}; ` +
    `reviewedTip=${APPROVED_TIP}; review=${REVIEW_ID}; hash=${APPROVED_HASH}; ` +
    `MERGED_HASH_VERIFICATION=PASS; OPENAI_REVIEW_BINDING=PASS; ` +
    `HP_C/D/E NOT_AUTHORIZED; BOG CLOSED; Decision C KEEP_CLOSED; Decision D NOT_AUTHORIZED; ` +
    `REAL_NETWORK_MUTATIONS_EXECUTED=NO; NEXT=${NEXT} WAITING_HUMAN (do not implement).`;

  const next = getStage(roadmap, NEXT);
  if (!next) throw new Error(`missing ${NEXT}`);
  if (next.status !== "PLANNED") {
    throw new Error(`${NEXT} unexpected status=${next.status}`);
  }
  next.notes =
    `${next.notes || ""} | After PR#86 HP-B PASS — WAITING_HUMAN HUMAN_REVIEW_PACKET only; ` +
    `do NOT implement Stage 585; WS-B/C/D/E NOT_AUTHORIZED; BOG CLOSED.`;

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
      `PR#86 post-merge PASS. ${STAGE}=PASS. NEXT=${NEXT} SENSITIVE_HUMAN_REQUIRED — ` +
      `HUMAN_REVIEW_PACKET only; do NOT implement; do NOT mutate host/container isolation. ` +
      `HP-C/D/E NOT_AUTHORIZED. BOG CLOSED; Decision C KEEP_CLOSED; Decision D NOT_AUTHORIZED.`,
    at: now,
  };
  ctrl.knownLimitations = [
    "ENUM:PR86_POST_MERGE_PASS",
    "ENUM:HP_B_DURABLE_PASS",
    "ENUM:HP_A_DESIGN_APPROVED",
    "ENUM:HP_B_IMPLEMENTATION_APPROVED",
    "ENUM:HP_C_NOT_AUTHORIZED",
    "ENUM:HP_D_NOT_AUTHORIZED",
    "ENUM:HP_E_NOT_AUTHORIZED",
    "ENUM:BOG_CLOSED",
    "ENUM:DECISION_C_KEEP_CLOSED",
    "ENUM:DECISION_D_NOT_AUTHORIZED",
    "ENUM:NEXT_WORKER_SANDBOX_WAITING_HUMAN",
    "ENUM:DO_NOT_IMPLEMENT_STAGE_585",
    "ENUM:HOURLY_POLLING_OFF",
    "ENUM:TENANT_ISOLATION_NOT_VERIFIED",
    "ENUM:WINDOWS_LOCAL_HOST_NOT_VERIFIED",
    "ENUM:EXTERNAL_OPS_VERIFICATION_REQUIRED",
    "ENUM:AUTONOMOUS_CONTROLLER_PREEXISTING_FLAKE",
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
      "ENUM:PR86_POST_MERGE_PASS",
      "ENUM:HP_B_DURABLE_PASS",
      "ENUM:HP_C_NOT_AUTHORIZED",
      "ENUM:HP_D_NOT_AUTHORIZED",
      "ENUM:HP_E_NOT_AUTHORIZED",
      `ENUM:WAITING_HUMAN:${NEXT}`,
      "ENUM:DO_NOT_IMPLEMENT_STAGE_585",
      "ENUM:TENANT_ISOLATION_NOT_VERIFIED",
      "ENUM:WINDOWS_LOCAL_HOST_NOT_VERIFIED",
      "ENUM:EXTERNAL_OPS_VERIFICATION_REQUIRED",
      "ENUM:HOURLY_POLLING_OFF",
      "ENUM:AUTONOMOUS_CONTROLLER_PREEXISTING_FLAKE",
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
      hpC: "NOT_AUTHORIZED",
      hpD: "NOT_AUTHORIZED",
      hpE: "NOT_AUTHORIZED",
      realNetworkMutationsExecuted: "NO",
    },
  });

  const hrsPath =
    "rick/reviews/rick-host-perimeter-attestation-stage1/HUMAN_REVIEW_STATUS.json";
  const hrs = JSON.parse(fs.readFileSync(hrsPath, "utf8"));
  Object.assign(hrs, {
    updatedAt: now,
    HOST_PERIMETER_REVIEW_STATUS: "HP_B_PASS_MERGED",
    HP_A_DESIGN: "APPROVED",
    HP_B_IMPLEMENTATION: "APPROVED",
    HP_B_IMPLEMENTATION_STATUS: "PASS",
    HP_C_HOST_FIREWALL_MUTATION: "NOT_AUTHORIZED",
    HP_D_CLOUD_PERIMETER_MUTATION: "NOT_AUTHORIZED",
    HP_E_PUBLIC_REMOTE_EXPOSURE: "NOT_AUTHORIZED",
    PR_86_POST_MERGE: "PASS",
    PR_86_MERGE_COMMIT: MERGE_COMMIT,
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
    REAL_NETWORK_MUTATIONS_EXECUTED: "NO",
    NEXT_STAGE: NEXT,
    NEXT_STAGE_CLASSIFICATION: "SENSITIVE_HUMAN_REQUIRED",
    HUMAN_ATTENTION_REQUIRED: "YES",
    WAITING_REASON: "NEXT_STAGE_HUMAN_REVIEW_PACKET",
    MERGE_ELIGIBILITY: "MERGED",
    AUTO_MERGE: false,
  });
  fs.writeFileSync(hrsPath, JSON.stringify(hrs, null, 2) + "\n");

  const auditDir = path.join(
    ".hermes/development/audits/rick-host-perimeter-attestation-stage1",
  );
  fs.mkdirSync(auditDir, { recursive: true });
  const audit = {
    stageId: STAGE,
    status: "PASS",
    pr: PR,
    mergeCommit: MERGE_COMMIT,
    reviewedTip: APPROVED_TIP,
    openAIReviewId: REVIEW_ID,
    openAIProvider: "openai",
    openAIModel: "gpt-4.1-mini-2025-04-14",
    openAIDecision: "APPROVE",
    approvedDiffHash: APPROVED_HASH,
    mergedHashVerification: "PASS",
    openaiReviewBinding: "PASS",
    nextStage: NEXT,
    businessOperationsGate: "CLOSED",
    gateOpenDecisionC: "KEEP_CLOSED",
    liveAuthorityDecisionD: "NOT_AUTHORIZED",
    hpC: "NOT_AUTHORIZED",
    hpD: "NOT_AUTHORIZED",
    hpE: "NOT_AUTHORIZED",
    authorityExpansion: "NO",
    realNetworkMutationsExecuted: "NO",
    autonomousController: "FAIL_PREEXISTING_UNRELATED",
    completedAt: now,
  };
  fs.writeFileSync(
    path.join(auditDir, "AUDIT.json"),
    JSON.stringify(audit, null, 2) + "\n",
  );
  fs.writeFileSync(
    path.join(auditDir, "AUDIT.md"),
    `# Audit — rick-host-perimeter-attestation-stage1 (HP-B)\n\n` +
      `STATUS: **PASS**\n\n` +
      `- PR #${PR} human-merged\n` +
      `- merge: \`${MERGE_COMMIT}\`\n` +
      `- reviewed tip: \`${APPROVED_TIP}\`\n` +
      `- OpenAI: \`${REVIEW_ID}\` APPROVE (openai / gpt-4.1-mini-2025-04-14)\n` +
      `- hash: \`${APPROVED_HASH}\` MATCH PASS\n` +
      `- HP-C/D/E: NOT_AUTHORIZED\n` +
      `- BOG: CLOSED · Decision C KEEP_CLOSED · Decision D NOT_AUTHORIZED\n` +
      `- REAL_NETWORK_MUTATIONS_EXECUTED: NO\n` +
      `- NEXT: \`${NEXT}\` SENSITIVE — WAITING_HUMAN (do not implement)\n` +
      `- autonomous-controller: FAIL preexisting unrelated (same audit → no duplicate)\n`,
  );

  let active = fs.readFileSync("rick/ACTIVE-PHASE.md", "utf8");
  active = active.replace(
    /<!-- MECHANICAL_STATUS_PROJECTION -->[\s\S]*?<!-- \/MECHANICAL_STATUS_PROJECTION -->/,
    `<!-- MECHANICAL_STATUS_PROJECTION -->
Current: rick-host-perimeter-attestation-stage1 = PASS
Updated: next=${NEXT} waiting=HUMAN_REVIEW_PACKET merge=${MERGE_COMMIT} review=${REVIEW_ID}
<!-- /MECHANICAL_STATUS_PROJECTION -->`,
  );
  active = active.replace(
    /^\*\*Current:\*\*.*$/m,
    `**Current:** **PASS** — \`rick-host-perimeter-attestation-stage1\` HP-B (PR #${PR}) — next \`${NEXT}\` SENSITIVE_HUMAN_REQUIRED / WAITING_HUMAN (HUMAN_REVIEW_PACKET only; do not implement); HP-C/D/E **NOT_AUTHORIZED**; Decision C **KEEP_CLOSED**; BUSINESS_OPERATIONS_GATE **CLOSED**; Decision D **NOT_AUTHORIZED**; hourly polling OFF; REAL_NETWORK_MUTATIONS_EXECUTED **NO**`,
  );
  active = active.replace(
    /^\*\*Updated:\*\*.*$/m,
    `**Updated:** ${now.slice(0, 10)}`,
  );
  fs.writeFileSync("rick/ACTIVE-PHASE.md", active);

  const out = {
    POST_MERGE_PR86_STATUS: "PASS",
    PR_86_MERGE_COMMIT: MERGE_COMMIT,
    REVIEWED_TIP: APPROVED_TIP,
    MERGED_HASH_VERIFICATION: "PASS",
    OPENAI_REVIEW_BINDING: "PASS",
    OPENAI_REVIEW_ID: REVIEW_ID,
    OPENAI_PROVIDER: "openai",
    OPENAI_MODEL: "gpt-4.1-mini-2025-04-14",
    OPENAI_DECISION: "APPROVE",
    APPROVED_DIFF_HASH: APPROVED_HASH,
    HP_B_DURABLE_STATUS: "PASS",
    NEXT_STAGE: NEXT,
    NEXT_STAGE_CLASSIFICATION: "SENSITIVE_HUMAN_REQUIRED",
    IMPLEMENTATION_STARTED: false,
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    GATE_OPEN_DECISION_C: "KEEP_CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    AUTHORITY_EXPANSION: "NO",
    REAL_NETWORK_MUTATIONS_EXECUTED: "NO",
  };
  fs.writeFileSync(
    "/opt/cursor/artifacts/pr86-postmerge-closeout.json",
    JSON.stringify(out, null, 2),
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
