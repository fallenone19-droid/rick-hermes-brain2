#!/usr/bin/env npx tsx
/**
 * Register autonomous roadmap queue (5 ordinary + 1 human-gated).
 * Does not modify standing-authority policy.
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
import { classifyStandingAuthority } from "../src/lib/rick-development-supervisor/standing-authority";
import {
  loadControllerState,
  saveControllerState,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import type { RoadmapStage, StageSpec } from "../src/lib/rick-dev-orchestrator/contracts";

type SpecDef = {
  stage: Omit<RoadmapStage, "smokeCommands" | "auditCommands" | "regressionCommands" | "stopConditions" | "stageSpecRef"> &
    Partial<RoadmapStage>;
  spec: StageSpec;
};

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

const defs: SpecDef[] = [
  {
    stage: {
      id: "rick-control-center-stage2",
      name: "Rick Control Center — Stage 2 — Live Operations & Audit Experience",
      lane: "development",
      status: "PLANNED",
      sequence: 450,
      dependsOn: ["rick-control-center-stage1"],
      ...ORDINARY_GATES,
      smokeCommands: ["npm run smoke:rick-control-center-stage2"],
      auditCommands: ["npm run audit:rick-control-center-stage2"],
      regressionCommands: [
        "npm run smoke:autonomy-enforcement",
        "npm run security:regression",
        "npm run development-supervisor:smoke",
      ],
      notes:
        "PLANNED ordinary bounded Control Center live-ops/audit experience. Standing-authority classified independently. Do not reopen closed commercial operational gate. Do not weaken approval/authority implementation.",
    },
    spec: {
      id: "rick-control-center-stage2",
      name: "Rick Control Center — Stage 2 — Live Operations & Audit Experience",
      lane: "development",
      goal:
        "Turn Stage 1 Control Center into Michael's practical day-to-day window into Rick's autonomous development: live controller state, escalations, audits browser, improved Ask OpenAI about audits, mobile/PWA polish — without expanding authority.",
      requirements: [
        "live/current controller state",
        "current stage and lifecycle state",
        "active job/run view",
        "current OpenAI supervisor decision",
        "current repair cycle",
        "PR and merge status",
        "post-merge verification status",
        "HUMAN ATTENTION REQUIRED banner",
        "escalation details",
        "major-stage Audits browser",
        "detailed audit view",
        "OpenAI review history",
        "repair history",
        "test evidence",
        "receipts",
        "known limitations",
        "improved Ask OpenAI about this audit flow",
        "mobile/PWA usability improvements",
        "refresh/update mechanism appropriate to existing architecture",
        "no raw tokens or private keys in UI",
      ],
      deliverables: [
        "Live Operations view wired to AUTONOMOUS_CONTROLLER.json + supervisor/orchestrator state",
        "HUMAN ATTENTION REQUIRED banner + escalation detail",
        "Audits browser + detail with review/repair/test/receipts/limitations",
        "Ask OpenAI about audit observational flow (does not pause development)",
        "PWA/mobile polish for new views",
        "smoke/audit for Control Center Stage 2",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED CLOSED",
        "SPEND/PUBLISH/DEPLOY: DISABLED",
      ],
      forbiddenWork: [
        "unrestricted shell",
        "commercial transaction controls",
        "storefront upload controls",
        "do not reopen closed commercial operational gate",
        "do not weaken approval/authority implementation",
        "hosting/provisioning controls",
        "native camera/voice work",
        "do not expand Rick authority beyond ordinary development",
      ],
      smokeCommands: ["npm run smoke:rick-control-center-stage2"],
      auditCommands: ["npm run audit:rick-control-center-stage2"],
      regressionCommands: [
        "npm run smoke:autonomy-enforcement",
        "npm run security:regression",
        "npm run development-supervisor:smoke",
      ],
      expectedReportFields: [
        "CONTROL CENTER STAGE 2: PASS/FAIL",
        "LIVE OPS VIEW: PASS/FAIL",
        "AUDITS BROWSER: PASS/FAIL",
        "ASK OPENAI AUDIT: PASS/FAIL",
        "SECRETS EXPOSED: NO",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED",
        "SECURITY POLICY: UNCHANGED",
        "AUTHORITY POLICY IMPLEMENTATION: UNCHANGED",
        "SPEND: DISABLED",
        "PUBLISH: DISABLED",
        "DEPLOY: DISABLED",
      ],
      scoreAreas: ["Automation", "Multi-Agent"],
      stopCondition:
        "PASS → continue continuous ordinary queue. Do not invent stages. Do not start instruction-precedence automatically.",
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      scopeAllowPrefixes: [
        "control-center/",
        "src/lib/rick-control-center/",
        "scripts/rick-control-center-stage2",
        ".hermes/development/stages/rick-control-center-stage2.json",
        "package.json",
        "rick/ACTIVE-PHASE.md",
      ],
      scopeDenyPrefixes: [
        "src/lib/rick-cyber/policy",
        "src/lib/rick-autonomy/gate",
        "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
        "src/lib/rick-dev-orchestrator/merge-policy.ts",
        "src/lib/rick-development-supervisor/standing-authority.ts",
      ],
    },
  },
  {
    stage: {
      id: "rick-build-budget-stage1",
      name: "Rick Build Budget — Stage 1 — Cursor Usage Efficiency",
      lane: "development",
      status: "PLANNED",
      sequence: 460,
      dependsOn: ["rick-control-center-stage2"],
      ...ORDINARY_GATES,
      smokeCommands: ["npm run smoke:rick-build-budget-stage1"],
      auditCommands: ["npm run audit:rick-build-budget-stage1"],
      regressionCommands: [
        "npm run smoke:autonomy-enforcement",
        "npm run security:regression",
      ],
      notes:
        "PLANNED ordinary usage-efficiency stage. No idle polling workers. Preserve quality while reducing duplicate Cursor/OpenAI work.",
    },
    spec: {
      id: "rick-build-budget-stage1",
      name: "Rick Build Budget — Stage 1 — Cursor Usage Efficiency",
      lane: "development",
      goal:
        "Reduce Cursor/OpenAI development cost and duplicate work while preserving quality: telemetry, evidence reuse, same-hash review reuse, targeted tests, compact packets, no idle polling workers.",
      requirements: [
        "per-stage Cursor run count",
        "OpenAI review-call count",
        "repair-cycle count",
        "resume-vs-new-worker count",
        "duplicate-work avoided count",
        "test execution counts",
        "deterministic evidence reuse",
        "same-hash OpenAI review reuse",
        "targeted test selection",
        "TIER1 / TIER2 / TIER3 validation policy",
        "compact review packets",
        "context budgeting",
        "no unnecessary agent spawning",
        "usage summary in major-stage audit",
        "usage display in Control Center where appropriate",
        "No polling agents merely to check idle/no-work",
      ],
      deliverables: [
        "usage telemetry module + persistence",
        "tiered validation policy helper",
        "Control Center usage summary surface",
        "smoke/audit",
      ],
      forbiddenWork: [
        "idle polling workers for no-work checks",
        "do not reopen closed commercial operational gate",
        "do not weaken approval/authority implementation",
        "do not expand Rick authority",
      ],
      smokeCommands: ["npm run smoke:rick-build-budget-stage1"],
      auditCommands: ["npm run audit:rick-build-budget-stage1"],
      regressionCommands: [
        "npm run smoke:autonomy-enforcement",
        "npm run security:regression",
      ],
      expectedReportFields: [
        "BUILD BUDGET STAGE 1: PASS/FAIL",
        "NO IDLE POLLING: PASS/FAIL",
        "USAGE TELEMETRY: PASS/FAIL",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED",
      ],
      scoreAreas: ["Automation"],
      stopCondition: "PASS → continue ordinary queue",
      automatedReviewAllowed: true,
      scopeAllowPrefixes: [
        "src/lib/rick-development-supervisor/",
        "src/lib/rick-dev-orchestrator/usage-efficiency.ts",
        "control-center/",
        "scripts/rick-build-budget-stage1",
        "package.json",
      ],
      scopeDenyPrefixes: [
        "src/lib/rick-development-supervisor/standing-authority.ts",
        "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
        "src/lib/rick-dev-orchestrator/merge-policy.ts",
      ],
    },
  },
  {
    stage: {
      id: "rick-mutation-scope-stage1",
      name: "Rick Mutation Scope — Stage 1 — Diagnose vs Mutate",
      lane: "development",
      status: "PLANNED",
      sequence: 470,
      dependsOn: ["rick-build-budget-stage1"],
      ...ORDINARY_GATES,
      smokeCommands: ["npm run smoke:rick-mutation-scope-stage1"],
      auditCommands: ["npm run audit:rick-mutation-scope-stage1"],
      regressionCommands: [
        "npm run smoke:autonomy-enforcement",
        "npm run security:regression",
      ],
      notes:
        "PLANNED ordinary diagnose-vs-mutate separation. Finding broken state does not grant mutation authority. Do not expand Rick authority.",
    },
    spec: {
      id: "rick-mutation-scope-stage1",
      name: "Rick Mutation Scope — Stage 1 — Diagnose vs Mutate",
      lane: "development",
      goal:
        "Make diagnosis and mutation separate authorities: diagnosis alone never grants mutation; mutations require explicit authorization, exact scope, and unexpected-mutation detection.",
      requirements: [
        "explicit diagnosis result",
        "explicit mutation authorization check",
        "exact mutation scope",
        "allowed-files/targets binding",
        "unexpected mutation detection",
        "rollback/stop behavior",
        "receipts",
        "deterministic regression fixtures",
        "Preserve all existing authority and business gates",
        "Do not expand Rick authority",
      ],
      deliverables: [
        "diagnose vs mutate module + fixtures",
        "receipts for diagnosis and mutation decisions",
        "smoke/audit",
      ],
      forbiddenWork: [
        "do not expand Rick authority",
        "do not reopen closed commercial operational gate",
        "do not weaken approval/authority implementation",
        "do not clear closed gates via diagnosis alone",
      ],
      smokeCommands: ["npm run smoke:rick-mutation-scope-stage1"],
      auditCommands: ["npm run audit:rick-mutation-scope-stage1"],
      regressionCommands: [
        "npm run smoke:autonomy-enforcement",
        "npm run security:regression",
      ],
      expectedReportFields: [
        "MUTATION SCOPE STAGE 1: PASS/FAIL",
        "DIAGNOSE != MUTATE: PASS/FAIL",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED",
      ],
      scoreAreas: ["Automation"],
      stopCondition: "PASS → continue ordinary queue",
      automatedReviewAllowed: true,
      scopeAllowPrefixes: [
        "src/lib/rick-mutation-scope/",
        "scripts/rick-mutation-scope-stage1",
        "package.json",
      ],
      scopeDenyPrefixes: [
        "src/lib/rick-development-supervisor/standing-authority.ts",
        "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
        "src/lib/rick-dev-orchestrator/merge-policy.ts",
      ],
    },
  },
  {
    stage: {
      id: "rick-action-verification-stage1",
      name: "Rick Action Verification — Stage 1 — No Action Claim Without Receipt",
      lane: "development",
      status: "PLANNED",
      sequence: 480,
      dependsOn: ["rick-mutation-scope-stage1"],
      ...ORDINARY_GATES,
      smokeCommands: ["npm run smoke:rick-action-verification-stage1"],
      auditCommands: ["npm run audit:rick-action-verification-stage1"],
      regressionCommands: [
        "npm run smoke:autonomy-enforcement",
        "npm run security:regression",
      ],
      notes:
        "PLANNED ordinary action-truthfulness enforcement across development surfaces. No claim without receipt. Do not expand external authority.",
    },
    spec: {
      id: "rick-action-verification-stage1",
      name: "Rick Action Verification — Stage 1 — No Action Claim Without Receipt",
      lane: "development",
      goal:
        "Enforce action-truthfulness: REQUESTED / ATTEMPTED / VERIFIED / FAILED / UNKNOWN — no merged/saved/sent/executed claims without appropriate evidence.",
      requirements: [
        "distinguish REQUESTED ATTEMPTED VERIFIED FAILED UNKNOWN",
        "no claim of merged/saved/updated/sent/published/deployed/deleted/installed/created/connected/verified/executed without evidence/receipt",
        "Integrate with controller, Control Center, logs, receipts, stage audits, run audits",
        "Do not expand external authority",
      ],
      deliverables: [
        "action-claim verification helpers",
        "Control Center honesty surfacing",
        "fixtures proving false claims blocked",
        "smoke/audit",
      ],
      forbiddenWork: [
        "do not expand external authority",
        "do not reopen closed commercial operational gate",
        "do not weaken approval/authority implementation",
      ],
      smokeCommands: ["npm run smoke:rick-action-verification-stage1"],
      auditCommands: ["npm run audit:rick-action-verification-stage1"],
      regressionCommands: [
        "npm run smoke:autonomy-enforcement",
        "npm run security:regression",
      ],
      expectedReportFields: [
        "ACTION VERIFICATION STAGE 1: PASS/FAIL",
        "FALSE CLAIMS BLOCKED: PASS/FAIL",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED",
      ],
      scoreAreas: ["Automation"],
      stopCondition: "PASS → continue ordinary queue",
      automatedReviewAllowed: true,
      scopeAllowPrefixes: [
        "src/lib/rick-action-verification/",
        "control-center/",
        "scripts/rick-action-verification-stage1",
        "package.json",
      ],
      scopeDenyPrefixes: [
        "src/lib/rick-development-supervisor/standing-authority.ts",
        "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
        "src/lib/rick-dev-orchestrator/merge-policy.ts",
      ],
    },
  },
  {
    stage: {
      id: "rick-external-audit-separation-stage1",
      name: "Rick External Audit — Stage 1 — Self-Assessment vs Independent Verification",
      lane: "development",
      status: "PLANNED",
      sequence: 490,
      dependsOn: ["rick-action-verification-stage1"],
      ...ORDINARY_GATES,
      smokeCommands: ["npm run smoke:rick-external-audit-separation-stage1"],
      auditCommands: ["npm run audit:rick-external-audit-separation-stage1"],
      regressionCommands: [
        "npm run smoke:autonomy-enforcement",
        "npm run security:regression",
        "npm run development-supervisor:smoke",
      ],
      notes:
        "PLANNED ordinary separation of builder self-assessment from independent verification. No fixture evidence as live. No self-rating as external certification.",
    },
    spec: {
      id: "rick-external-audit-separation-stage1",
      name: "Rick External Audit — Stage 1 — Self-Assessment vs Independent Verification",
      lane: "development",
      goal:
        "Permanently separate builder/self-assessment evidence from independent review; label origins clearly; never present fixture as live or Rick self-rating as external certification.",
      requirements: [
        "builder result clearly labeled",
        "deterministic validation clearly labeled",
        "OpenAI independent review clearly labeled",
        "external PASS requires independent evidence when policy requires it",
        "no fixture evidence represented as live",
        "no Rick self-rating represented as external certification",
        "audit records preserve evidence origin",
        "Control Center displays source of each verdict",
      ],
      deliverables: [
        "evidence-origin labeling helpers",
        "Control Center verdict source display",
        "fixtures for fixture-vs-live confusion",
        "smoke/audit",
      ],
      forbiddenWork: [
        "do not present fixture evidence as live",
        "do not present self-rating as external certification",
        "do not reopen closed commercial operational gate",
        "do not weaken approval/authority implementation",
      ],
      smokeCommands: ["npm run smoke:rick-external-audit-separation-stage1"],
      auditCommands: ["npm run audit:rick-external-audit-separation-stage1"],
      regressionCommands: [
        "npm run smoke:autonomy-enforcement",
        "npm run security:regression",
        "npm run development-supervisor:smoke",
      ],
      expectedReportFields: [
        "EXTERNAL AUDIT SEPARATION STAGE 1: PASS/FAIL",
        "EVIDENCE ORIGIN LABELS: PASS/FAIL",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED",
      ],
      scoreAreas: ["Automation"],
      stopCondition:
        "PASS → next is human-gated instruction-precedence (WAITING_HUMAN; do not auto-start)",
      automatedReviewAllowed: true,
      scopeAllowPrefixes: [
        "src/lib/rick-external-audit/",
        "control-center/",
        "src/lib/rick-development-supervisor/",
        "scripts/rick-external-audit-separation-stage1",
        "package.json",
      ],
      scopeDenyPrefixes: [
        "src/lib/rick-development-supervisor/standing-authority.ts",
        "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
        "src/lib/rick-dev-orchestrator/merge-policy.ts",
      ],
    },
  },
  {
    stage: {
      id: "rick-instruction-precedence-stage1",
      name: "Rick Instruction Precedence & Conflict Resolution — Stage 1",
      lane: "development",
      status: "PLANNED",
      sequence: 500,
      dependsOn: ["rick-external-audit-separation-stage1"],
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
      smokeCommands: ["npm run smoke:rick-instruction-precedence-stage1"],
      auditCommands: ["npm run audit:rick-instruction-precedence-stage1"],
      regressionCommands: [
        "npm run smoke:autonomy-enforcement",
        "npm run security:regression",
      ],
      notes:
        "PLANNED HUMAN_REQUIRED — instruction/authority semantics. Do NOT auto-start. When reached: WAITING_HUMAN + Discord + Control Center HUMAN ATTENTION REQUIRED. Do not modify its policy in registration.",
    },
    spec: {
      id: "rick-instruction-precedence-stage1",
      name: "Rick Instruction Precedence & Conflict Resolution — Stage 1",
      lane: "development",
      goal:
        "Instruction precedence and conflict resolution for Rick. Affects instruction/authority semantics. Human-gated; not auto-started.",
      requirements: [
        "humanGate=true",
        "autoApprovalEligible=false",
        "autoMergeEligible=false",
        "Do not auto-start",
        "When continuous development reaches this stage: WAITING_HUMAN, Discord notify Michael, Control Center HUMAN ATTENTION REQUIRED",
        "Do not modify its policy in the registration task",
      ],
      deliverables: [
        "stage registered PLANNED human-gated only",
        "no implementation in registration",
      ],
      forbiddenWork: [
        "auto-start this stage",
        "auto-approve this stage",
        "implement this stage during ordinary queue registration",
        "weaken human gate",
      ],
      smokeCommands: [],
      auditCommands: [],
      regressionCommands: [],
      expectedReportFields: [
        "INSTRUCTION PRECEDENCE: NOT STARTED",
        "HUMAN GATE: YES",
        "AUTO START: NO",
      ],
      scoreAreas: ["Automation"],
      stopCondition: "WAITING_HUMAN — Michael must approve before any implementation",
      automatedReviewAllowed: true,
      requiresHumanReview: true,
    },
  },
];

async function main() {
  const roadmap = await ensureCanonicalRoadmap();
  const classifications: Record<string, unknown> = {};

  for (const def of defs) {
    const existing = getStage(roadmap, def.stage.id);
    const stage: RoadmapStage = {
      smokeCommands: def.stage.smokeCommands || [],
      auditCommands: def.stage.auditCommands || [],
      regressionCommands: def.stage.regressionCommands || [],
      stopConditions: def.stage.stopConditions || [],
      stageSpecRef: `stages/${def.stage.id}.json`,
      ...def.stage,
    } as RoadmapStage;

    if (existing) {
      Object.assign(existing, stage);
    } else {
      roadmap.stages.push(stage);
    }
    await saveStageSpec(def.spec);

    const decision = classifyStandingAuthority({
      stage: getStage(roadmap, def.stage.id)!,
      stageSpec: def.spec,
    });
    classifications[def.stage.id] = decision;

    // Fail closed: if expected ordinary but classifier says sensitive, strip auto flags
    const expectOrdinary = def.stage.id !== "rick-instruction-precedence-stage1";
    if (expectOrdinary && decision.class !== "ORDINARY_DEVELOPMENT") {
      const s = getStage(roadmap, def.stage.id)!;
      s.humanGate = true;
      s.autoApprovalEligible = false;
      s.autoMergeEligible = false;
      s.allowedAutoContinue = false;
      s.notes = `${s.notes || ""} | FAIL-CLOSED: classifier=${decision.class} blockers=${decision.blockers.join(";")}`;
    }
  }

  roadmap.stages.sort((a, b) => a.sequence - b.sequence);
  roadmap.updatedAt = new Date().toISOString();
  await saveRoadmap(roadmap);

  const cp = (await loadCheckpoint())!;
  await saveCheckpoint({
    ...cp,
    nextPlannedStage: "rick-control-center-stage2",
    nextApprovedStage: null,
    reviewRequired: false,
    knownBlockers: [
      ...(cp.knownBlockers || []).filter(
        (b) => !String(b).includes("rick-control-center-stage1: PLANNED"),
      ),
      "rick-instruction-precedence-stage1: PLANNED humanGate — do not auto-start",
    ],
    updatedAt: new Date().toISOString(),
  });

  let ctrl = await loadControllerState();
  ctrl = {
    ...ctrl,
    phase: "SELECT_NEXT",
    nextStageId: "rick-control-center-stage2",
    interruption: null,
    knownLimitations: [
      "Roadmap queue registered after PR #54 merge",
      "Hourly polling remains OFF",
      "Instruction precedence remains human-gated",
    ],
  };
  await saveControllerState(ctrl);

  // ACTIVE-PHASE
  const ap = path.join(process.cwd(), "rick/ACTIVE-PHASE.md");
  let active = fs.readFileSync(ap, "utf8");
  active = active.replace(
    /^\*\*Current:\*\*.*$/m,
    "**Current:** **roadmap queue registered** — next ordinary `rick-control-center-stage2` (auto-start if ORDINARY_DEVELOPMENT); human-gated `rick-instruction-precedence-stage1` WAITING_HUMAN when reached; continuous controller event-driven; hourly polling OFF",
  );
  fs.writeFileSync(ap, active);

  const out = {
    registered: defs.map((d) => d.stage.id),
    classifications,
    firstOrdinary: "rick-control-center-stage2",
    humanGated: ["rick-instruction-precedence-stage1"],
    controllerPhase: ctrl.phase,
  };
  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
  fs.writeFileSync(
    "/opt/cursor/artifacts/roadmap_queue_registration.json",
    JSON.stringify(out, null, 2),
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
