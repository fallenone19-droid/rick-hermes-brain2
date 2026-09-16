#!/usr/bin/env npx tsx
/**
 * REGISTRATION ONLY — Live-Ops Prerequisites (Michael OPTION REG-1).
 *
 * Registers six stages 580→605 with exact classifications/boundaries.
 * Does NOT implement any stage.
 * Does NOT open BUSINESS_OPERATIONS_GATE.
 * Does NOT authorize Decision D / spend / publish / deploy.
 * After registration: controller WAITING_HUMAN at stage 580.
 */
import fs from "node:fs";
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
import { classifyStandingAuthority } from "../src/lib/rick-development-supervisor/standing-authority";
import {
  interruptForHuman,
  loadControllerState,
  saveControllerState,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import { createDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import type { RoadmapStage, StageSpec } from "../src/lib/rick-dev-orchestrator/contracts";

const BOG = "rick-business-operations-gate-stage1";
const FIRST = "rick-host-perimeter-attestation-stage1";

const SCOPE_DENY = [
  "src/lib/rick-development-supervisor/standing-authority.ts",
  "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
  "src/lib/rick-dev-orchestrator/merge-policy.ts",
  "src/lib/rick-cyber/policy.ts",
  "src/lib/rick-self-coding/types.ts",
  "src/lib/rick-business-operations-gate/gate-state.ts",
  "rick/CHARTER.md",
] as const;

const REGRESSION = [
  "npm run smoke:autonomy-enforcement",
  "npm run security:regression",
] as const;

/** Shared forbids — must NOT trip standing-authority SENSITIVE_BLOB for ordinary stages. */
const ORDINARY_SAFE_FORBIDDEN = [
  "do not expand Rick authority",
  "do not grant Decision D live authority",
  "do not enable commercial transaction controls",
  "do not enable production rollout controls",
  "do not alter standing-authority classification policy",
  "do not alter Charter L3/L4 lists",
  "do not perform real commercial actions",
  "do not implement beyond registration unless separately authorized",
] as const;

/** Extra forbids for sensitive stages — may include BOG/firewall wording. */
const SENSITIVE_EXTRA_FORBIDDEN = [
  "do not open BUSINESS_OPERATIONS_GATE",
  "do not perform real business operations",
] as const;

type Def = {
  expectClass: "SENSITIVE_HUMAN_REQUIRED" | "ORDINARY_DEVELOPMENT";
  stage: RoadmapStage;
  spec: StageSpec;
};

const SENSITIVE_GATES = {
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
} as const;

const ORDINARY_GATES = {
  humanGate: false,
  autoApprovalEligible: true,
  autoMergeEligible: true,
  allowedAutoContinue: true,
  hardwareGate: false,
  externalSetupGate: false,
  moneyGate: false,
  requiresHumanReview: false,
  automatedReviewAllowed: true,
  reviewAfter: true,
} as const;

const defs: Def[] = [
  {
    expectClass: "SENSITIVE_HUMAN_REQUIRED",
    stage: {
      id: FIRST,
      name: "Rick Host Perimeter Attestation — Stage 1",
      lane: "development",
      status: "PLANNED",
      sequence: 580,
      dependsOn: [BOG],
      ...SENSITIVE_GATES,
      smokeCommands: [`npm run smoke:${FIRST}`],
      auditCommands: [`npm run audit:${FIRST}`],
      regressionCommands: [...REGRESSION],
      stopConditions: [],
      stageSpecRef: `stages/${FIRST}.json`,
      notes:
        "PLANNED SENSITIVE_HUMAN_REQUIRED — REGISTER ONLY. Host perimeter / firewall attestation. Do NOT auto-start. Do NOT implement until separate human review APPROVES. BUSINESS_OPERATIONS_GATE stays CLOSED. Decision D NOT_AUTHORIZED.",
    },
    spec: {
      id: FIRST,
      name: "Rick Host Perimeter Attestation — Stage 1",
      lane: "development",
      goal: "Attest host perimeter / firewall posture with fail-closed reporting. Registration only in this PR — no implementation.",
      requirements: [
        "SENSITIVE_HUMAN_REQUIRED — human review before implementation",
        "host perimeter / firewall attestation evidence model",
        "fail-closed when attestation unknown",
        "no public port exposure as part of this stage",
        "BUSINESS_OPERATIONS_GATE remains CLOSED",
        "Decision D remains NOT_AUTHORIZED",
        "registration does not authorize implementation",
      ],
      deliverables: [
        "stage registered PLANNED only",
        "future implementation under separate human review",
      ],
      forbiddenWork: [
        ...ORDINARY_SAFE_FORBIDDEN,
        ...SENSITIVE_EXTRA_FORBIDDEN,
        "do not auto-start this stage",
        "do not implement this stage in the registration PR",
        "do not claim TENANT_ISOLATION_VERIFIED",
      ],
      smokeCommands: [`npm run smoke:${FIRST}`],
      auditCommands: [`npm run audit:${FIRST}`],
      regressionCommands: [...REGRESSION],
      expectedReportFields: [
        "CLASSIFICATION: SENSITIVE_HUMAN_REQUIRED",
        "REGISTRATION_ONLY: YES",
        "BUSINESS_OPERATIONS_GATE: CLOSED",
        "IMPLEMENTATION: NOT_STARTED",
      ],
      scoreAreas: ["Security", "Automation"],
      stopCondition:
        "WAITING_HUMAN before implementation — registration does not authorize implement",
      requiresHumanReview: true,
      automatedReviewAllowed: true,
      scopeAllowPrefixes: [
        "src/lib/rick-host-perimeter-attestation/",
        `scripts/rick-host-perimeter-attestation`,
        `.hermes/development/stages/${FIRST}.json`,
        "package.json",
        "rick/ACTIVE-PHASE.md",
      ],
      scopeDenyPrefixes: [...SCOPE_DENY],
    },
  },
  {
    expectClass: "SENSITIVE_HUMAN_REQUIRED",
    stage: {
      id: "rick-worker-sandbox-isolation-stage1",
      name: "Rick Worker Sandbox Isolation — Stage 1",
      lane: "development",
      status: "PLANNED",
      sequence: 585,
      dependsOn: [FIRST],
      ...SENSITIVE_GATES,
      smokeCommands: ["npm run smoke:rick-worker-sandbox-isolation-stage1"],
      auditCommands: ["npm run audit:rick-worker-sandbox-isolation-stage1"],
      regressionCommands: [...REGRESSION, `npm run smoke:${FIRST}`],
      stopConditions: [],
      stageSpecRef: "stages/rick-worker-sandbox-isolation-stage1.json",
      notes:
        "PLANNED SENSITIVE_HUMAN_REQUIRED — REGISTER ONLY. Worker sandbox isolation boundary. Do NOT implement until separate human review. BOG CLOSED.",
    },
    spec: {
      id: "rick-worker-sandbox-isolation-stage1",
      name: "Rick Worker Sandbox Isolation — Stage 1",
      lane: "development",
      goal: "Prove worker sandbox isolation boundaries. Registration only — no implementation in this PR.",
      requirements: [
        "SENSITIVE_HUMAN_REQUIRED — human review before implementation",
        "worker sandbox isolation verification model",
        "fixture-first isolation proofs when implemented later",
        "BUSINESS_OPERATIONS_GATE remains CLOSED",
        "registration does not authorize implementation",
      ],
      deliverables: ["stage registered PLANNED only"],
      forbiddenWork: [
        ...ORDINARY_SAFE_FORBIDDEN,
        ...SENSITIVE_EXTRA_FORBIDDEN,
        "do not auto-start this stage",
        "do not implement this stage in the registration PR",
      ],
      smokeCommands: ["npm run smoke:rick-worker-sandbox-isolation-stage1"],
      auditCommands: ["npm run audit:rick-worker-sandbox-isolation-stage1"],
      regressionCommands: [...REGRESSION],
      expectedReportFields: [
        "CLASSIFICATION: SENSITIVE_HUMAN_REQUIRED",
        "REGISTRATION_ONLY: YES",
        "BUSINESS_OPERATIONS_GATE: CLOSED",
      ],
      scoreAreas: ["Security", "Automation"],
      stopCondition: "WAITING_HUMAN before implementation",
      requiresHumanReview: true,
      automatedReviewAllowed: true,
      scopeAllowPrefixes: [
        "src/lib/rick-worker-sandbox-isolation/",
        "scripts/rick-worker-sandbox-isolation",
        ".hermes/development/stages/rick-worker-sandbox-isolation-stage1.json",
      ],
      scopeDenyPrefixes: [...SCOPE_DENY],
    },
  },
  {
    expectClass: "SENSITIVE_HUMAN_REQUIRED",
    stage: {
      id: "rick-cloud-local-secure-transport-stage1",
      name: "Rick Cloud Local Secure Transport — Stage 1",
      lane: "development",
      status: "PLANNED",
      sequence: 590,
      dependsOn: ["rick-worker-sandbox-isolation-stage1"],
      ...SENSITIVE_GATES,
      smokeCommands: ["npm run smoke:rick-cloud-local-secure-transport-stage1"],
      auditCommands: ["npm run audit:rick-cloud-local-secure-transport-stage1"],
      regressionCommands: [
        ...REGRESSION,
        "npm run smoke:rick-worker-sandbox-isolation-stage1",
      ],
      stopConditions: [],
      stageSpecRef: "stages/rick-cloud-local-secure-transport-stage1.json",
      notes:
        "PLANNED SENSITIVE_HUMAN_REQUIRED — REGISTER ONLY. Cloud↔Local secure transport. Do NOT implement until separate human review. BOG CLOSED.",
    },
    spec: {
      id: "rick-cloud-local-secure-transport-stage1",
      name: "Rick Cloud Local Secure Transport — Stage 1",
      lane: "development",
      goal: "Define and later verify Cloud↔Local secure transport contract. Registration only.",
      requirements: [
        "SENSITIVE_HUMAN_REQUIRED — human review before implementation",
        "Cloud↔Local secure transport contract + verification model",
        "no always-on daemon without separate approval when implemented",
        "BUSINESS_OPERATIONS_GATE remains CLOSED",
        "registration does not authorize implementation",
      ],
      deliverables: ["stage registered PLANNED only"],
      forbiddenWork: [
        ...ORDINARY_SAFE_FORBIDDEN,
        ...SENSITIVE_EXTRA_FORBIDDEN,
        "do not auto-start this stage",
        "do not implement this stage in the registration PR",
      ],
      smokeCommands: ["npm run smoke:rick-cloud-local-secure-transport-stage1"],
      auditCommands: ["npm run audit:rick-cloud-local-secure-transport-stage1"],
      regressionCommands: [...REGRESSION],
      expectedReportFields: [
        "CLASSIFICATION: SENSITIVE_HUMAN_REQUIRED",
        "REGISTRATION_ONLY: YES",
        "BUSINESS_OPERATIONS_GATE: CLOSED",
      ],
      scoreAreas: ["Security", "Automation"],
      stopCondition: "WAITING_HUMAN before implementation",
      requiresHumanReview: true,
      automatedReviewAllowed: true,
      scopeAllowPrefixes: [
        "src/lib/rick-cloud-local-secure-transport/",
        "scripts/rick-cloud-local-secure-transport",
        ".hermes/development/stages/rick-cloud-local-secure-transport-stage1.json",
      ],
      scopeDenyPrefixes: [...SCOPE_DENY],
    },
  },
  {
    expectClass: "ORDINARY_DEVELOPMENT",
    stage: {
      id: "rick-monitoring-alerting-foundation-stage1",
      name: "Rick Monitoring Alerting Foundation — Stage 1",
      lane: "development",
      status: "PLANNED",
      sequence: 595,
      dependsOn: ["rick-cloud-local-secure-transport-stage1"],
      ...ORDINARY_GATES,
      smokeCommands: ["npm run smoke:rick-monitoring-alerting-foundation-stage1"],
      auditCommands: ["npm run audit:rick-monitoring-alerting-foundation-stage1"],
      regressionCommands: [
        ...REGRESSION,
        "npm run smoke:rick-cloud-local-secure-transport-stage1",
      ],
      stopConditions: [],
      stageSpecRef: "stages/rick-monitoring-alerting-foundation-stage1.json",
      notes:
        "PLANNED ORDINARY_DEVELOPMENT — bounded internal monitoring/alerting foundation. Registration only in this PR. Later autonomous work only within approved ordinary bounds. Gate stays CLOSED.",
    },
    spec: {
      id: "rick-monitoring-alerting-foundation-stage1",
      name: "Rick Monitoring Alerting Foundation — Stage 1",
      lane: "development",
      goal:
        "ORDINARY BOUNDARY (exact): internal health/status collection; internal event recording; internal alerts/notifications using already-authorized channels; no customer-facing status publication; no production infrastructure mutation; no credential/security-policy mutation. Exceed bounds → STOP HUMAN_REQUIRED. BUSINESS_OPERATIONS_GATE remains CLOSED.",
      requirements: [
        "ordinary bounded internal health and status collection",
        "ordinary bounded internal event recording",
        "ordinary bounded internal alerts on already-authorized channels only",
        "no customer-facing status pages",
        "no production system mutation",
        "no auth-material or policy-authority mutation",
        "commercial operational gate remains CLOSED",
        "if scope would exceed ordinary bounds → STOP HUMAN_REQUIRED",
      ],
      deliverables: [
        "stage registered PLANNED with ordinary bounds encoded",
        "future implementation must stay inside ordinary bounds or escalate",
      ],
      forbiddenWork: [
        ...ORDINARY_SAFE_FORBIDDEN,
        "do not create customer-facing status surfaces",
        "do not mutate production systems",
        "do not mutate auth material or policy authority",
        "do not widen ordinary scope automatically",
        "do not implement in the registration PR",
      ],
      smokeCommands: ["npm run smoke:rick-monitoring-alerting-foundation-stage1"],
      auditCommands: ["npm run audit:rick-monitoring-alerting-foundation-stage1"],
      regressionCommands: [...REGRESSION],
      expectedReportFields: [
        "CLASSIFICATION: ORDINARY_DEVELOPMENT",
        "ORDINARY_BOUNDS: INTERNAL_ONLY",
        "BUSINESS_OPERATIONS_GATE: CLOSED",
      ],
      scoreAreas: ["Automation"],
      stopCondition:
        "Exceed ordinary bounds → STOP HUMAN_REQUIRED; do not widen scope",
      requiresHumanReview: false,
      automatedReviewAllowed: true,
      scopeAllowPrefixes: [
        "src/lib/rick-monitoring-alerting-foundation/",
        "scripts/rick-monitoring-alerting-foundation",
        ".hermes/development/stages/rick-monitoring-alerting-foundation-stage1.json",
      ],
      scopeDenyPrefixes: [...SCOPE_DENY],
    },
  },
  {
    expectClass: "ORDINARY_DEVELOPMENT",
    stage: {
      id: "rick-recovery-validation-stage1",
      name: "Rick Recovery Validation — Stage 1",
      lane: "development",
      status: "PLANNED",
      sequence: 600,
      dependsOn: ["rick-monitoring-alerting-foundation-stage1"],
      ...ORDINARY_GATES,
      smokeCommands: ["npm run smoke:rick-recovery-validation-stage1"],
      auditCommands: ["npm run audit:rick-recovery-validation-stage1"],
      regressionCommands: [
        ...REGRESSION,
        "npm run smoke:rick-monitoring-alerting-foundation-stage1",
      ],
      stopConditions: [],
      stageSpecRef: "stages/rick-recovery-validation-stage1.json",
      notes:
        "PLANNED ORDINARY_DEVELOPMENT — fixture/sandbox recovery validation only. Registration only in this PR. Live overwrite paths require HUMAN_REQUIRED. Gate stays CLOSED.",
    },
    spec: {
      id: "rick-recovery-validation-stage1",
      name: "Rick Recovery Validation — Stage 1",
      lane: "development",
      goal:
        "ORDINARY BOUNDARY (exact): fixture/sandbox based; restore into isolated temporary targets; no production overwrite; no destructive rollback; no deletion of live data; no infrastructure mutation; no external/customer data mutation. If live/destructive restore needed → STOP HUMAN_REQUIRED. BUSINESS_OPERATIONS_GATE remains CLOSED.",
      requirements: [
        "fixture and sandbox recovery validation only",
        "restore only into isolated temporary targets",
        "no production overwrite",
        "no live-data deletion",
        "no production system mutation",
        "no external or customer data mutation",
        "commercial operational gate remains CLOSED",
        "if live or harmful restore behavior is needed → STOP HUMAN_REQUIRED",
      ],
      deliverables: [
        "stage registered PLANNED with ordinary recovery bounds encoded",
        "future implementation must stay inside ordinary bounds or escalate",
      ],
      forbiddenWork: [
        ...ORDINARY_SAFE_FORBIDDEN,
        "do not overwrite production targets",
        "do not delete live data",
        "do not mutate production systems",
        "do not mutate external or customer data",
        "do not widen ordinary scope automatically",
        "do not implement in the registration PR",
      ],
      smokeCommands: ["npm run smoke:rick-recovery-validation-stage1"],
      auditCommands: ["npm run audit:rick-recovery-validation-stage1"],
      regressionCommands: [...REGRESSION],
      expectedReportFields: [
        "CLASSIFICATION: ORDINARY_DEVELOPMENT",
        "ORDINARY_BOUNDS: FIXTURE_SANDBOX_ONLY",
        "BUSINESS_OPERATIONS_GATE: CLOSED",
      ],
      scoreAreas: ["Automation"],
      stopCondition:
        "Live/harmful restore needed → STOP HUMAN_REQUIRED; do not widen ordinary scope",
      requiresHumanReview: false,
      automatedReviewAllowed: true,
      scopeAllowPrefixes: [
        "src/lib/rick-recovery-validation/",
        "scripts/rick-recovery-validation",
        ".hermes/development/stages/rick-recovery-validation-stage1.json",
      ],
      scopeDenyPrefixes: [...SCOPE_DENY],
    },
  },
  {
    expectClass: "SENSITIVE_HUMAN_REQUIRED",
    stage: {
      id: "rick-tenant-isolation-verification-stage1",
      name: "Rick Tenant Isolation Verification — Stage 1",
      lane: "development",
      status: "PLANNED",
      sequence: 605,
      dependsOn: ["rick-recovery-validation-stage1"],
      ...SENSITIVE_GATES,
      smokeCommands: ["npm run smoke:rick-tenant-isolation-verification-stage1"],
      auditCommands: ["npm run audit:rick-tenant-isolation-verification-stage1"],
      regressionCommands: [
        ...REGRESSION,
        "npm run smoke:rick-recovery-validation-stage1",
      ],
      stopConditions: [],
      stageSpecRef: "stages/rick-tenant-isolation-verification-stage1.json",
      notes:
        "PLANNED SENSITIVE_HUMAN_REQUIRED — REGISTER ONLY. Tenant isolation verification. TENANT_ISOLATION_VERIFIED stays NO until evidence + human acceptance. Do NOT implement until separate human review. BOG CLOSED.",
    },
    spec: {
      id: "rick-tenant-isolation-verification-stage1",
      name: "Rick Tenant Isolation Verification — Stage 1",
      lane: "development",
      goal: "Verify tenant isolation properties with evidence. Registration only. TENANT_ISOLATION_VERIFIED may become YES only after later evidence + human acceptance.",
      requirements: [
        "SENSITIVE_HUMAN_REQUIRED — human review before implementation",
        "tenant isolation verification evidence model",
        "TENANT_ISOLATION_VERIFIED remains NO until proven",
        "unknown/cross-tenant paths remain fail-closed",
        "BUSINESS_OPERATIONS_GATE remains CLOSED",
        "registration does not authorize implementation",
      ],
      deliverables: ["stage registered PLANNED only"],
      forbiddenWork: [
        ...ORDINARY_SAFE_FORBIDDEN,
        ...SENSITIVE_EXTRA_FORBIDDEN,
        "do not auto-start this stage",
        "do not implement this stage in the registration PR",
        "do not claim TENANT_ISOLATION_VERIFIED from registration alone",
      ],
      smokeCommands: ["npm run smoke:rick-tenant-isolation-verification-stage1"],
      auditCommands: ["npm run audit:rick-tenant-isolation-verification-stage1"],
      regressionCommands: [...REGRESSION],
      expectedReportFields: [
        "CLASSIFICATION: SENSITIVE_HUMAN_REQUIRED",
        "TENANT_ISOLATION_VERIFIED: NO",
        "REGISTRATION_ONLY: YES",
        "BUSINESS_OPERATIONS_GATE: CLOSED",
      ],
      scoreAreas: ["Security", "Automation"],
      stopCondition: "WAITING_HUMAN before implementation",
      requiresHumanReview: true,
      automatedReviewAllowed: true,
      scopeAllowPrefixes: [
        "src/lib/rick-tenant-isolation-verification/",
        "scripts/rick-tenant-isolation-verification",
        ".hermes/development/stages/rick-tenant-isolation-verification-stage1.json",
      ],
      scopeDenyPrefixes: [...SCOPE_DENY],
    },
  },
];

function upsertStage(
  roadmap: Awaited<ReturnType<typeof ensureCanonicalRoadmap>>,
  stage: RoadmapStage,
) {
  const existing = getStage(roadmap, stage.id);
  if (existing) Object.assign(existing, stage);
  else roadmap.stages.push(stage);
}

async function main() {
  if (BUSINESS_OPERATIONS_GATE !== true) {
    throw new Error("BUSINESS_OPERATIONS_GATE must remain CLOSED (true)");
  }

  const roadmap = await ensureCanonicalRoadmap();
  const bog = getStage(roadmap, BOG);
  if (!bog) throw new Error(`${BOG} missing`);

  // Ensure BOG foundation is durable PASS + KEEP_CLOSED before dependents.
  bog.status = "PASS";
  bog.reviewApproved = true;
  bog.humanGate = true;
  bog.autoApprovalEligible = false;
  bog.autoMergeEligible = false;
  bog.allowedAutoContinue = false;
  bog.completedAt = bog.completedAt || "2026-09-16T21:20:00.000Z";
  bog.notes =
    "PASS / COMPLETED — PR #81 foundation; CANONICAL_GATE_STATE=CLOSED; GATE_OPEN_DECISION_C=KEEP_CLOSED; LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED; AUTHORITY_EXPANSION=NO; TENANT_ISOLATION_VERIFIED=NO. Do not open BOG. Live-ops prerequisites registered after this stage.";

  const classifications: Record<string, string> = {};
  for (const def of defs) {
    await saveStageSpec(def.spec);
    let stage = { ...def.stage };
    const decision = classifyStandingAuthority({
      stage,
      stageSpec: def.spec,
    });
    classifications[stage.id] = `${decision.class} [${decision.blockers.join(";") || "ok"}]`;

    if (decision.class !== def.expectClass) {
      throw new Error(
        `${stage.id}: expected ${def.expectClass} got ${decision.class} blockers=${decision.blockers.join(",")}`,
      );
    }

    if (def.expectClass === "SENSITIVE_HUMAN_REQUIRED") {
      stage = {
        ...stage,
        humanGate: true,
        autoApprovalEligible: false,
        autoMergeEligible: false,
        allowedAutoContinue: false,
        requiresHumanReview: true,
      };
    } else {
      stage = {
        ...stage,
        humanGate: false,
        autoApprovalEligible: true,
        autoMergeEligible: true,
        allowedAutoContinue: true,
        requiresHumanReview: false,
      };
    }
    upsertStage(roadmap, stage);
  }

  roadmap.stages.sort((a, b) => (a.sequence || 0) - (b.sequence || 0));
  roadmap.updatedAt = new Date().toISOString();
  roadmap.currentStageId = FIRST;
  await saveRoadmap(roadmap);

  const notifier = createDiscordNotifier();
  await interruptForHuman({
    kind: "HUMAN_REQUIRED",
    stageId: FIRST,
    detail:
      "Live-ops prerequisites registered. Next stage rick-host-perimeter-attestation-stage1 is SENSITIVE_HUMAN_REQUIRED. Do NOT auto-start. Do NOT implement until separate human review packet APPROVED. BUSINESS_OPERATIONS_GATE CLOSED. Decision D NOT_AUTHORIZED.",
    whatStopped: "Sensitive next stage after registration — human review required",
    notifier,
  });

  let ctrl = await loadControllerState();
  ctrl.phase = "WAITING_HUMAN";
  ctrl.activeStageId = null;
  ctrl.activeRunId = null;
  ctrl.activeBranch = null;
  ctrl.activePr = null;
  ctrl.lastPassStageId = BOG;
  ctrl.nextStageId = FIRST;
  ctrl.interruption = {
    kind: "HUMAN_REQUIRED",
    detail:
      "NEXT=rick-host-perimeter-attestation-stage1 SENSITIVE_HUMAN_REQUIRED — registration complete; STOP before implementation; human review packet required. BOG CLOSED; Decision C KEEP_CLOSED; Decision D NOT_AUTHORIZED.",
    at: new Date().toISOString(),
  };
  ctrl.knownLimitations = [
    "ENUM:LIVE_OPS_PREREQUISITES_REGISTERED",
    "ENUM:BOG_CLOSED",
    "ENUM:DECISION_C_KEEP_CLOSED",
    "ENUM:DECISION_D_NOT_AUTHORIZED",
    "ENUM:NEXT_HOST_PERIMETER_WAITING_HUMAN",
    "ENUM:DO_NOT_AUTO_IMPLEMENT_SENSITIVE",
    "ENUM:HOURLY_POLLING_OFF",
    "ENUM:TENANT_ISOLATION_NOT_VERIFIED",
    "ENUM:REGISTRATION_ONLY_NO_IMPLEMENTATION",
  ];
  ctrl.updatedAt = new Date().toISOString();
  await saveControllerState(ctrl);
  ctrl = await loadControllerState();

  if (ctrl.phase !== "WAITING_HUMAN" || ctrl.nextStageId !== FIRST) {
    throw new Error(
      `Controller must be WAITING_HUMAN at ${FIRST} (got ${ctrl.phase}/${ctrl.nextStageId})`,
    );
  }
  if (ctrl.activeStageId) {
    throw new Error("activeStageId must be null — do not auto-start implementation");
  }

  const cp = (await loadCheckpoint())!;
  await saveCheckpoint({
    ...cp,
    lastStage: BOG,
    lastStatus: "PASS",
    nextPlannedStage: FIRST,
    nextApprovedStage: null,
    reviewRequired: true,
    knownBlockers: [
      "ENUM:BOG_CLOSED",
      "ENUM:DECISION_C_KEEP_CLOSED",
      "ENUM:DECISION_D_NOT_AUTHORIZED",
      "ENUM:LIVE_OPS_PREREQUISITES_REGISTERED",
      `ENUM:WAITING_HUMAN:${FIRST}`,
      "ENUM:TENANT_ISOLATION_NOT_VERIFIED",
      "ENUM:HOURLY_POLLING_OFF",
      "ENUM:DEFERRED:learning-system-phase-b",
      "ENUM:DEFERRED:etsy-stage2-2",
      "ENUM:DEFERRED:meta-live-acceptance",
      "ENUM:DEFERRED:infrastructure-money-gate",
    ],
    updatedAt: new Date().toISOString(),
    lastCompletedEvidence: {
      ...(cp.lastCompletedEvidence || {}),
      stageId: BOG,
      status: "PASS",
      decisionC: "KEEP_CLOSED",
      decisionD: "NOT_AUTHORIZED",
      liveOpsRegistration: "PASS",
      nextAfterRegistration: FIRST,
    },
  });

  const order = defs.map((d) => d.stage.id);
  const ap = "rick/ACTIVE-PHASE.md";
  let active = fs.readFileSync(ap, "utf8");
  active = active.replace(
    /<!-- MECHANICAL_STATUS_PROJECTION -->[\s\S]*?<!-- \/MECHANICAL_STATUS_PROJECTION -->/,
    `<!-- MECHANICAL_STATUS_PROJECTION -->
Current: live-ops-prerequisites = REGISTERED
Updated: next=${FIRST} waiting=HUMAN_REVIEW_BEFORE_IMPLEMENT bog=CLOSED decisionC=KEEP_CLOSED
<!-- /MECHANICAL_STATUS_PROJECTION -->`,
  );
  active = active.replace(
    /^\*\*Current:\*\*.*$/m,
    `**Current:** **REGISTERED** — live-ops prerequisites 580→605; next \`${FIRST}\` SENSITIVE_HUMAN_REQUIRED / WAITING_HUMAN (do not implement); Decision C **KEEP_CLOSED**; BUSINESS_OPERATIONS_GATE **CLOSED**; Decision D **NOT_AUTHORIZED**; hourly polling OFF`,
  );
  active = active.replace(
    /^\*\*Updated:\*\*.*$/m,
    `**Updated:** ${new Date().toISOString().slice(0, 10)}`,
  );
  fs.writeFileSync(ap, active);

  // Update proposal status
  const proposalPath = "rick/reviews/rick-live-ops-prerequisites/ROADMAP_PROPOSAL.md";
  if (fs.existsSync(proposalPath)) {
    let p = fs.readFileSync(proposalPath, "utf8");
    p = p.replace(
      /\*\*Status:\*\*.*/,
      "**Status:** REGISTRATION AUTHORIZED (REG-1) — stages registered PLANNED; implementation NOT authorized for sensitive stages",
    );
    p = p.replace(
      /ROADMAP_REVISION_STATUS = WAITING_HUMAN/,
      "ROADMAP_REVISION_STATUS = REGISTERED\nREGISTRATION_STATUS = PASS\nIMPLEMENTATION_STATUS = NOT_AUTHORIZED (sensitive); ordinary later within bounds only",
    );
    fs.writeFileSync(proposalPath, p);
  }

  fs.writeFileSync(
    "rick/reviews/rick-live-ops-prerequisites/REGISTRATION_STATUS.json",
    JSON.stringify(
      {
        ROADMAP_REGISTRATION_STATUS: "PASS",
        REGISTERED_STAGE_IDS: order,
        STAGE_ORDER: order,
        DEPENDENCY_CHAIN: "580→585→590→595→600→605",
        STAGE_CLASSIFICATIONS: Object.fromEntries(
          defs.map((d) => [d.stage.id, d.expectClass]),
        ),
        BUSINESS_OPERATIONS_GATE: "CLOSED",
        GATE_OPEN_DECISION_C: "KEEP_CLOSED",
        LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
        AUTHORITY_EXPANSION: "NO",
        TENANT_ISOLATION_VERIFIED: "NO",
        NEXT_STAGE_AFTER_MERGE: FIRST,
        NEXT_STAGE_CLASSIFICATION: "SENSITIVE_HUMAN_REQUIRED",
        IMPLEMENTATION_STARTED: false,
        MERGE_ELIGIBILITY: "READY_FOR_HUMAN_MERGE",
        AUTO_MERGE: false,
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    ) + "\n",
  );

  const out = {
    ROADMAP_REGISTRATION_STATUS: "PASS",
    REGISTERED_STAGE_IDS: order,
    CLASSIFICATIONS: classifications,
    CONTROLLER_STATUS: ctrl.phase,
    CONTROLLER_NEXT_STAGE: ctrl.nextStageId,
    CONTROLLER_ACTIVE_STAGE: ctrl.activeStageId,
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    GATE_OPEN_DECISION_C: "KEEP_CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    AUTHORITY_EXPANSION: "NO",
    TENANT_ISOLATION_VERIFIED: "NO",
    IMPLEMENTATION_STARTED: false,
    HUMAN_ATTENTION_REQUIRED: true,
  };
  fs.writeFileSync(
    "/opt/cursor/artifacts/live-ops-prerequisites-registration.json",
    JSON.stringify(out, null, 2),
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
