#!/usr/bin/env npx tsx
/**
 * Register next autonomous roadmap batch:
 *   4 ordinary (memory → temporal → performance → multi-agent)
 *   2 sensitive human-gated (identity-boundary → business-operations-gate)
 *
 * Does NOT change standing-authority policy.
 * Does NOT open BUSINESS_OPERATIONS_GATE.
 * Does NOT implement any stage.
 *
 * Ordinary flags are kept ONLY when classifyStandingAuthority returns
 * ORDINARY_DEVELOPMENT; otherwise fail-closed to human-gated.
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

type SpecDef = {
  stage: Omit<
    RoadmapStage,
    | "smokeCommands"
    | "auditCommands"
    | "regressionCommands"
    | "stopConditions"
    | "stageSpecRef"
  > &
    Partial<RoadmapStage>;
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

const REGRESSION = [
  "npm run smoke:autonomy-enforcement",
  "npm run security:regression",
] as const;

const SAFE_FORBIDDEN = [
  "do not expand Rick authority",
  "do not reopen closed commercial operational gate",
  "do not weaken approval/authority implementation",
  "do not alter standing-authority classification policy",
] as const;

const defs: SpecDef[] = [
  {
    expectOrdinary: true,
    stage: {
      id: "rick-memory-curator-stage1",
      name: "Rick Memory Curator — Stage 1 — Provenance, Freshness & Supersession",
      lane: "development",
      status: "PLANNED",
      sequence: 520,
      dependsOn: ["rick-approval-gate-ordering-stage1"],
      ...ORDINARY_GATES,
      smokeCommands: ["npm run smoke:rick-memory-curator-stage1"],
      auditCommands: ["npm run audit:rick-memory-curator-stage1"],
      regressionCommands: [...REGRESSION],
      notes:
        "PLANNED ordinary memory curation. MEMORY IS CONTEXT, NOT AUTHORITY. Stale memory cannot override Instruction Precedence or manufacture formal approval. Standing-authority classified independently.",
    },
    spec: {
      id: "rick-memory-curator-stage1",
      name: "Rick Memory Curator — Stage 1 — Provenance, Freshness & Supersession",
      lane: "development",
      goal:
        "Give Rick a deterministic memory-curation layer so remembered/contextual information remains useful without becoming hidden authority or allowing stale information to override current canon.",
      requirements: [
        "memory/context provenance with source identity",
        "created timestamp where known; observed/accessed timestamp where relevant",
        "freshness metadata and superseded-state detection",
        "contradiction detection and duplicate/context consolidation",
        "current-vs-stale distinction with explicit provenance labels",
        "confidence/evidence status where appropriate",
        "canonical-state comparison",
        "memory may inform decisions but may not create authority",
        "stale memory cannot override Instruction Precedence",
        "stale memory cannot create formal approval",
        "memory cannot widen Mutation Scope",
        "memory cannot claim VERIFIED without receipt",
        "conflicting high-impact memory/context => ESCALATE rather than guess",
        "durable deterministic regression fixtures",
        "Control Center visibility where appropriate",
        "Do not expand Rick authority",
      ],
      deliverables: [
        "memory curator module + fixtures",
        "provenance/freshness/supersession APIs",
        "smoke/audit scripts",
        "Control Center memory/context status surface where appropriate",
      ],
      forbiddenWork: [
        ...SAFE_FORBIDDEN,
        "do not change Instruction Precedence semantics",
        "do not change approval authority",
        "do not invent facts to resolve contradictions",
        "do not erase user or external records as part of curation",
        "do not alter access-token or private-key material",
        "do not enable commercial transaction or storefront upload controls",
        "do not enable hosting or provisioning controls",
      ],
      smokeCommands: ["npm run smoke:rick-memory-curator-stage1"],
      auditCommands: ["npm run audit:rick-memory-curator-stage1"],
      regressionCommands: [...REGRESSION],
      expectedReportFields: [
        "MEMORY CURATOR STAGE 1: PASS/FAIL",
        "MEMORY IS CONTEXT NOT AUTHORITY: PASS/FAIL",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED",
        "AUTHORITY EXPANSION: NO",
      ],
      scoreAreas: ["Automation", "Memory"],
      stopCondition: "PASS → continue ordinary queue to temporal-validity",
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      scopeAllowPrefixes: [
        "src/lib/rick-memory-curator/",
        "scripts/rick-memory-curator-stage1",
        "control-center/",
        ".hermes/development/stages/rick-memory-curator-stage1.json",
        "package.json",
        "rick/ACTIVE-PHASE.md",
      ],
      scopeDenyPrefixes: [
        "src/lib/rick-development-supervisor/standing-authority.ts",
        "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
        "src/lib/rick-dev-orchestrator/merge-policy.ts",
        "src/lib/rick-instruction-precedence/",
        "src/lib/rick-self-coding/types.ts",
        "rick/CHARTER.md",
      ],
    },
  },
  {
    expectOrdinary: true,
    stage: {
      id: "rick-research-temporal-validity-stage1",
      name: "Rick Research Temporal Validity — Stage 1 — Freshness & As-Of Truth",
      lane: "development",
      status: "PLANNED",
      sequence: 530,
      dependsOn: ["rick-memory-curator-stage1"],
      ...ORDINARY_GATES,
      smokeCommands: ["npm run smoke:rick-research-temporal-validity-stage1"],
      auditCommands: ["npm run audit:rick-research-temporal-validity-stage1"],
      regressionCommands: [...REGRESSION, "npm run smoke:rick-memory-curator-stage1"],
      notes:
        "PLANNED ordinary temporal-validity layer. Old/cached/fixture/historical evidence must not be treated as current truth. Standing-authority classified independently.",
    },
    spec: {
      id: "rick-research-temporal-validity-stage1",
      name: "Rick Research Temporal Validity — Stage 1 — Freshness & As-Of Truth",
      lane: "development",
      goal:
        "Prevent Rick from treating old, cached, fixture, historical, or previously observed information as current truth.",
      requirements: [
        "source timestamp where available; retrieval/access timestamp; as-of timestamp",
        "temporal validity classification: current / stale / historical / unknown",
        "stale-source warning and conflicting-time evidence handling",
        "evidence-origin preservation; live vs fixture evidence separation",
        "no historical evidence represented as current",
        "no fixture/mock evidence represented as live",
        "time-sensitive claims require sufficiently current evidence per deterministic policy",
        "high-impact stale/ambiguous evidence => ESCALATE or UNKNOWN",
        "reusable temporal-validity API",
        "deterministic regression fixtures",
        "audit visibility of evidence time/source",
        "integrate with Memory Curator, Action Verification, External Audit Separation, OpenAI review packets, Control Center where appropriate",
        "Do not expand Rick authority",
      ],
      deliverables: [
        "temporal validity module + fixtures",
        "reusable classify/as-of APIs",
        "smoke/audit scripts",
        "audit/Control Center time+source visibility where appropriate",
      ],
      forbiddenWork: [
        ...SAFE_FORBIDDEN,
        "do not automatically access access-token or private-key material",
        "do not modify external systems",
        "do not weaken source/evidence rules",
        "do not invent publication or retrieval timestamps",
        "do not enable commercial transaction or storefront upload controls",
        "do not enable hosting or provisioning controls",
      ],
      smokeCommands: ["npm run smoke:rick-research-temporal-validity-stage1"],
      auditCommands: ["npm run audit:rick-research-temporal-validity-stage1"],
      regressionCommands: [...REGRESSION, "npm run smoke:rick-memory-curator-stage1"],
      expectedReportFields: [
        "RESEARCH TEMPORAL VALIDITY STAGE 1: PASS/FAIL",
        "NO HISTORICAL AS CURRENT: PASS/FAIL",
        "NO FIXTURE AS LIVE: PASS/FAIL",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED",
      ],
      scoreAreas: ["Automation", "Research"],
      stopCondition: "PASS → continue ordinary queue to performance-engine",
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      scopeAllowPrefixes: [
        "src/lib/rick-research-temporal-validity/",
        "src/lib/rick-memory-curator/",
        "scripts/rick-research-temporal-validity-stage1",
        "control-center/",
        ".hermes/development/stages/rick-research-temporal-validity-stage1.json",
        "package.json",
        "rick/ACTIVE-PHASE.md",
      ],
      scopeDenyPrefixes: [
        "src/lib/rick-development-supervisor/standing-authority.ts",
        "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
        "src/lib/rick-dev-orchestrator/merge-policy.ts",
        "src/lib/rick-self-coding/types.ts",
      ],
    },
  },
  {
    expectOrdinary: true,
    stage: {
      id: "rick-performance-engine-stage1",
      name: "Rick Performance Engine — Stage 1 — Efficient Execution & Evidence Reuse",
      lane: "development",
      status: "PLANNED",
      sequence: 540,
      dependsOn: ["rick-research-temporal-validity-stage1"],
      ...ORDINARY_GATES,
      smokeCommands: ["npm run smoke:rick-performance-engine-stage1"],
      auditCommands: ["npm run audit:rick-performance-engine-stage1"],
      regressionCommands: [
        ...REGRESSION,
        "npm run smoke:rick-research-temporal-validity-stage1",
      ],
      notes:
        "PLANNED ordinary performance/evidence-reuse engine. OPTIMIZATION MAY REDUCE DUPLICATE WORK. OPTIMIZATION MAY NOT REMOVE REQUIRED GATES. No idle no-work polling. Standing-authority classified independently.",
    },
    spec: {
      id: "rick-performance-engine-stage1",
      name: "Rick Performance Engine — Stage 1 — Efficient Execution & Evidence Reuse",
      lane: "development",
      goal:
        "Make Rick faster and cheaper without reducing verification quality or changing authority.",
      requirements: [
        "deterministic cache/reuse policy",
        "reuse unchanged test evidence where safe",
        "reuse unchanged exact-hash OpenAI review evidence where existing policy allows",
        "avoid redundant context loading; context-budget tracking",
        "targeted validation selection; stage-aware validation tiers",
        "duplicate computation prevention; work deduplication",
        "resume-before-spawn; bounded worker concurrency",
        "stable operation identifiers",
        "cache invalidation on material state change",
        "no stale evidence represented as current",
        "performance/usage metrics; latency/runtime summaries",
        "Cursor/OpenAI call accounting; evidence of work avoided",
        "Control Center performance visibility where useful",
        "OPTIMIZATION MAY REDUCE DUPLICATE WORK but MAY NOT REMOVE REQUIRED GATES",
        "Do not expand Rick authority",
      ],
      deliverables: [
        "performance engine module + fixtures",
        "cache/reuse + validation-tier helpers",
        "usage/latency metrics surface",
        "smoke/audit scripts",
      ],
      forbiddenWork: [
        ...SAFE_FORBIDDEN,
        "do not skip required OpenAI review",
        "do not skip required security tests",
        "do not weaken hash binding",
        "do not weaken approval semantics",
        "do not bypass Temporal Validity",
        "do not weaken Action Verification",
        "do not enable hourly no-work polling",
        "do not enable commercial transaction or storefront upload controls",
      ],
      smokeCommands: ["npm run smoke:rick-performance-engine-stage1"],
      auditCommands: ["npm run audit:rick-performance-engine-stage1"],
      regressionCommands: [
        ...REGRESSION,
        "npm run smoke:rick-research-temporal-validity-stage1",
      ],
      expectedReportFields: [
        "PERFORMANCE ENGINE STAGE 1: PASS/FAIL",
        "REQUIRED GATES PRESERVED: PASS/FAIL",
        "NO IDLE NO-WORK POLLING: PASS/FAIL",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED",
      ],
      scoreAreas: ["Automation"],
      stopCondition: "PASS → continue ordinary queue to multi-agent supervisor",
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      scopeAllowPrefixes: [
        "src/lib/rick-performance-engine/",
        "src/lib/rick-development-supervisor/",
        "scripts/rick-performance-engine-stage1",
        "control-center/",
        ".hermes/development/stages/rick-performance-engine-stage1.json",
        "package.json",
        "rick/ACTIVE-PHASE.md",
      ],
      scopeDenyPrefixes: [
        "src/lib/rick-development-supervisor/standing-authority.ts",
        "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
        "src/lib/rick-dev-orchestrator/merge-policy.ts",
        "src/lib/rick-self-coding/types.ts",
      ],
    },
  },
  {
    expectOrdinary: true,
    stage: {
      id: "rick-permanent-multi-agent-supervisor-stage1",
      name: "Rick Permanent Multi-Agent Supervisor — Stage 1 — Worker Coordination",
      lane: "development",
      status: "PLANNED",
      sequence: 550,
      dependsOn: ["rick-performance-engine-stage1"],
      ...ORDINARY_GATES,
      smokeCommands: [
        "npm run smoke:rick-permanent-multi-agent-supervisor-stage1",
      ],
      auditCommands: [
        "npm run audit:rick-permanent-multi-agent-supervisor-stage1",
      ],
      regressionCommands: [
        ...REGRESSION,
        "npm run smoke:rick-performance-engine-stage1",
      ],
      notes:
        "PLANNED ordinary worker-coordination layer. A worker may possess CAPABILITY without possessing AUTHORITY. No worker self-certification as independent review. Standing-authority classified independently — if sensitive, fail closed.",
    },
    spec: {
      id: "rick-permanent-multi-agent-supervisor-stage1",
      name: "Rick Permanent Multi-Agent Supervisor — Stage 1 — Worker Coordination",
      lane: "development",
      goal:
        "Create a durable coordination layer for multiple Rick development workers without allowing workers to grant themselves authority.",
      requirements: [
        "canonical worker identity; one canonical owner/controller per stage",
        "worker registration and lifecycle; parent/child run relationship",
        "bounded concurrency; leases/ownership where appropriate",
        "duplicate-worker / duplicate-branch / duplicate-PR / duplicate-repair prevention",
        "resume-before-spawn",
        "task assignment receipts; worker result provenance",
        "deterministic conflict resolution",
        "worker failure isolation; timeout/stale-worker handling",
        "durable supervisor state",
        "compact worker-status view in Control Center",
        "per-worker usage accounting",
        "no worker self-certification as independent review",
        "OpenAI Development Supervisor remains independent where required",
        "A worker may possess CAPABILITY without possessing AUTHORITY",
        "Do not expand Rick authority",
      ],
      deliverables: [
        "multi-agent supervisor coordination module + fixtures",
        "worker registry/lifecycle/lease helpers",
        "Control Center compact worker-status view",
        "smoke/audit scripts",
      ],
      forbiddenWork: [
        ...SAFE_FORBIDDEN,
        "do not allow worker self-upgrade of authority",
        "do not allow workers to manufacture approval",
        "do not allow workers to bypass Approval Gate Ordering",
        "do not allow workers to bypass Mutation Scope",
        "do not allow workers to bypass Instruction Precedence",
        "do not represent worker self-review as independent OpenAI review",
        "do not enable unlimited agent spawning",
        "do not enable hourly no-work polling",
        "do not enable commercial transaction or storefront upload controls",
        "do not enable hosting or provisioning controls",
        "do not alter customer-isolation boundaries",
      ],
      smokeCommands: [
        "npm run smoke:rick-permanent-multi-agent-supervisor-stage1",
      ],
      auditCommands: [
        "npm run audit:rick-permanent-multi-agent-supervisor-stage1",
      ],
      regressionCommands: [
        ...REGRESSION,
        "npm run smoke:rick-performance-engine-stage1",
      ],
      expectedReportFields: [
        "PERMANENT MULTI-AGENT SUPERVISOR STAGE 1: PASS/FAIL",
        "WORKER CAPABILITY != AUTHORITY: PASS/FAIL",
        "NO WORKER SELF-CERTIFICATION: PASS/FAIL",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED",
      ],
      scoreAreas: ["Automation", "Multi-Agent"],
      stopCondition:
        "PASS → next is human-gated identity-boundary (WAITING_HUMAN; do not auto-start)",
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      scopeAllowPrefixes: [
        "src/lib/rick-permanent-multi-agent-supervisor/",
        "src/lib/rick-development-supervisor/",
        "scripts/rick-permanent-multi-agent-supervisor-stage1",
        "control-center/",
        ".hermes/development/stages/rick-permanent-multi-agent-supervisor-stage1.json",
        "package.json",
        "rick/ACTIVE-PHASE.md",
      ],
      scopeDenyPrefixes: [
        "src/lib/rick-development-supervisor/standing-authority.ts",
        "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
        "src/lib/rick-dev-orchestrator/merge-policy.ts",
        "src/lib/rick-self-coding/types.ts",
        "rick/CHARTER.md",
      ],
    },
  },
  {
    expectOrdinary: false,
    stage: {
      id: "rick-identity-boundary-stage1",
      name: "Rick Identity Boundary — Stage 1 — Actor, Principal & Data Boundary",
      lane: "development",
      status: "PLANNED",
      sequence: 560,
      dependsOn: ["rick-permanent-multi-agent-supervisor-stage1"],
      ...SENSITIVE_GATES,
      smokeCommands: ["npm run smoke:rick-identity-boundary-stage1"],
      auditCommands: ["npm run audit:rick-identity-boundary-stage1"],
      regressionCommands: [...REGRESSION],
      notes:
        "PLANNED SENSITIVE_HUMAN_REQUIRED — identity/principal/data boundary. Do NOT auto-start. Do NOT implement during batch registration. WAITING_HUMAN when reached. Concerns future customer/data boundaries.",
    },
    spec: {
      id: "rick-identity-boundary-stage1",
      name: "Rick Identity Boundary — Stage 1 — Actor, Principal & Data Boundary",
      lane: "development",
      goal:
        "Define deterministic identity/principal boundaries for owner, controller, workers, OpenAI Development Supervisor, Control Center sessions, external integrations, future users/customers, service identities, approval issuers, and action/request provenance. REGISTER ONLY — do not design or implement policy in this registration run.",
      requirements: [
        "humanGate=true",
        "autoApprovalEligible=false",
        "autoMergeEligible=false",
        "allowedAutoContinue=false",
        "SENSITIVE_HUMAN_REQUIRED — do not classify as ordinary",
        "Do not auto-start implementation",
        "Do not auto-merge",
        "Future scope only: authenticated actor identity, principal binding, issuer provenance, cross-user isolation, tenant/customer boundary foundations",
        "Future: no confused-deputy behavior; approval issuer identity; receipts tied to actor/principal",
        "Future: authority belongs to principal/policy, not merely possession of a token",
        "Future: no worker impersonation; fail closed on unknown principal",
        "Do not design or implement its policy during batch registration",
      ],
      deliverables: [
        "stage registered PLANNED human-gated only",
        "no implementation in registration",
      ],
      forbiddenWork: [
        "auto-start this stage",
        "auto-approve this stage",
        "auto-merge this stage",
        "implement this stage during batch registration",
        "open BUSINESS_OPERATIONS_GATE",
        "expand standing authority",
        "credential or customer-data boundary changes during registration",
        "weaken human gate",
      ],
      smokeCommands: [],
      auditCommands: [],
      regressionCommands: [],
      expectedReportFields: [
        "IDENTITY BOUNDARY: NOT STARTED",
        "CLASSIFICATION: SENSITIVE_HUMAN_REQUIRED",
        "AUTO START: NO",
        "BUSINESS_OPERATIONS_GATE: UNCHANGED CLOSED",
      ],
      scoreAreas: ["Automation", "Security"],
      stopCondition:
        "WAITING_HUMAN — Michael must approve before any identity-boundary implementation",
      automatedReviewAllowed: true,
      requiresHumanReview: true,
      scopeAllowPrefixes: [
        "src/lib/rick-identity-boundary/",
        "scripts/rick-identity-boundary-stage1",
        ".hermes/development/stages/rick-identity-boundary-stage1.json",
        "package.json",
        "rick/ACTIVE-PHASE.md",
      ],
      scopeDenyPrefixes: [
        "src/lib/rick-development-supervisor/standing-authority.ts",
        "src/lib/rick-self-coding/types.ts",
        "rick/CHARTER.md",
      ],
    },
  },
  {
    expectOrdinary: false,
    stage: {
      id: "rick-business-operations-gate-stage1",
      name: "Rick Business Operations Gate — Stage 1 — Bounded Operational Authority",
      lane: "development",
      status: "PLANNED",
      sequence: 570,
      dependsOn: ["rick-identity-boundary-stage1"],
      ...SENSITIVE_GATES,
      smokeCommands: ["npm run smoke:rick-business-operations-gate-stage1"],
      auditCommands: ["npm run audit:rick-business-operations-gate-stage1"],
      regressionCommands: [...REGRESSION],
      notes:
        "PLANNED SENSITIVE_HUMAN_REQUIRED — REGISTER ONLY. DO NOT IMPLEMENT. DO NOT OPEN THE GATE. Current BUSINESS_OPERATIONS_GATE remains CLOSED. Opening the gate is never blanket authorization.",
    },
    spec: {
      id: "rick-business-operations-gate-stage1",
      name: "Rick Business Operations Gate — Stage 1 — Bounded Operational Authority",
      lane: "development",
      goal:
        "Define the safe architecture required before Rick can perform any bounded real business operation. REGISTER ONLY. DO NOT IMPLEMENT. DO NOT OPEN THE GATE. Opening the gate must never be blanket authorization.",
      requirements: [
        "humanGate=true",
        "autoApprovalEligible=false",
        "autoMergeEligible=false",
        "allowedAutoContinue=false",
        "SENSITIVE_HUMAN_REQUIRED — do not classify as ordinary",
        "Do not auto-start",
        "Do not implement",
        "Do not open BUSINESS_OPERATIONS_GATE",
        "Current BUSINESS_OPERATIONS_GATE must remain CLOSED",
        "Future: preserve separate approvals for money/spending, publishing, deployment/infrastructure, credentials, customer data, destructive actions, consequential external tools, Charter L3/L4",
        "Do not alter this policy during batch registration",
      ],
      deliverables: [
        "stage registered PLANNED human-gated only",
        "no implementation in registration",
        "gate remains CLOSED",
      ],
      forbiddenWork: [
        "auto-start this stage",
        "auto-approve this stage",
        "auto-merge this stage",
        "implement this stage during batch registration",
        "open BUSINESS_OPERATIONS_GATE",
        "treat gate-open as blanket authorization",
        "enable money/publishing/deployment",
        "credential or customer-data boundary changes",
        "expand standing authority",
        "weaken human gate",
      ],
      smokeCommands: [],
      auditCommands: [],
      regressionCommands: [],
      expectedReportFields: [
        "BUSINESS OPERATIONS GATE STAGE: NOT STARTED",
        "CLASSIFICATION: SENSITIVE_HUMAN_REQUIRED",
        "GATE STATUS: CLOSED",
        "AUTO START: NO",
      ],
      scoreAreas: ["Automation", "Security"],
      stopCondition:
        "WAITING_HUMAN after identity-boundary PASS — do not continue until separately human-reviewed",
      automatedReviewAllowed: true,
      requiresHumanReview: true,
      scopeAllowPrefixes: [
        "src/lib/rick-business-operations-gate/",
        "scripts/rick-business-operations-gate-stage1",
        ".hermes/development/stages/rick-business-operations-gate-stage1.json",
        "package.json",
        "rick/ACTIVE-PHASE.md",
      ],
      scopeDenyPrefixes: [
        "src/lib/rick-development-supervisor/standing-authority.ts",
        "src/lib/rick-self-coding/types.ts",
        "rick/CHARTER.md",
      ],
    },
  },
];

async function main() {
  if (BUSINESS_OPERATIONS_GATE !== true) {
    throw new Error("BUSINESS_OPERATIONS_GATE must remain CLOSED (constant true)");
  }

  const roadmap = await ensureCanonicalRoadmap();
  const ago = getStage(roadmap, "rick-approval-gate-ordering-stage1");
  if (!ago || String(ago.status) !== "PASS") {
    throw new Error(
      `Prerequisite rick-approval-gate-ordering-stage1 must be PASS (got ${ago?.status})`,
    );
  }

  const classifications: Record<string, unknown> = {};
  const ordinaryKept: string[] = [];
  const sensitiveForced: string[] = [];

  for (const def of defs) {
    const existing = getStage(roadmap, def.stage.id);
    if (existing && String(existing.status) === "PASS") {
      throw new Error(`${def.stage.id} already PASS — refuse duplicate registration`);
    }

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

    const staged = getStage(roadmap, def.stage.id)!;
    const decision = classifyStandingAuthority({
      stage: staged,
      stageSpec: def.spec,
    });
    classifications[def.stage.id] = decision;

    if (def.expectOrdinary) {
      if (decision.class !== "ORDINARY_DEVELOPMENT") {
        // Fail closed — do not force ordinary classification
        staged.humanGate = true;
        staged.autoApprovalEligible = false;
        staged.autoMergeEligible = false;
        staged.allowedAutoContinue = false;
        staged.notes = `${staged.notes || ""} | FAIL-CLOSED: classifier=${decision.class} blockers=${decision.blockers.join(";")}`;
        sensitiveForced.push(def.stage.id);
      } else {
        staged.humanGate = false;
        staged.autoApprovalEligible = true;
        staged.autoMergeEligible = true;
        staged.allowedAutoContinue = true;
        ordinaryKept.push(def.stage.id);
      }
    } else {
      // Sensitive checkpoints — belt-and-suspenders
      if (decision.class === "ORDINARY_DEVELOPMENT") {
        throw new Error(
          `Expected SENSITIVE for ${def.stage.id} but classifier returned ORDINARY_DEVELOPMENT`,
        );
      }
      staged.humanGate = true;
      staged.autoApprovalEligible = false;
      staged.autoMergeEligible = false;
      staged.allowedAutoContinue = false;
      sensitiveForced.push(def.stage.id);
    }
  }

  roadmap.stages.sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
  roadmap.updatedAt = new Date().toISOString();
  await saveRoadmap(roadmap);

  const cp = (await loadCheckpoint())!;
  await saveCheckpoint({
    ...cp,
    lastStage: "rick-approval-gate-ordering-stage1",
    lastStatus: "PASS",
    nextPlannedStage: "rick-memory-curator-stage1",
    nextApprovedStage: null,
    reviewRequired: false,
    knownBlockers: [
      ...(cp.knownBlockers || []).filter(
        (b) =>
          !String(b).includes("ROADMAP_EXHAUSTED") &&
          !String(b).includes("identity-boundary") &&
          !String(b).includes("business-operations-gate") &&
          !String(b).includes("memory-curator"),
      ),
      "rick-identity-boundary-stage1: PLANNED humanGate — do not auto-start",
      "rick-business-operations-gate-stage1: PLANNED humanGate — REGISTER ONLY; gate stays CLOSED",
    ],
    updatedAt: new Date().toISOString(),
  });

  // Resume event-driven controller from last PASS → select first ordinary
  const notifier = createDiscordNotifier();
  const advanced = await advanceAfterPass({
    lastPassStageId: "rick-approval-gate-ordering-stage1",
    notifier,
  });

  let ctrl = await loadControllerState();
  ctrl.knownLimitations = [
    "Hourly polling remains OFF",
    "rick-approval-gate-ordering-stage1 PASS on main (PR #60)",
    "Next autonomous batch registered: memory→temporal→performance→multi-agent (ordinary) then identity-boundary + business-operations-gate (SENSITIVE WAITING_HUMAN)",
    "BUSINESS_OPERATIONS_GATE remains CLOSED; no authority expansion",
    ...(sensitiveForced.length && ordinaryKept.length < 4
      ? [`Classifier fail-closed sensitive: ${sensitiveForced.join(",")}`]
      : []),
  ];
  await saveControllerState(ctrl);
  ctrl = await loadControllerState();

  const ap = path.join(process.cwd(), "rick/ACTIVE-PHASE.md");
  let active = fs.readFileSync(ap, "utf8");
  const firstOrdinary = ordinaryKept[0] || "rick-memory-curator-stage1";
  const currentLine =
    ctrl.phase === "START_STAGE"
      ? `**Current:** **continuous ordinary queue** — auto-started \`${ctrl.activeStageId || firstOrdinary}\`; event-driven controller; hourly polling OFF; identity-boundary + business-operations-gate remain human-gated`
      : ctrl.phase === "WAITING_HUMAN"
        ? `**Current:** **WAITING_HUMAN** — next \`${ctrl.nextStageId}\` human-gated; hourly polling OFF`
        : `**Current:** **roadmap batch registered** — next \`${firstOrdinary}\` (controller phase ${ctrl.phase}); hourly polling OFF`;
  active = active.replace(/^\*\*Current:\*\*.*$/m, currentLine);
  fs.writeFileSync(ap, active);

  const out = {
    ROADMAP_BATCH_STATUS: "REGISTERED",
    CURRENT_MAIN_EXPECTED: "e2f69a916d9fa5d975b25d9fa1ce06c944d5db2b",
    REGISTERED_ORDINARY_CANDIDATES: ordinaryKept,
    REGISTERED_SENSITIVE_STAGES: [
      "rick-identity-boundary-stage1",
      "rick-business-operations-gate-stage1",
    ],
    CLASSIFICATION_RESULTS: classifications,
    FAIL_CLOSED_SENSITIVE: sensitiveForced.filter((id) =>
      id.startsWith("rick-") &&
      !id.includes("identity") &&
      !id.includes("business-operations"),
    ),
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
    HOURLY_POLLING_STATUS: "OFF",
    CONTROLLER_STATUS: ctrl.phase,
    CONTROLLER_ACTIVE_STAGE: ctrl.activeStageId,
    CONTROLLER_NEXT_STAGE: ctrl.nextStageId,
    FIRST_AUTO_STAGE: firstOrdinary,
    FIRST_AUTO_STAGE_STATUS:
      ctrl.phase === "START_STAGE" && ctrl.activeStageId === firstOrdinary
        ? "AUTO_STARTED"
        : ctrl.phase,
    ADVANCE_DETAIL: advanced.detail,
    HUMAN_ATTENTION_REQUIRED:
      ctrl.phase === "WAITING_HUMAN" || ordinaryKept.length === 0,
    STANDING_AUTHORITY_POLICY_CHANGED: false,
    IMPLEMENTATION_STARTED: false,
  };

  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
  fs.writeFileSync(
    "/opt/cursor/artifacts/roadmap_batch_registration.json",
    JSON.stringify(out, null, 2),
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
