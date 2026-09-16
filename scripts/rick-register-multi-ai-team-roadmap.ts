#!/usr/bin/env npx tsx
/**
 * Register Michael's strategic roadmap insert BEFORE Business Operations Gate:
 *   1. rick-multi-ai-runtime-stage1
 *   2. rick-permanent-agent-team-stage1
 *   3. rick-agent-collaboration-stage1
 *   4. rick-control-center-stage3-task-command-live-execution
 * then keep rick-business-operations-gate-stage1 as SENSITIVE_HUMAN_REQUIRED.
 *
 * Does NOT implement Business Operations Gate.
 * Does NOT open BUSINESS_OPERATIONS_GATE.
 * Does NOT change standing-authority / merge-policy / Identity Boundary / AGO / IP.
 * Hourly polling remains OFF.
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
  advanceAfterPass,
  loadControllerState,
  saveControllerState,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import { createDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import type { RoadmapStage, StageSpec } from "../src/lib/rick-dev-orchestrator/contracts";
import { writeRickRunHandoff } from "../src/lib/rick-development-supervisor/run-handoff";

type SpecDef = {
  stage: RoadmapStage;
  spec: StageSpec;
  expectOrdinary: boolean;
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

const REGRESSION = [
  "npm run smoke:autonomy-enforcement",
  "npm run security:regression",
] as const;

const SAFE_FORBIDDEN = [
  "do not expand Rick authority",
  "do not reopen closed commercial operational gate",
  "do not weaken approval/authority implementation",
  "do not alter standing-authority classification policy",
  "do not alter Approval Gate Ordering policy",
  "do not alter Instruction Precedence policy",
  "do not alter Identity Boundary policy",
  "do not alter merge-policy semantics",
  "do not enable commercial transaction or storefront upload controls",
  "do not enable hosting or provisioning controls",
  "do not alter customer-isolation boundaries",
  "do not enable hourly no-work polling",
] as const;

const SCOPE_DENY = [
  "src/lib/rick-development-supervisor/standing-authority.ts",
  "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
  "src/lib/rick-dev-orchestrator/merge-policy.ts",
  "src/lib/rick-cyber/policy.ts",
  "src/lib/rick-self-coding/types.ts",
  "rick/CHARTER.md",
] as const;

const LAST_PASS = "rick-auto-merge-safe-class-stage1";
const FIRST = "rick-multi-ai-runtime-stage1";
const SECOND = "rick-permanent-agent-team-stage1";
const THIRD = "rick-agent-collaboration-stage1";
const FOURTH = "rick-control-center-stage3-task-command-live-execution";
const BOG = "rick-business-operations-gate-stage1";

const defs: SpecDef[] = [
  {
    expectOrdinary: true,
    stage: {
      id: FIRST,
      name: "Rick Multi-AI Runtime — Stage 1 — Provider/Model Orchestration Foundation",
      lane: "development",
      status: "PLANNED",
      sequence: 566,
      dependsOn: [LAST_PASS],
      ...ORDINARY_GATES,
      smokeCommands: [`npm run smoke:${FIRST}`],
      auditCommands: [`npm run audit:${FIRST}`],
      regressionCommands: [...REGRESSION, "npm run smoke:rick-auto-merge-safe-class-stage1"],
      stopConditions: [],
      stageSpecRef: `stages/${FIRST}.json`,
      notes:
        "PLANNED ordinary provider/model orchestration foundation. Model access does NOT grant authority. Routing must not bypass Approval Gate Ordering, Identity Boundary, Mutation Scope, or Action Verification. OpenAI Development Supervisor remains the independent reviewer. Standing-authority classified independently.",
    },
    spec: {
      id: FIRST,
      name: "Rick Multi-AI Runtime — Stage 1 — Provider/Model Orchestration Foundation",
      lane: "development",
      goal:
        "Build the provider/model orchestration foundation: registries, capability metadata, task→model routing, local/cloud execution abstraction, health/fallback, usage/token/call accounting, privacy/local-only constraints, and deterministic routing/selection provenance — without granting authority.",
      requirements: [
        "canonical provider registry",
        "canonical model registry",
        "model capability metadata",
        "task → model routing with capability matching",
        "local/cloud execution abstraction",
        "provider health state and model availability state",
        "fallback routing with failure/fallback provenance",
        "usage accounting; token/call accounting where available",
        "cost estimation/accounting where available (estimate only — no purchasing)",
        "privacy/local-only routing constraints",
        "task requirements vs model capabilities",
        "deterministic routing receipts and model-selection provenance",
        "model/provider access does NOT grant authority",
        "model routing does NOT bypass Approval Gate Ordering",
        "model routing does NOT bypass Identity Boundary",
        "model routing does NOT bypass Mutation Scope",
        "model routing does NOT bypass Action Verification",
        "no key material values in source or audits",
        "no new paid subscription activation",
        "OpenAI Development Supervisor remains independent reviewer — not replaced by a worker model",
        "Do not expand Rick authority",
      ],
      deliverables: [
        "src/lib/rick-multi-ai-runtime/ module + fixtures",
        "smoke/audit scripts",
        "routing receipt + provenance types",
      ],
      forbiddenWork: [
        ...SAFE_FORBIDDEN,
        "do not place key material values in source or audits",
        "do not replace OpenAI Development Supervisor with a worker model",
        "do not bypass Approval Gate Ordering via model routing",
        "do not bypass Identity Boundary via model routing",
        "do not bypass Mutation Scope via model routing",
        "do not bypass Action Verification via model routing",
        "do not activate new paid subscriptions",
      ],
      smokeCommands: [`npm run smoke:${FIRST}`],
      auditCommands: [`npm run audit:${FIRST}`],
      regressionCommands: [...REGRESSION, "npm run smoke:rick-auto-merge-safe-class-stage1"],
      expectedReportFields: [
        "MULTI_AI_RUNTIME STAGE 1: PASS/FAIL",
        "MODEL ACCESS != AUTHORITY: PASS/FAIL",
        "OPENAI SUPERVISOR INDEPENDENT: PASS/FAIL",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED CLOSED",
        "AUTHORITY EXPANSION: NO",
      ],
      scoreAreas: ["Automation", "Models"],
      stopCondition: `PASS → auto-continue ${SECOND}`,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      scopeAllowPrefixes: [
        "src/lib/rick-multi-ai-runtime/",
        "src/lib/rick-models/",
        "scripts/rick-multi-ai-runtime-stage1",
        ".hermes/development/stages/rick-multi-ai-runtime-stage1.json",
        "package.json",
        "rick/ACTIVE-PHASE.md",
      ],
      scopeDenyPrefixes: [...SCOPE_DENY],
    },
  },
  {
    expectOrdinary: true,
    stage: {
      id: SECOND,
      name: "Rick Permanent Agent Team — Stage 1 — Named Specialist Agents",
      lane: "development",
      status: "PLANNED",
      sequence: 567,
      dependsOn: [FIRST],
      ...ORDINARY_GATES,
      smokeCommands: [`npm run smoke:${SECOND}`],
      auditCommands: [`npm run audit:${SECOND}`],
      regressionCommands: [...REGRESSION, `npm run smoke:${FIRST}`],
      stopConditions: [],
      stageSpecRef: `stages/${SECOND}.json`,
      notes:
        "PLANNED ordinary permanent named specialist agents on Permanent Multi-Agent Supervisor. Permanent role ≠ permanent authority. No agent may self-upgrade authority, impersonate OWNER, or impersonate OpenAI Development Supervisor. Standing-authority classified independently.",
    },
    spec: {
      id: SECOND,
      name: "Rick Permanent Agent Team — Stage 1 — Named Specialist Agents",
      lane: "development",
      goal:
        "Build persistent named specialist agents (Planner, Research, Developer, Writer, Visual, Video, QA) on the Permanent Multi-Agent Supervisor foundation with stable identity, bounded scope, lifecycle, receipts, and provenance — without granting authority.",
      requirements: [
        "initial canonical specialist roles: Planner, Research, Developer, Writer, Visual, Video, QA",
        "stable worker/principal identity per agent",
        "role, declared capabilities, bounded task scope",
        "parent/controller binding; task queue; lifecycle",
        "working context; bounded memory/context references",
        "run history; usage accounting; task receipts; output provenance",
        "failure state; resume support",
        "no agent may self-upgrade authority",
        "no agent may impersonate OWNER",
        "no agent may impersonate OpenAI Development Supervisor",
        "no agent may manufacture human approval",
        "no agent may claim VERIFIED without Action Verification evidence",
        "permanent role does not equal permanent authority",
        "sensitive work remains human-gated",
        "Do not expand Rick authority",
      ],
      deliverables: [
        "src/lib/rick-permanent-agent-team/ module + fixtures",
        "smoke/audit scripts",
      ],
      forbiddenWork: [
        ...SAFE_FORBIDDEN,
        "do not allow agent self-upgrade of authority",
        "do not allow agent impersonation of OWNER",
        "do not allow agent impersonation of OpenAI Development Supervisor",
        "do not allow agents to manufacture human approval",
        "do not allow VERIFIED claims without Action Verification evidence",
      ],
      smokeCommands: [`npm run smoke:${SECOND}`],
      auditCommands: [`npm run audit:${SECOND}`],
      regressionCommands: [...REGRESSION, `npm run smoke:${FIRST}`],
      expectedReportFields: [
        "PERMANENT AGENT TEAM STAGE 1: PASS/FAIL",
        "ROLE != AUTHORITY: PASS/FAIL",
        "NO OWNER/SUPERVISOR IMPERSONATION: PASS/FAIL",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED CLOSED",
        "AUTHORITY EXPANSION: NO",
      ],
      scoreAreas: ["Automation", "Multi-Agent"],
      stopCondition: `PASS → auto-continue ${THIRD}`,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      scopeAllowPrefixes: [
        "src/lib/rick-permanent-agent-team/",
        "src/lib/rick-permanent-multi-agent-supervisor/",
        "src/lib/rick-multi-ai-runtime/",
        "scripts/rick-permanent-agent-team-stage1",
        ".hermes/development/stages/rick-permanent-agent-team-stage1.json",
        "package.json",
        "rick/ACTIVE-PHASE.md",
      ],
      scopeDenyPrefixes: [...SCOPE_DENY],
    },
  },
  {
    expectOrdinary: true,
    stage: {
      id: THIRD,
      name: "Rick Agent Collaboration — Stage 1 — Bounded Specialist Handoffs",
      lane: "development",
      status: "PLANNED",
      sequence: 568,
      dependsOn: [SECOND],
      ...ORDINARY_GATES,
      smokeCommands: [`npm run smoke:${THIRD}`],
      auditCommands: [`npm run audit:${THIRD}`],
      regressionCommands: [...REGRESSION, `npm run smoke:${SECOND}`],
      stopConditions: [],
      stageSpecRef: `stages/${THIRD}.json`,
      notes:
        "PLANNED ordinary bounded collaboration between permanent agents. One owner/controller per canonical stage. No uncontrolled agent spawning. Standing-authority classified independently.",
    },
    spec: {
      id: THIRD,
      name: "Rick Agent Collaboration — Stage 1 — Bounded Specialist Handoffs",
      lane: "development",
      goal:
        "Build bounded collaboration: task decomposition, specialist assignment, parent/child jobs, parallel work, deterministic handoff packets, QA workflows, duplicate-work prevention, resume-before-spawn, failure isolation, and collaboration receipts — with one owner/controller per stage.",
      requirements: [
        "Rick/controller task decomposition",
        "specialist assignment; parent/child jobs; bounded parallel work",
        "deterministic handoff packets; shared task context with provenance",
        "independent QA handoff; developer → QA workflow",
        "research → writer/developer handoff; planner → specialist delegation",
        "duplicate-work prevention; resume-before-spawn",
        "failure isolation; stale-worker detection; retry/recovery rules",
        "per-agent usage accounting; collaboration receipts; final-result provenance",
        "one owner/controller per canonical stage remains required",
        "no uncontrolled agent spawning",
        "Do not expand Rick authority",
      ],
      deliverables: [
        "src/lib/rick-agent-collaboration/ module + fixtures",
        "smoke/audit scripts",
      ],
      forbiddenWork: [
        ...SAFE_FORBIDDEN,
        "do not enable uncontrolled agent spawning",
        "do not allow multiple owners for one canonical stage",
        "do not allow collaboration to bypass Approval Gate Ordering",
        "do not allow collaboration to bypass Action Verification",
      ],
      smokeCommands: [`npm run smoke:${THIRD}`],
      auditCommands: [`npm run audit:${THIRD}`],
      regressionCommands: [...REGRESSION, `npm run smoke:${SECOND}`],
      expectedReportFields: [
        "AGENT COLLABORATION STAGE 1: PASS/FAIL",
        "ONE OWNER PER STAGE: PASS/FAIL",
        "NO UNCONTROLLED SPAWNING: PASS/FAIL",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED CLOSED",
        "AUTHORITY EXPANSION: NO",
      ],
      scoreAreas: ["Automation", "Multi-Agent"],
      stopCondition: `PASS → auto-continue ${FOURTH}`,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      scopeAllowPrefixes: [
        "src/lib/rick-agent-collaboration/",
        "src/lib/rick-permanent-agent-team/",
        "src/lib/rick-permanent-multi-agent-supervisor/",
        "src/lib/rick-multi-ai-runtime/",
        "scripts/rick-agent-collaboration-stage1",
        ".hermes/development/stages/rick-agent-collaboration-stage1.json",
        "package.json",
        "rick/ACTIVE-PHASE.md",
      ],
      scopeDenyPrefixes: [...SCOPE_DENY],
    },
  },
  {
    expectOrdinary: true,
    stage: {
      id: FOURTH,
      name: "Rick Control Center Stage 3 — Task Command Live Execution",
      lane: "development",
      status: "PLANNED",
      sequence: 569,
      dependsOn: [THIRD],
      ...ORDINARY_GATES,
      smokeCommands: [`npm run smoke:${FOURTH}`],
      auditCommands: [`npm run audit:${FOURTH}`],
      regressionCommands: [
        ...REGRESSION,
        `npm run smoke:${THIRD}`,
        "npm run smoke:rick-control-center-stage2",
      ],
      stopConditions: [],
      stageSpecRef: `stages/${FOURTH}.json`,
      notes:
        "PLANNED ordinary Control Center task-command live execution UI/workflow. Sensitive work must show HUMAN ATTENTION REQUIRED. No unrestricted shell UI; no key-material viewing; no automatic commercial transactions. Standing-authority classified independently.",
    },
    spec: {
      id: FOURTH,
      name: "Rick Control Center Stage 3 — Task Command Live Execution",
      lane: "development",
      goal:
        "Build first-class Control Center task command: Michael submits normal-language task → Rick interprets/plans → routes to permanent agent(s) → queued/running/verifying → OpenAI review where required → repair/retry when allowed → complete, with full lifecycle display.",
      requirements: [
        "Michael can submit a normal-language task in Control Center",
        "Rick interprets, plans, routes to appropriate permanent agent(s)",
        "lifecycle: queued → running → verifying → review/repair when required → complete",
        "display: task, project, assigned agent, lifecycle, step, elapsed time, child workers",
        "display: model/provider used, tests, OpenAI review state, repair cycle, artifacts, receipts, warnings, completion result",
        "sensitive work shows HUMAN ATTENTION REQUIRED with approval/reject workflow",
        "OpenAI Development Supervisor remains independent where development review is required",
        "no unrestricted shell UI",
        "no key-material viewing UI",
        "no automatic commercial transaction controls",
        "no unrestricted storefront upload controls",
        "no unrestricted hosting or provisioning controls",
        "Do not expand Rick authority",
      ],
      deliverables: [
        "Control Center task-command live execution surfaces",
        "src/lib/rick-control-center-task-command/ or control-center wiring",
        "smoke/audit scripts",
      ],
      forbiddenWork: [
        ...SAFE_FORBIDDEN,
        "do not add unrestricted shell UI",
        "do not add key-material viewing UI",
        "do not add automatic commercial transaction controls",
        "do not add unrestricted storefront upload controls",
        "do not add unrestricted hosting or provisioning controls",
        "do not bypass closed commercial operational gate",
      ],
      smokeCommands: [`npm run smoke:${FOURTH}`],
      auditCommands: [`npm run audit:${FOURTH}`],
      regressionCommands: [
        ...REGRESSION,
        `npm run smoke:${THIRD}`,
        "npm run smoke:rick-control-center-stage2",
      ],
      expectedReportFields: [
        "CONTROL CENTER STAGE 3: PASS/FAIL",
        "TASK COMMAND LIVE EXECUTION: PASS/FAIL",
        "SENSITIVE → HUMAN ATTENTION REQUIRED: PASS/FAIL",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED CLOSED",
        "AUTHORITY EXPANSION: NO",
      ],
      scoreAreas: ["Control Center", "Automation"],
      stopCondition: `PASS → next ${BOG} is SENSITIVE_HUMAN_REQUIRED / WAITING_HUMAN (do not auto-start; do not open the gate)`,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      scopeAllowPrefixes: [
        "control-center/",
        "src/lib/rick-control-center-task-command/",
        "src/lib/rick-agent-collaboration/",
        "src/lib/rick-permanent-agent-team/",
        "src/lib/rick-multi-ai-runtime/",
        "scripts/rick-control-center-stage3",
        ".hermes/development/stages/rick-control-center-stage3-task-command-live-execution.json",
        "package.json",
        "rick/ACTIVE-PHASE.md",
      ],
      scopeDenyPrefixes: [...SCOPE_DENY],
    },
  },
];

function upsertStage(roadmap: Awaited<ReturnType<typeof ensureCanonicalRoadmap>>, stage: RoadmapStage) {
  const existing = getStage(roadmap, stage.id);
  if (existing) {
    Object.assign(existing, stage);
  } else {
    roadmap.stages.push(stage);
  }
}

async function main() {
  if (BUSINESS_OPERATIONS_GATE !== true) {
    throw new Error("BUSINESS_OPERATIONS_GATE must remain CLOSED");
  }

  const roadmap = await ensureCanonicalRoadmap();
  const autoMerge = getStage(roadmap, LAST_PASS);
  if (!autoMerge || String(autoMerge.status) !== "PASS") {
    throw new Error(
      `${LAST_PASS} must be PASS before registering insert (got ${autoMerge?.status})`,
    );
  }

  const classifications: Record<string, string> = {};
  const ordinaryKept: string[] = [];
  const sensitiveForced: string[] = [];

  for (const def of defs) {
    await saveStageSpec(def.spec);
    let stage = { ...def.stage } as RoadmapStage;
    const decision = classifyStandingAuthority({
      stage,
      stageSpec: def.spec,
    });
    classifications[stage.id] = `${decision.class} [${decision.blockers.join(";") || "ok"}]`;

    if (def.expectOrdinary && decision.class !== "ORDINARY_DEVELOPMENT") {
      // fail-closed: strip auto flags
      stage = {
        ...stage,
        humanGate: true,
        autoApprovalEligible: false,
        autoMergeEligible: false,
        allowedAutoContinue: false,
        requiresHumanReview: true,
        notes: `${stage.notes || ""} FAIL_CLOSED_SENSITIVE: ${decision.blockers.join(",")}`,
      };
      sensitiveForced.push(stage.id);
    } else if (def.expectOrdinary) {
      ordinaryKept.push(stage.id);
    }
    upsertStage(roadmap, stage);
  }

  if (ordinaryKept.length !== 4) {
    throw new Error(
      `Expected 4 ordinary stages; got ${ordinaryKept.length}. Forced sensitive: ${sensitiveForced.join(",")}. Classifications: ${JSON.stringify(classifications)}`,
    );
  }

  // Retarget BOG dependency to last inserted ordinary stage; keep sensitive
  const bog = getStage(roadmap, BOG);
  if (!bog) throw new Error(`${BOG} missing from roadmap`);
  bog.dependsOn = [FOURTH];
  bog.status = "PLANNED";
  bog.humanGate = true;
  bog.autoApprovalEligible = false;
  bog.autoMergeEligible = false;
  bog.allowedAutoContinue = false;
  bog.requiresHumanReview = true;
  bog.sequence = 570;
  bog.notes =
    "PLANNED SENSITIVE_HUMAN_REQUIRED — REGISTER ONLY. DO NOT IMPLEMENT. DO NOT OPEN THE GATE. Current commercial operational gate remains CLOSED. Opening the gate is never blanket authorization. Depends on control-center-stage3 (ordinary queue). Do not auto-start.";

  roadmap.stages.sort((a, b) => (a.sequence || 0) - (b.sequence || 0));
  roadmap.updatedAt = new Date().toISOString();
  roadmap.currentStageId = FIRST;
  await saveRoadmap(roadmap);

  const cp = (await loadCheckpoint())!;
  await saveCheckpoint({
    ...cp,
    lastStage: LAST_PASS,
    lastStatus: "PASS",
    nextPlannedStage: FIRST,
    nextApprovedStage: null,
    reviewRequired: false,
    knownBlockers: [
      ...(cp.knownBlockers || []).filter(
        (b) =>
          !String(b).includes("business-operations-gate") &&
          !String(b).includes("multi-ai-runtime") &&
          !String(b).includes("permanent-agent-team") &&
          !String(b).includes("agent-collaboration") &&
          !String(b).includes("control-center-stage3"),
      ),
      `${BOG}: PLANNED SENSITIVE — WAITING_HUMAN after ordinary queue; do not auto-start; do not implement; gate stays CLOSED`,
    ],
    updatedAt: new Date().toISOString(),
  });

  const notifier = createDiscordNotifier();
  const advanced = await advanceAfterPass({
    lastPassStageId: LAST_PASS,
    notifier,
  });

  let ctrl = await loadControllerState();
  ctrl.knownLimitations = [
    "Hourly polling remains OFF",
    `${LAST_PASS} PASS on main (PR #70 human-merged)`,
    `Ordinary queue registered: ${FIRST} → ${SECOND} → ${THIRD} → ${FOURTH}`,
    `${BOG} remains SENSITIVE_HUMAN_REQUIRED / PLANNED — do not auto-start; do not implement; gate stays CLOSED`,
    "BUSINESS_OPERATIONS_GATE remains CLOSED; no authority expansion",
  ];
  // Ensure we do not leave BOG as active
  if (ctrl.nextStageId === BOG && ordinaryKept.includes(FIRST)) {
    // advanceAfterPass should have selected FIRST; if not, force
    ctrl.nextStageId = FIRST;
  }
  await saveControllerState(ctrl);
  ctrl = await loadControllerState();

  // Re-assert BOG not started
  if (ctrl.activeStageId === BOG || ctrl.nextStageId === BOG && ctrl.phase === "START_STAGE") {
    throw new Error("FORBIDDEN: Business Operations Gate must not be started");
  }
  if (fs.existsSync("src/lib/rick-business-operations-gate")) {
    throw new Error("FORBIDDEN: BOG implementation present");
  }

  const ap = path.join(process.cwd(), "rick/ACTIVE-PHASE.md");
  let active = fs.readFileSync(ap, "utf8");
  const currentLine =
    ctrl.phase === "START_STAGE"
      ? `**Current:** **continuous ordinary queue** — auto-started \`${ctrl.activeStageId || FIRST}\` (multi-ai → agent-team → collaboration → CC stage3); then \`${BOG}\` WAITING_HUMAN; commercial operational gate CLOSED; hourly polling OFF`
      : ctrl.phase === "WAITING_HUMAN" && ctrl.nextStageId === FIRST
        ? `**Current:** **WAITING_HUMAN** unexpected for ordinary \`${FIRST}\` — investigate classifier; hourly polling OFF`
        : `**Current:** **ordinary queue registered** — next \`${ctrl.nextStageId || FIRST}\` (phase ${ctrl.phase}); \`${BOG}\` remains human-gated; commercial operational gate CLOSED; hourly polling OFF`;
  active = active.replace(/^\*\*Current:\*\*.*$/m, currentLine);
  active = active.replace(
    /^\*\*Updated:\*\*.*$/m,
    `**Updated:** ${new Date().toISOString().slice(0, 10)}`,
  );
  fs.writeFileSync(ap, active);

  const out = {
    ROADMAP_INSERT_STATUS: "REGISTERED",
    REGISTERED_ORDINARY: ordinaryKept,
    ORDER: [FIRST, SECOND, THIRD, FOURTH, BOG],
    CLASSIFICATION_RESULTS: classifications,
    FAIL_CLOSED_SENSITIVE: sensitiveForced,
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
    HOURLY_POLLING_STATUS: "OFF",
    CONTROLLER_STATUS: ctrl.phase,
    CONTROLLER_ACTIVE_STAGE: ctrl.activeStageId,
    CONTROLLER_NEXT_STAGE: ctrl.nextStageId,
    FIRST_AUTO_STAGE: FIRST,
    ADVANCE_DETAIL: advanced.detail,
    BOG_DEPENDS_ON: bog.dependsOn,
    BOG_STATUS: bog.status,
    HUMAN_ATTENTION_REQUIRED:
      ctrl.phase === "WAITING_HUMAN" && ctrl.nextStageId === BOG
        ? "YES"
        : ordinaryKept.length === 4 &&
            (ctrl.phase === "START_STAGE" || ctrl.nextStageId === FIRST)
          ? "NO"
          : ctrl.phase === "WAITING_HUMAN"
            ? "YES"
            : "NO",
    IMPLEMENTATION_STARTED: false,
    STANDING_AUTHORITY_POLICY_CHANGED: false,
  };

  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
  fs.writeFileSync(
    "/opt/cursor/artifacts/multi-ai-team-roadmap-register.json",
    JSON.stringify(out, null, 2) + "\n",
  );

  const runId = `roadmap_register_${Date.now().toString(36)}`;
  const handoff = await writeRickRunHandoff({
    dateTime: new Date().toISOString(),
    runId,
    stageId: FIRST,
    stageTitle: "Strategic roadmap insert — multi-AI / agent team / collaboration / CC3 before BOG",
    branch: "cursor/multi-ai-team-roadmap-register-fc82",
    baseCommit: null,
    finalCommit: null,
    prNumber: null,
    askedToDo:
      "Michael strategic roadmap decision: insert 4 ORDINARY stages before Business Operations Gate; do not start/open BOG; resume event-driven controller at rick-multi-ai-runtime-stage1; hourly OFF.",
    actuallyDid: [
      `Registered ordinary stages seq 566–569: ${ordinaryKept.join(" → ")}.`,
      `Retargeted ${BOG} dependsOn → ${FOURTH}; kept SENSITIVE_HUMAN_REQUIRED / PLANNED.`,
      `advanceAfterPass from ${LAST_PASS}: phase=${ctrl.phase} active=${ctrl.activeStageId} next=${ctrl.nextStageId}.`,
      "BUSINESS_OPERATIONS_GATE CLOSED; no authority expansion; standing-authority unchanged.",
    ].join(" "),
    filesChanged: [
      `.hermes/development/stages/${FIRST}.json`,
      `.hermes/development/stages/${SECOND}.json`,
      `.hermes/development/stages/${THIRD}.json`,
      `.hermes/development/stages/${FOURTH}.json`,
      ".hermes/development/RICK_BUILD_ROADMAP.json",
      ".hermes/development/AUTONOMOUS_CONTROLLER.json",
      ".hermes/development/CURRENT_CHECKPOINT.json",
      "rick/ACTIVE-PHASE.md",
      "scripts/rick-register-multi-ai-team-roadmap.ts",
    ],
    tests: [
      { name: "classifyStandingAuthority ×4 ordinary", result: "PASS" },
      { name: "BOG remains SENSITIVE PLANNED", result: "PASS" },
      { name: "BUSINESS_OPERATIONS_GATE CLOSED", result: "PASS" },
    ],
    businessOperationsGateClosed: true,
    authorityExpansion: false,
    standingAuthorityModified: false,
    mergePolicyModified: false,
    charterL3L4Modified: false,
    customerTenantBoundaryModified: false,
    identityBoundaryPolicyModified: false,
    autoMergeEligible: true,
    humanMergeRequired: false,
    hourlyPollingStatus: "OFF",
    nextCanonicalStage: ctrl.nextStageId || FIRST,
    nextClassification: "ORDINARY_DEVELOPMENT",
    currentResult:
      ctrl.phase === "START_STAGE"
        ? "PASS"
        : ctrl.phase === "WAITING_HUMAN"
          ? "WAITING_HUMAN"
          : "PARTIAL",
    controllerLifecycle: `${ctrl.phase} active=${ctrl.activeStageId} next=${ctrl.nextStageId}`,
    durableState: {
      stageStatus: "REGISTERED",
      checkpointStatus: `next=${FIRST}`,
      auditReceiptStatus: "registration only",
    },
    humanAttentionRequired: Boolean(out.HUMAN_ATTENTION_REQUIRED === "YES"),
    humanAttentionDetail:
      out.HUMAN_ATTENTION_REQUIRED === "YES"
        ? `Controller phase ${ctrl.phase}; next ${ctrl.nextStageId}`
        : undefined,
    nextAction:
      out.HUMAN_ATTENTION_REQUIRED === "YES"
        ? `Investigate why ordinary queue did not auto-start (phase=${ctrl.phase}, next=${ctrl.nextStageId})`
        : "DO NOTHING — AUTONOMOUS CONTROLLER CONTINUES",
    extraNotes: [
      `ORDER: ${FIRST} → ${SECOND} → ${THIRD} → ${FOURTH} → ${BOG}`,
      "Do not implement Business Operations Gate",
      "Do not open BUSINESS_OPERATIONS_GATE",
    ],
  });

  console.log(JSON.stringify(out, null, 2));
  console.log(handoff.banner);
  console.log("HANDOFF_PATH=" + handoff.path);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
