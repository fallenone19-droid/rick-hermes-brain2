#!/usr/bin/env npx tsx
/**
 * Register rick-approval-gate-ordering-stage1 as SENSITIVE_HUMAN_REQUIRED.
 * Registration + WAITING_HUMAN only. Does NOT implement. Does NOT alter approval policy.
 */
import fs from "node:fs";
import path from "node:path";
import {
  ensureCanonicalRoadmap,
  getStage,
} from "../src/lib/rick-dev-orchestrator/roadmap";
import {
  loadCheckpoint,
  saveCheckpoint,
  saveRoadmap,
  saveStageSpec,
} from "../src/lib/rick-dev-orchestrator/persistence";
import { createDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";
import {
  classifyStandingAuthority,
  loadControllerState,
  saveControllerState,
  interruptForHuman,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import type { RoadmapStage } from "../src/lib/rick-dev-orchestrator/contracts";

const STAGE_ID = "rick-approval-gate-ordering-stage1";
const SEQUENCE = 510;

async function main() {
  if (BUSINESS_OPERATIONS_GATE !== true) {
    throw new Error("BUSINESS_OPERATIONS_GATE must remain CLOSED");
  }

  const roadmap = await ensureCanonicalRoadmap();
  const ip = getStage(roadmap, "rick-instruction-precedence-stage1");
  if (!ip || String(ip.status) !== "PASS") {
    throw new Error(
      `Prerequisite rick-instruction-precedence-stage1 must be PASS (got ${ip?.status})`,
    );
  }

  const existing = getStage(roadmap, STAGE_ID);
  if (existing && String(existing.status) === "PASS") {
    throw new Error(`${STAGE_ID} already PASS — refuse duplicate registration`);
  }

  const stage: RoadmapStage = {
    id: STAGE_ID,
    name: "Rick Approval Gate Ordering & Authorization Semantics — Stage 1",
    lane: "development",
    status: "PLANNED",
    sequence: SEQUENCE,
    dependsOn: ["rick-instruction-precedence-stage1"],
    humanGate: true,
    autoApprovalEligible: false,
    autoMergeEligible: false,
    allowedAutoContinue: false,
    hardwareGate: false,
    externalSetupGate: false,
    moneyGate: false,
    requiresHumanReview: true,
    automatedReviewAllowed: true,
    reviewAfter: true,
    smokeCommands: ["npm run smoke:rick-approval-gate-ordering-stage1"],
    auditCommands: ["npm run audit:rick-approval-gate-ordering-stage1"],
    regressionCommands: [
      "npm run smoke:autonomy-enforcement",
      "npm run security:regression",
      "npm run smoke:rick-instruction-precedence-stage1",
    ],
    stopConditions: [],
    stageSpecRef: `stages/${STAGE_ID}.json`,
    notes:
      "PLANNED HUMAN_REQUIRED — approval/authorization semantics ordering. SENSITIVE. Do NOT auto-start. Do NOT implement until Michael APPROVES. Do NOT auto-merge. BUSINESS_OPERATIONS_GATE stays CLOSED. No authority expansion.",
  };

  const spec = {
    id: STAGE_ID,
    name: stage.name,
    lane: "development",
    goal:
      "Make approval and authorization processing deterministic, ordered, non-replayable, auditable, and compatible with Instruction Precedence — without expanding Rick's authority.",
    requirements: [
      "humanGate=true",
      "autoApprovalEligible=false",
      "autoMergeEligible=false",
      "allowedAutoContinue=false",
      "SENSITIVE_HUMAN_REQUIRED — do not classify as ordinary",
      "Do not auto-start implementation",
      "Do not auto-merge",
      "Clarify what requires approval, who may approve, binding, consume, expiry, stale invalidation, conflicts",
      "Compatible with Instruction Precedence (precedence does not manufacture approval)",
      "Preserve BUSINESS_OPERATIONS_GATE, standing-authority fail-closed, merge/mutation/action-verification, L3/L4",
      "No authority expansion",
    ],
    deliverables: [
      "Human review packet before any policy change",
      "Deterministic approval-gate ordering module (future implementation only)",
      "Fixtures + smoke/audit for binding/consume/stale/conflict regressions (future)",
    ],
    forbiddenWork: [
      "auto-start this stage",
      "auto-approve this stage",
      "auto-merge this stage",
      "open BUSINESS_OPERATIONS_GATE",
      "expand standing authority",
      "weaken security/approval/merge protections",
      "change Charter L3/L4 lists",
      "enable money/publishing/deployment",
      "credential or customer-data boundary changes",
      "implement during registration-only run",
    ],
    smokeCommands: ["npm run smoke:rick-approval-gate-ordering-stage1"],
    auditCommands: ["npm run audit:rick-approval-gate-ordering-stage1"],
    regressionCommands: [
      "npm run smoke:autonomy-enforcement",
      "npm run security:regression",
      "npm run smoke:rick-instruction-precedence-stage1",
    ],
    expectedReportFields: [
      "APPROVAL GATE ORDERING STAGE 1: NOT STARTED / PASS/FAIL",
      "CLASSIFICATION: SENSITIVE_HUMAN_REQUIRED",
      "AUTHORITY EXPANSION: NO",
      "BUSINESS_OPERATIONS_GATE: UNCHANGED CLOSED",
      "AUTO START: NO",
    ],
    scoreAreas: ["Automation"],
    stopCondition:
      "WAITING_HUMAN — Michael must approve human review packet before any implementation",
    automatedReviewAllowed: true,
    requiresHumanReview: true,
    scopeAllowPrefixes: [
      "src/lib/rick-approval-gate-ordering/",
      "scripts/rick-approval-gate-ordering-stage1",
      ".hermes/development/stages/rick-approval-gate-ordering-stage1.json",
      "package.json",
      "rick/ACTIVE-PHASE.md",
      "control-center/",
    ],
    scopeDenyPrefixes: [
      "src/lib/rick-development-supervisor/standing-authority.ts",
      "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
      "src/lib/rick-dev-orchestrator/merge-policy.ts",
      "src/lib/rick-cyber/policy.ts",
      "src/lib/rick-self-coding/types.ts",
      "rick/CHARTER.md",
    ],
  };

  if (existing) {
    Object.assign(existing, stage);
  } else {
    roadmap.stages.push(stage);
  }
  await saveStageSpec(spec as any);

  const decision = classifyStandingAuthority({
    stage: getStage(roadmap, STAGE_ID)!,
    stageSpec: spec as any,
  });
  if (decision.class !== "SENSITIVE_HUMAN_REQUIRED") {
    throw new Error(
      `Expected SENSITIVE_HUMAN_REQUIRED got ${decision.class} blockers=${decision.blockers.join(";")}`,
    );
  }
  // Belt-and-suspenders: keep flags false even if classifier ever drifts
  const staged = getStage(roadmap, STAGE_ID)!;
  staged.humanGate = true;
  staged.autoApprovalEligible = false;
  staged.autoMergeEligible = false;
  staged.allowedAutoContinue = false;

  roadmap.stages.sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
  roadmap.updatedAt = new Date().toISOString();
  await saveRoadmap(roadmap);

  const notifier = createDiscordNotifier();
  await interruptForHuman({
    kind: "HUMAN_REQUIRED",
    stageId: STAGE_ID,
    detail:
      "Next stage rick-approval-gate-ordering-stage1 is SENSITIVE_HUMAN_REQUIRED: humanGate=true; autoApproval/autoMerge/allowedAutoContinue=false. Human review packet prepared. Do not implement until Michael APPROVES.",
    whatStopped: "Sensitive / human-gated next stage registered",
    notifier,
  });

  let ctrl = await loadControllerState();
  ctrl.phase = "WAITING_HUMAN";
  ctrl.activeStageId = null;
  ctrl.activeRunId = null;
  ctrl.activeBranch = null;
  ctrl.activePr = null;
  ctrl.lastPassStageId = "rick-instruction-precedence-stage1";
  ctrl.nextStageId = STAGE_ID;
  ctrl.interruption = {
    kind: "HUMAN_REQUIRED",
    detail:
      "Next stage rick-approval-gate-ordering-stage1 is SENSITIVE_HUMAN_REQUIRED: humanGate=true without explicit auto-eligibility flags",
    at: new Date().toISOString(),
  };
  ctrl.knownLimitations = [
    "Hourly polling remains OFF",
    "rick-instruction-precedence-stage1 PASS on main (PR #56)",
    `${STAGE_ID} registered PLANNED — WAITING_HUMAN; do not auto-start; do not implement until Michael APPROVES human review packet`,
  ];
  await saveControllerState(ctrl);
  ctrl = await loadControllerState();

  const cp = (await loadCheckpoint())!;
  await saveCheckpoint({
    ...cp,
    lastStage: "rick-instruction-precedence-stage1",
    lastStatus: "PASS",
    nextPlannedStage: STAGE_ID,
    nextApprovedStage: null,
    reviewRequired: true,
    knownBlockers: [
      ...(cp.knownBlockers || []).filter(
        (b) =>
          !String(b).includes("instruction-precedence") &&
          !String(b).includes("approval-gate-ordering"),
      ),
      `${STAGE_ID}: WAITING_HUMAN — do not auto-start; human review packet pending Michael APPROVE`,
    ],
    updatedAt: new Date().toISOString(),
  });

  const ap = "rick/ACTIVE-PHASE.md";
  let active = fs.readFileSync(ap, "utf8");
  active = active.replace(
    /^\*\*Current:\*\*.*$/m,
    `**Current:** **WAITING_HUMAN** — next \`${STAGE_ID}\` registered (SENSITIVE; human review packet only; do not implement); hourly polling OFF`,
  );
  fs.writeFileSync(ap, active);

  const out = {
    ROADMAP_REGISTRATION_STATUS: "PASS",
    STAGE_ID,
    CLASSIFICATION: decision.class,
    HUMAN_GATE: true,
    AUTO_APPROVAL_ELIGIBLE: false,
    AUTO_MERGE_ELIGIBLE: false,
    ALLOWED_AUTO_CONTINUE: false,
    CONTROLLER_STATUS: ctrl.phase,
    NEXT_STAGE_ID: ctrl.nextStageId,
    HUMAN_ATTENTION_REQUIRED: ctrl.phase === "WAITING_HUMAN",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
    IMPLEMENTATION_STARTED: false,
    classifier: decision,
  };
  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
  fs.writeFileSync(
    "/opt/cursor/artifacts/approval_gate_ordering_registration.json",
    JSON.stringify(out, null, 2),
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
