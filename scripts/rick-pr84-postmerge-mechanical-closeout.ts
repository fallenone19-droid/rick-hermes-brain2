#!/usr/bin/env npx tsx
/**
 * PR #84 post-merge mechanical closeout — registration PASS.
 * Does NOT implement rick-host-perimeter-attestation-stage1.
 * Does NOT open BOG / authorize Decision D.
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

const PR = 84;
const MERGE_COMMIT = "24b6ddbc190f083b5f0112da81ed8f5a36119a55";
const APPROVED_TIP = "8893966a3acb6850dd165394a6ded9bcb0e3faa4";
const APPROVED_BASE = "b939bbf76b83dacdd4b30e621b338ec7536c97a4";
const APPROVED_HASH =
  "f5c847a37879eaa9b350e9f78b59372ed17e4c9e99ba20b87d483b730e9b65fc";
const REVIEW_ID = "sup_1ed01e1f3fade1a5";
const NEXT = "rick-host-perimeter-attestation-stage1";
const STAGE_IDS = [
  "rick-host-perimeter-attestation-stage1",
  "rick-worker-sandbox-isolation-stage1",
  "rick-cloud-local-secure-transport-stage1",
  "rick-monitoring-alerting-foundation-stage1",
  "rick-recovery-validation-stage1",
  "rick-tenant-isolation-verification-stage1",
] as const;

async function main() {
  if (BUSINESS_OPERATIONS_GATE !== true || BUSINESS_OPERATIONS_GATE_STATE !== "CLOSED") {
    throw new Error("BOG must remain CLOSED");
  }

  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const mergeOk = head === MERGE_COMMIT || execSync(
    `git merge-base --is-ancestor ${MERGE_COMMIT} HEAD && echo YES`,
    { encoding: "utf8" },
  ).includes("YES");
  if (!mergeOk) throw new Error(`merge ${MERGE_COMMIT} not in HEAD`);

  execSync(
    `git diff ${APPROVED_BASE}...${APPROVED_TIP} > /tmp/pr84-binding.diff`,
    { shell: "/bin/bash" },
  );
  const diffHash = hashExactDiff(
    fs.readFileSync("/tmp/pr84-binding.diff", "utf8"),
  );
  if (diffHash !== APPROVED_HASH) {
    throw new Error(`HASH mismatch ${diffHash} != ${APPROVED_HASH}`);
  }

  const roadmap = await ensureCanonicalRoadmap();
  let prev = "rick-business-operations-gate-stage1";
  for (let i = 0; i < STAGE_IDS.length; i++) {
    const id = STAGE_IDS[i];
    const s = getStage(roadmap, id);
    if (!s) throw new Error(`missing ${id}`);
    if (s.status !== "PLANNED") throw new Error(`${id} status=${s.status}`);
    if (s.sequence !== 580 + i * 5) throw new Error(`${id} seq`);
    if (JSON.stringify(s.dependsOn) !== JSON.stringify([prev])) {
      throw new Error(`${id} dependsOn`);
    }
    prev = id;
  }

  const now = new Date().toISOString();

  // Durable registration closeout notes on roadmap current
  roadmap.currentStageId = NEXT;
  roadmap.updatedAt = now;
  const bog = getStage(roadmap, "rick-business-operations-gate-stage1")!;
  bog.notes = `${bog.notes || ""} | PR#84 post-merge PASS merge=${MERGE_COMMIT} review=${REVIEW_ID} hash=${APPROVED_HASH} NEXT=${NEXT} WAITING_HUMAN (do not implement).`;
  await saveRoadmap(roadmap);

  const ctrl = await loadControllerState();
  ctrl.phase = "WAITING_HUMAN";
  ctrl.activeStageId = null;
  ctrl.activeRunId = null;
  ctrl.activeBranch = null;
  ctrl.activePr = null;
  ctrl.lastPassStageId = "rick-business-operations-gate-stage1";
  ctrl.nextStageId = NEXT;
  ctrl.lastReviewId = REVIEW_ID;
  ctrl.lastReviewedDiffHash = APPROVED_HASH;
  ctrl.lastDecision = "APPROVE";
  ctrl.interruption = {
    kind: "HUMAN_REQUIRED",
    detail: `PR#84 post-merge PASS. ROADMAP_REGISTRATION_STATUS=PASS. NEXT=${NEXT} SENSITIVE_HUMAN_REQUIRED — HUMAN_REVIEW_PACKET only; do NOT implement; do NOT mutate firewall/network. BOG CLOSED; Decision C KEEP_CLOSED; Decision D NOT_AUTHORIZED.`,
    at: now,
  };
  ctrl.knownLimitations = [
    "ENUM:PR84_POST_MERGE_PASS",
    "ENUM:LIVE_OPS_PREREQUISITES_REGISTERED",
    "ENUM:ROADMAP_REGISTRATION_PASS",
    "ENUM:BOG_CLOSED",
    "ENUM:DECISION_C_KEEP_CLOSED",
    "ENUM:DECISION_D_NOT_AUTHORIZED",
    "ENUM:NEXT_HOST_PERIMETER_WAITING_HUMAN",
    "ENUM:DO_NOT_IMPLEMENT_STAGE_580",
    "ENUM:HOURLY_POLLING_OFF",
    "ENUM:TENANT_ISOLATION_NOT_VERIFIED",
    "ENUM:EXTERNAL_OPS_VERIFICATION_REQUIRED",
  ];
  ctrl.updatedAt = now;
  await saveControllerState(ctrl);

  const cp = (await loadCheckpoint())!;
  await saveCheckpoint({
    ...cp,
    lastStage: "rick-live-ops-prerequisites-registration",
    lastStatus: "PASS",
    nextPlannedStage: NEXT,
    nextApprovedStage: null,
    reviewRequired: true,
    knownBlockers: [
      "ENUM:BOG_CLOSED",
      "ENUM:DECISION_C_KEEP_CLOSED",
      "ENUM:DECISION_D_NOT_AUTHORIZED",
      "ENUM:PR84_POST_MERGE_PASS",
      "ENUM:ROADMAP_REGISTRATION_PASS",
      `ENUM:WAITING_HUMAN:${NEXT}`,
      "ENUM:DO_NOT_IMPLEMENT_STAGE_580",
      "ENUM:TENANT_ISOLATION_NOT_VERIFIED",
      "ENUM:EXTERNAL_OPS_VERIFICATION_REQUIRED",
      "ENUM:HOURLY_POLLING_OFF",
    ],
    updatedAt: now,
    lastCompletedEvidence: {
      stageId: "rick-live-ops-prerequisites-registration",
      status: "PASS",
      mergedPr: PR,
      mergeCommit: MERGE_COMMIT,
      openAIReviewId: REVIEW_ID,
      approvedDiffHash: APPROVED_HASH,
      mergedHashVerification: "PASS",
      openaiReviewBinding: "PASS",
      nextStage: NEXT,
      implementationStarted: false,
      decisionC: "KEEP_CLOSED",
      decisionD: "NOT_AUTHORIZED",
      businessOperationsGate: "CLOSED",
    },
  });

  const regPath =
    "rick/reviews/rick-live-ops-prerequisites/REGISTRATION_STATUS.json";
  const reg = JSON.parse(fs.readFileSync(regPath, "utf8"));
  Object.assign(reg, {
    ROADMAP_REGISTRATION_STATUS: "PASS",
    PR_84_POST_MERGE: "PASS",
    PR_84_MERGE_COMMIT: MERGE_COMMIT,
    MERGED_HASH_VERIFICATION: "PASS",
    OPENAI_REVIEW_BINDING: "PASS",
    OPENAI_REVIEW_ID: REVIEW_ID,
    OPENAI_PROVIDER: "openai",
    OPENAI_MODEL: "gpt-4.1-mini-2025-04-14",
    APPROVED_DIFF_HASH: APPROVED_HASH,
    NEXT_STAGE: NEXT,
    NEXT_STAGE_CLASSIFICATION: "SENSITIVE_HUMAN_REQUIRED",
    IMPLEMENTATION_STARTED: false,
    updatedAt: now,
  });
  fs.writeFileSync(regPath, JSON.stringify(reg, null, 2) + "\n");

  const auditDir = path.join(
    ".hermes/development/audits/rick-live-ops-prerequisites-registration",
  );
  fs.mkdirSync(auditDir, { recursive: true });
  const audit = {
    stageId: "rick-live-ops-prerequisites-registration",
    status: "PASS",
    pr: PR,
    mergeCommit: MERGE_COMMIT,
    openAIReviewId: REVIEW_ID,
    approvedDiffHash: APPROVED_HASH,
    mergedHashVerification: "PASS",
    openaiReviewBinding: "PASS",
    nextStage: NEXT,
    businessOperationsGate: "CLOSED",
    completedAt: now,
  };
  fs.writeFileSync(path.join(auditDir, "AUDIT.json"), JSON.stringify(audit, null, 2) + "\n");
  fs.writeFileSync(
    path.join(auditDir, "AUDIT.md"),
    `# Audit — live-ops prerequisites registration\n\n` +
      `STATUS: **PASS**\n\n` +
      `- PR #${PR} human-merged\n` +
      `- merge: \`${MERGE_COMMIT}\`\n` +
      `- OpenAI: \`${REVIEW_ID}\` APPROVE\n` +
      `- hash: \`${APPROVED_HASH}\` MATCH PASS\n` +
      `- NEXT: \`${NEXT}\` SENSITIVE — WAITING_HUMAN (do not implement)\n` +
      `- BOG: CLOSED · Decision C KEEP_CLOSED · Decision D NOT_AUTHORIZED\n`,
  );

  let active = fs.readFileSync("rick/ACTIVE-PHASE.md", "utf8");
  active = active.replace(
    /<!-- MECHANICAL_STATUS_PROJECTION -->[\s\S]*?<!-- \/MECHANICAL_STATUS_PROJECTION -->/,
    `<!-- MECHANICAL_STATUS_PROJECTION -->
Current: rick-live-ops-prerequisites-registration = PASS
Updated: next=${NEXT} waiting=HUMAN_REVIEW_PACKET merge=${MERGE_COMMIT} review=${REVIEW_ID}
<!-- /MECHANICAL_STATUS_PROJECTION -->`,
  );
  active = active.replace(
    /^\*\*Current:\*\*.*$/m,
    `**Current:** **PASS** — live-ops prerequisites registration (PR #84) — next \`${NEXT}\` SENSITIVE_HUMAN_REQUIRED / WAITING_HUMAN (HUMAN_REVIEW_PACKET only; do not implement); Decision C **KEEP_CLOSED**; BUSINESS_OPERATIONS_GATE **CLOSED**; Decision D **NOT_AUTHORIZED**; hourly polling OFF`,
  );
  active = active.replace(
    /^\*\*Updated:\*\*.*$/m,
    `**Updated:** ${now.slice(0, 10)}`,
  );
  fs.writeFileSync("rick/ACTIVE-PHASE.md", active);

  const out = {
    POST_MERGE_PR84_STATUS: "PASS",
    PR_84_MERGE_COMMIT: MERGE_COMMIT,
    MERGED_HASH_VERIFICATION: "PASS",
    OPENAI_REVIEW_BINDING: "PASS",
    OPENAI_REVIEW_ID: REVIEW_ID,
    APPROVED_DIFF_HASH: APPROVED_HASH,
    ROADMAP_REGISTRATION_STATUS: "PASS",
    NEXT_STAGE: NEXT,
    NEXT_STAGE_CLASSIFICATION: "SENSITIVE_HUMAN_REQUIRED",
    IMPLEMENTATION_STARTED: false,
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    GATE_OPEN_DECISION_C: "KEEP_CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    AUTHORITY_EXPANSION: "NO",
  };
  fs.writeFileSync(
    "/opt/cursor/artifacts/pr84-postmerge-closeout.json",
    JSON.stringify(out, null, 2),
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
