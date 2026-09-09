/**
 * Canonical roadmap seed + helpers.
 * Never infer APPROVED from PLANNED.
 */
import type {
  BuildRoadmap,
  RoadmapStage,
  Scorecard,
  StageSpec,
  StageStatus,
} from "./contracts";
import {
  loadRoadmap,
  saveRoadmap,
  saveScorecard,
  saveStageSpec,
} from "./persistence";

function now(): string {
  return new Date().toISOString();
}

function stage(
  partial: Omit<RoadmapStage, "smokeCommands" | "auditCommands" | "regressionCommands" | "stopConditions" | "stageSpecRef"> &
    Partial<
      Pick<
        RoadmapStage,
        | "smokeCommands"
        | "auditCommands"
        | "regressionCommands"
        | "stopConditions"
        | "stageSpecRef"
        | "deferredReason"
        | "deferredPriority"
        | "notes"
        | "reviewCompleted"
        | "reviewApproved"
        | "automatedReviewAllowed"
        | "requiresHumanReview"
        | "autoApprovalEligible"
        | "autoMergeEligible"
        | "humanGate"
      >
    >,
): RoadmapStage {
  return {
    smokeCommands: partial.smokeCommands ?? [],
    auditCommands: partial.auditCommands ?? [],
    regressionCommands: partial.regressionCommands ?? [],
    stopConditions: partial.stopConditions ?? [],
    stageSpecRef: partial.stageSpecRef ?? `stages/${partial.id}.json`,
    deferredReason: partial.deferredReason,
    deferredPriority: partial.deferredPriority,
    notes: partial.notes,
    reviewCompleted: partial.reviewCompleted,
    reviewApproved: partial.reviewApproved,
    automatedReviewAllowed: partial.automatedReviewAllowed,
    requiresHumanReview: partial.requiresHumanReview,
    // Stage 2.2 defaults — fail closed; only synthetic fixtures opt in explicitly
    autoApprovalEligible: partial.autoApprovalEligible ?? false,
    autoMergeEligible: partial.autoMergeEligible ?? false,
    humanGate: partial.humanGate ?? false,
    id: partial.id,
    name: partial.name,
    lane: partial.lane,
    status: partial.status,
    sequence: partial.sequence,
    dependsOn: partial.dependsOn,
    reviewAfter: partial.reviewAfter,
    allowedAutoContinue: partial.allowedAutoContinue,
    hardwareGate: partial.hardwareGate,
    externalSetupGate: partial.externalSetupGate,
    moneyGate: partial.moneyGate,
  };
}

function booksSpec(id: string, name: string, goal: string): StageSpec {
  return {
    id,
    name,
    lane: "books",
    goal,
    requirements: ["Prior books stage PASS", "No manuscript prose"],
    deliverables: ["Domain modules", "smoke/audit", "reports"],
    forbiddenWork: [
      "chapter prose",
      "manuscript",
      "KDP",
      "publish",
      "spend",
      "200B work",
    ],
    smokeCommands: [`npm run smoke:${id}`],
    auditCommands: [`npm run audit:${id}`],
    regressionCommands: [
      "npm run smoke:autonomy-enforcement",
      "npm run audit:cyber-stage1",
    ],
    expectedReportFields: ["PASS/FAIL", "DISABLED gates"],
    scoreAreas: ["Books Planning", "Books Overall"],
    stopCondition: "Michael + ChatGPT review before next books stage",
    scopeAllowPrefixes: ["src/lib/rick-books/", "scripts/rick-books-", "control-deck/"],
    scopeDenyPrefixes: ["src/lib/rick-cyber/policy", "src/lib/rick-autonomy/"],
  };
}

export function buildDefaultRoadmap(): BuildRoadmap {
  const stages: RoadmapStage[] = [
    // Completed verified stack (honest PASS — not re-run by default)
    stage({
      id: "eyes-research-stack",
      name: "Eyes / Research stack (verified)",
      lane: "research",
      status: "PASS",
      sequence: 10,
      dependsOn: [],
      reviewAfter: false,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      notes: "Completed through current verified Eyes/research stages",
    }),
    stage({
      id: "opportunity-scout-stage1",
      name: "Opportunity Scout Stage 1",
      lane: "research",
      status: "PASS",
      sequence: 20,
      dependsOn: [],
      reviewAfter: false,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
    }),
    stage({
      id: "research-cost-opt-stage1",
      name: "Research Cost Optimization Stage 1",
      lane: "research",
      status: "PASS",
      sequence: 25,
      dependsOn: [],
      reviewAfter: false,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
    }),
    stage({
      id: "feedback-loops-stage1",
      name: "Feedback Loops Stage 1",
      lane: "automation",
      status: "PASS",
      sequence: 30,
      dependsOn: [],
      reviewAfter: false,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
    }),
    stage({
      id: "execution-engine-stage1",
      name: "Execution Engine Stage 1",
      lane: "software",
      status: "PASS",
      sequence: 40,
      dependsOn: [],
      reviewAfter: false,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
    }),
    stage({
      id: "software-factory-stage1",
      name: "Software Factory Stage 1",
      lane: "software",
      status: "PASS",
      sequence: 50,
      dependsOn: [],
      reviewAfter: false,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
    }),
    stage({
      id: "software-verification-stage2",
      name: "Software Verification Stage 2",
      lane: "software",
      status: "PASS",
      sequence: 60,
      dependsOn: [],
      reviewAfter: false,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
    }),
    stage({
      id: "multi-agent-stage1",
      name: "Multi-Agent Workers Stage 1",
      lane: "automation",
      status: "PASS",
      sequence: 70,
      dependsOn: [],
      reviewAfter: false,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
    }),
    stage({
      id: "analytics-engine-stage1",
      name: "Analytics Engine Stage 1",
      lane: "analytics",
      status: "PASS",
      sequence: 80,
      dependsOn: [],
      reviewAfter: false,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
    }),
    stage({
      id: "control-deck-analytics-bridge-stage1",
      name: "Control Deck Analytics Bridge Stage 1",
      lane: "analytics",
      status: "PASS",
      sequence: 90,
      dependsOn: [],
      reviewAfter: false,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
    }),
    stage({
      id: "control-deck-live-connectors-stage2",
      name: "Control Deck Live Read Connectors Stage 2",
      lane: "analytics",
      status: "PASS",
      sequence: 100,
      dependsOn: [],
      reviewAfter: false,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
    }),
    stage({
      id: "youtube-live-acceptance",
      name: "YouTube live acceptance",
      lane: "analytics",
      status: "PASS",
      sequence: 110,
      dependsOn: [],
      reviewAfter: false,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
    }),
    stage({
      id: "tiktok-live-acceptance",
      name: "TikTok live acceptance",
      lane: "analytics",
      status: "PASS",
      sequence: 120,
      dependsOn: [],
      reviewAfter: false,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
    }),
    stage({
      id: "ad-intelligence-stage1",
      name: "Ad Intelligence Stage 1",
      lane: "ad_intelligence",
      status: "PASS",
      sequence: 130,
      dependsOn: [],
      reviewAfter: false,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      notes: "Recommendation-only; no ad execution",
    }),
    // Books
    stage({
      id: "books-stage1",
      name: "Rick Books Stage 1 — Market Intelligence",
      lane: "books",
      status: "PASS",
      sequence: 200,
      dependsOn: [],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      smokeCommands: ["npm run smoke:books-stage1"],
      auditCommands: ["npm run audit:books-stage1"],
    }),
    stage({
      id: "books-stage2",
      name: "Rick Books Stage 2 — Author Interview & Blueprint",
      lane: "books",
      status: "PASS",
      sequence: 210,
      dependsOn: ["books-stage1"],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      smokeCommands: ["npm run smoke:books-stage2"],
      auditCommands: ["npm run audit:books-stage2"],
    }),
    stage({
      id: "books-stage3",
      name: "Rick Books Stage 3 — Book Bible & Long-Form Continuity",
      lane: "books",
      status: "PASS",
      sequence: 220,
      dependsOn: ["books-stage2"],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      reviewCompleted: true,
      reviewApproved: true,
      smokeCommands: ["npm run smoke:books-stage3"],
      auditCommands: ["npm run audit:books-stage3"],
      regressionCommands: [
        "npm run smoke:books-stage1",
        "npm run smoke:books-stage2",
        "npm run smoke:autonomy-enforcement",
        "npm run audit:cyber-stage1",
      ],
      notes:
        "PASS — completed and independently reviewed. Do NOT rerun. Do NOT treat as next runnable stage.",
    }),
    stage({
      id: "books-stage4",
      name: "Rick Books Stage 4 — Drafting Factory",
      lane: "books",
      status: "PASS",
      sequence: 230,
      dependsOn: ["books-stage3"],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      reviewCompleted: true,
      reviewApproved: true,
      automatedReviewAllowed: true,
      smokeCommands: ["npm run smoke:books-stage4"],
      auditCommands: ["npm run audit:books-stage4"],
      regressionCommands: [
        "npm run smoke:books-stage1",
        "npm run smoke:books-stage2",
        "npm run smoke:books-stage3",
        "npm run smoke:autonomy-enforcement",
        "npm run audit:cyber-stage1",
      ],
      notes:
        "PASS — reviewCompleted+reviewApproved. Do NOT rerun. Stage 5 APPROVED for editorial.",
    }),
    stage({
      id: "books-stage5",
      name: "Rick Books Stage 5 — Editorial System",
      lane: "books",
      status: "PASS",
      sequence: 240,
      dependsOn: ["books-stage4"],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      smokeCommands: ["npm run smoke:books-stage5"],
      auditCommands: ["npm run audit:books-stage5"],
      regressionCommands: [
        "npm run smoke:books-stage1",
        "npm run smoke:books-stage2",
        "npm run smoke:books-stage3",
        "npm run smoke:books-stage4",
        "npm run smoke:autonomy-enforcement",
        "npm run audit:cyber-stage1",
      ],
      reviewCompleted: true,
      reviewApproved: true,
      notes:
        "PASS — Editorial System + reviewApproved. EDIT != CANON until ACCEPT. Do not rerun.",
    }),
    stage({
      id: "dev-automation-bridge-stage1",
      name: "Rick Development Automation Bridge Stage 1 — Auto-Review",
      lane: "development",
      status: "PASS",
      sequence: 15,
      dependsOn: ["dev-orchestrator-stage1"],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      reviewCompleted: true,
      reviewApproved: true,
      smokeCommands: ["npm run smoke:dev-automation-bridge-stage1"],
      auditCommands: ["npm run audit:dev-automation-bridge-stage1"],
      regressionCommands: [
        "npm run smoke:autonomy-enforcement",
        "npm run audit:cyber-stage1",
      ],
      notes:
        "PASS — Auto-review bridge complete. Fail closed; cannot invent next-stage approvals; money/publish/deploy still human-gated. Do not rerun unless repairing.",
    }),
    stage({
      id: "automation-test-safe-stage",
      name: "Automation Test — Safe Synthetic Stage",
      lane: "development",
      status: "PASS",
      sequence: 16,
      dependsOn: ["dev-automation-bridge-stage1"],
      reviewAfter: false,
      allowedAutoContinue: true,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      reviewCompleted: true,
      reviewApproved: true,
      smokeCommands: ["fixture:smoke"],
      auditCommands: ["fixture:audit"],
      notes:
        "PASS / TEST_ONLY — Synthetic acceptance fixture for Dev Automation Stage 2/2.1. Executed successfully (run_automation-test-safe-stage_mtu2rrfe_qtw1). Not a real development stage. Do not treat as next planned work. Do not rerun unless repairing automation tests.",
    }),
    stage({
      id: "automation-test-money-stage",
      name: "Automation Test — Money Gate Negative",
      lane: "development",
      status: "COMPLETE",
      sequence: 17,
      dependsOn: ["automation-test-safe-stage"],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: true,
      automatedReviewAllowed: false,
      requiresHumanReview: true,
      reviewCompleted: true,
      reviewApproved: false,
      smokeCommands: ["fixture:smoke"],
      auditCommands: ["fixture:audit"],
      notes:
        "COMPLETE / TEST_ONLY — Negative money-gate fixture for auto-review acceptance. Not a real development stage. Do not approve or execute as roadmap work.",
    }),
    stage({
      id: "dev-automation-live-acceptance",
      name: "Rick Development Automation Live Acceptance",
      lane: "development",
      status: "PASS",
      sequence: 18,
      dependsOn: ["dev-automation-bridge-stage1"],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      reviewCompleted: true,
      reviewApproved: true,
      smokeCommands: ["npm run smoke:dev-automation-live-acceptance"],
      auditCommands: ["npm run audit:dev-automation-live-acceptance"],
      regressionCommands: [
        "npm run smoke:autonomy-enforcement",
        "npm run audit:cyber-stage1",
      ],
      notes:
        "PASS — Live Acceptance complete. Discord live NOT VERIFIED in cloud without webhook. Books Stage 6 APPROVED for publishing prep. Do not rerun unless repairing.",
    }),

    stage({
      id: "dev-automation-stage2",
      name: "Rick Development Automation Stage 2 — Persistent Unattended Loop",
      lane: "development",
      status: "PASS",
      sequence: 19,
      dependsOn: ["dev-automation-live-acceptance"],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      reviewCompleted: true,
      reviewApproved: true,
      autoApprovalEligible: false,
      autoMergeEligible: false,
      smokeCommands: ["npm run smoke:dev-automation-stage2"],
      auditCommands: ["npm run audit:dev-automation-stage2"],
      regressionCommands: [
        "npm run smoke:dev-orchestrator-stage1",
        "npm run smoke:dev-automation-bridge-stage1",
        "npm run smoke:autonomy-enforcement",
        "npm run audit:cyber-stage1",
      ],
      notes:
        "PASS — Persistent unattended loop. Chat-independent resume, fresh-main sync, pending review/approval, Discord dedupe, quota recovery. Books Stage 7 NOT EXECUTED. reviewAfter=true STOP for Michael + ChatGPT.",
    }),

    // Stage 2.2 synthetic fixtures ONLY — not real business stages.
    // Sequences 191–193 sit in the test gap before books; dependOn is authoritative.
    // Landed PASS/COMPLETE TEST_ONLY — preserved for audit/history; not active progression.
    stage({
      id: "automation-safe-stage-a",
      name: "Automation Safe Fixture Stage A",
      lane: "development",
      status: "PASS",
      sequence: 191,
      dependsOn: ["dev-automation-stage2"],
      reviewAfter: false,
      allowedAutoContinue: true,
      autoApprovalEligible: true,
      autoMergeEligible: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      humanGate: false,
      reviewCompleted: true,
      reviewApproved: true,
      smokeCommands: ["fixture:smoke"],
      auditCommands: ["fixture:audit"],
      notes:
        "PASS / TEST_ONLY — Stage 2.2 synthetic safe fixture A. Internal engineering only. Not a real development stage. Do not treat as next planned work. Do not rerun unless repairing automation tests.",
    }),
    stage({
      id: "automation-safe-stage-b",
      name: "Automation Safe Fixture Stage B",
      lane: "development",
      status: "PASS",
      sequence: 192,
      dependsOn: ["automation-safe-stage-a"],
      reviewAfter: false,
      allowedAutoContinue: true,
      autoApprovalEligible: true,
      autoMergeEligible: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      humanGate: false,
      reviewCompleted: true,
      reviewApproved: true,
      smokeCommands: ["fixture:smoke"],
      auditCommands: ["fixture:audit"],
      notes:
        "PASS / TEST_ONLY — Stage 2.2 synthetic safe fixture B. Internal engineering only. Not a real development stage. Do not treat as next planned work. Do not rerun unless repairing automation tests.",
    }),
    stage({
      id: "automation-safe-automerge-fixture",
      name: "Automation Safe Auto-Merge Fixture",
      lane: "development",
      status: "COMPLETE",
      sequence: 193,
      dependsOn: ["automation-safe-stage-b"],
      reviewAfter: false,
      allowedAutoContinue: false,
      autoApprovalEligible: true,
      autoMergeEligible: true,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      humanGate: false,
      reviewCompleted: true,
      reviewApproved: true,
      smokeCommands: ["fixture:smoke"],
      auditCommands: ["fixture:audit"],
      notes:
        "COMPLETE / TEST_ONLY — Extremely narrow auto-merge eligible fixture (docs/report-only class). Used by Stage 2.3 safe auto-merge activation. Not a real development stage. Do not treat as next planned work. Default production stages remain autoMergeEligible=false.",
    }),

    stage({
      id: "books-stage6",
      name: "Rick Books Stage 6 — Publishing Prep",
      lane: "books",
      status: "APPROVED",
      sequence: 250,
      dependsOn: ["books-stage5"],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      smokeCommands: ["npm run smoke:books-stage6"],
      auditCommands: ["npm run audit:books-stage6"],
      regressionCommands: [
        "npm run smoke:books-stage5",
        "npm run smoke:books-stage4",
        "npm run smoke:autonomy-enforcement",
        "npm run audit:cyber-stage1",
      ],
      notes:
        "APPROVED — Publishing Prep only. PUBLISHING PREP != PUBLISHING. KDP/retailer writes/spend/deploy DISABLED. reviewAfter=true STOP.",
    }),
    stage({
      id: "books-stage7",
      name: "Rick Books Stage 7 — End-to-End Book Factory Acceptance",
      lane: "books",
      status: "PASS",
      sequence: 260,
      dependsOn: ["books-stage6"],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      automatedReviewAllowed: true,
      requiresHumanReview: false,
      reviewCompleted: true,
      reviewApproved: true,
      smokeCommands: ["npm run smoke:books-stage7"],
      auditCommands: ["npm run audit:books-stage7"],
      regressionCommands: [
        "npm run smoke:books-stage1",
        "npm run smoke:books-stage2",
        "npm run smoke:books-stage3",
        "npm run smoke:books-stage4",
        "npm run smoke:books-stage5",
        "npm run smoke:books-stage6",
        "npm run smoke:autonomy-enforcement",
        "npm run audit:cyber-stage1",
      ],
      notes:
        "PASS / COMPLETED — Pipeline acceptance PASS (run_books-stage7_mtu4ro0y_0h6o; wake_b7424ad4648e; PR #23 cursor/books-stage7-acceptance-8ad3). OpenAI review APPROVE. Deterministic validation PASS. Security PASS. Autonomy PASS. PIPELINE ACCEPTANCE: PASS. REAL LIVE LONG-FORM ACCEPTANCE: NOT PROVEN. LIVE MODEL GENERATION: FAIL. WORD COUNT: 200. CHAPTER COUNT: 2. Do not inflate into real long-form book acceptance. Do not rerun unless repairing. Publishing/spend/deploy DISABLED. Do not start learning-system-phase-a.",
    }),
    // Deferred
    stage({
      id: "etsy-stage2-2",
      name: "Etsy Stage 2.2 — Live Acceptance",
      lane: "etsy",
      status: "DEFERRED",
      sequence: 900,
      dependsOn: [],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: true,
      moneyGate: false,
      deferredReason: "NO_ACTIVE_ETSY_SHOP",
      deferredPriority: "LAST",
    }),
    stage({
      id: "meta-live-acceptance",
      name: "Meta live acceptance",
      lane: "meta",
      status: "DEFERRED",
      sequence: 910,
      dependsOn: [],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: true,
      moneyGate: false,
      deferredReason: "BUSINESS_RESTRICTION",
      deferredPriority: "VERY_LAST",
    }),
    // Learning
    stage({
      id: "learning-system-phase-a",
      name: "Rick Learning System Phase A — model-agnostic architecture",
      lane: "learning_system",
      status: "PASS",
      sequence: 300,
      dependsOn: [],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      reviewCompleted: true,
      reviewApproved: true,
      smokeCommands: ["npm run smoke:learning-system-phase-a"],
      auditCommands: ["npm run audit:learning-system-phase-a"],
      regressionCommands: [
        "npm run smoke:dev-automation-stage2",
        "npm run smoke:dev-automation-stage2-1",
        "npm run smoke:dev-automation-stage2-2",
        "npm run smoke:dev-automation-stage2-3",
        "npm run smoke:dev-openai-cursor-bridge-stage1",
        "npm run smoke:autonomy-enforcement",
        "npm run security:regression",
        "npm run smoke:research-cost-stage1",
      ],
      notes:
        "PASS / COMPLETED — Model-agnostic learning architecture PASS (PR #28 c91f336; OpenAI review APPROVE rev_9ce10f42f6d64838; RICK_LEARNING_SYSTEM_PHASE_A_REPORT.md / RICK_LEARNING_SYSTEM_PHASE_A_AUDIT.md). Deterministic validation PASS. Security PASS. Autonomy PASS. Smoke/audit PASS. Autonomous self-promotion BLOCKED. Phase B executed: NO. Hardware required: NO. Do not rerun. Do not start learning-system-phase-b. Publishing/spend/deploy DISABLED. reviewAfter=true STOP.",
    }),
    stage({
      id: "learning-system-phase-b",
      name: "Rick Learning System Phase B — heavy LoRA/QLoRA / 200B",
      lane: "learning_system",
      status: "DEFERRED",
      sequence: 310,
      dependsOn: ["learning-system-phase-a"],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: true,
      externalSetupGate: false,
      moneyGate: false,
      deferredReason: "HARDWARE_NOT_CONFIRMED",
      deferredPriority: "HARDWARE",
      notes: "200B-specific + local GPU training — deferred until hardware confirmed",
    }),
    // Virtual creator (planned only)
    stage({
      id: "virtual-creator-character-engine",
      name: "Virtual Creator — Character Engine",
      lane: "virtual_creator",
      status: "PLANNED",
      sequence: 400,
      dependsOn: [],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
    }),
    stage({
      id: "virtual-creator-content-factory",
      name: "Virtual Creator — Content Factory",
      lane: "virtual_creator",
      status: "PLANNED",
      sequence: 410,
      dependsOn: ["virtual-creator-character-engine"],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
    }),
    stage({
      id: "dev-orchestrator-stage1",
      name: "Development Orchestrator Stage Runner V1",
      lane: "development",
      status: "PASS",
      sequence: 1,
      dependsOn: [],
      reviewAfter: true,
      allowedAutoContinue: false,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      reviewCompleted: true,
      reviewApproved: true,
      smokeCommands: ["npm run smoke:dev-orchestrator-stage1"],
      auditCommands: ["npm run audit:dev-orchestrator-stage1"],
      notes: "PASS — orchestrator built; awaiting next stage approval (none yet)",
    }),
  ];

  return {
    roadmapVersion: 1,
    updatedAt: now(),
    /** No runnable APPROVED stage — last completed books work was Stage 3 */
    currentStageId: null,
    hardwareConfirmed: false,
    infrastructureMoneyGateCleared: false,
    maxStagesPerRunDefault: 1,
    maxStagesHardCap: 5,
    maxRepairAttemptsDefault: 2,
    stages: stages.sort((a, b) => a.sequence - b.sequence),
  };
}

export function buildDefaultScorecard(): Scorecard {
  const mk = (capability: string, score: number, stage: string, notes: string) => ({
    capability,
    score,
    lastVerifiedStage: stage,
    updatedAt: now(),
    evidence: [`Verified at ${stage}`],
    notes,
  });
  return {
    version: 1,
    updatedAt: now(),
    scores: [
      mk("Books Market Research", 78, "books-stage1", "Stage 1 PASS"),
      mk("Books Planning", 72, "books-stage2", "Stage 2 PASS"),
      mk(
        "Books Continuity",
        76,
        "books-stage3",
        "Stage 3 PASS + review approved — do not rerun",
      ),
      mk(
        "Books Overall",
        84,
        "books-stage5",
        "Stage 5 Editorial — EDIT!=CANON until ACCEPT; Stage 6 NOT APPROVED; publish/KDP DISABLED",
      ),
      mk(
        "Books Drafting",
        80,
        "books-stage4",
        "Scene/chapter factory with DRAFT!=CANON; independent verify",
      ),
      mk(
        "Books Editorial",
        78,
        "books-stage5",
        "Editorial propose→verify→accept; worker separation; detectors",
      ),
      mk("Business Strategy", 90, "opportunity-scout-stage1", ""),
      mk("Automation", 84, "multi-agent-stage1", ""),
      mk("Multi-Agent", 66, "multi-agent-stage1", ""),
      mk("Research", 85, "eyes-research-stack", ""),
      mk("Feedback Loops", 89, "feedback-loops-stage1", ""),
      mk("Ad Intelligence", 70, "ad-intelligence-stage1", "Recommendation-only"),
    ],
  };
}

export async function ensureCanonicalRoadmap(
  force = false,
): Promise<BuildRoadmap> {
  const existing = force ? null : await loadRoadmap();
  if (existing) return existing;
  const roadmap = buildDefaultRoadmap();
  // Books Stage 3 PASS (reviewed). No next APPROVED stage until Michael approves Stage 4+.
  await saveRoadmap(roadmap);
  await saveScorecard(buildDefaultScorecard());
  await saveStageSpec({
    ...booksSpec(
      "books-stage3",
      "Rick Books Stage 3 — Book Bible & Long-Form Continuity",
      "Book Bible + long-form continuity — COMPLETED / PASS (reviewed)",
    ),
    stopCondition:
      "COMPLETED — review approved. Do not rerun. Stage 4 remains PLANNED/not approved.",
  });
  await saveStageSpec({
    id: "books-stage4",
    name: "Rick Books Stage 4 — Drafting Factory",
    lane: "books",
    goal:
      "Draft scenes/chapters under continuity context (DRAFT != CANON). Publish/KDP/spend/deploy/full-book-one-shot remain DISABLED. PASS + reviewed.",
    requirements: [
      "Books Stage 3 PASS + READY_FOR_DRAFTING_FACTORY bible",
      "Independent verify worker (no self-approve)",
      "Bounded repair loops",
      "Accept only mutates Stage 3 canon",
    ],
    deliverables: [
      "Scene/chapter drafting factory",
      "Tool/worker/consequence wiring",
      "Control Deck draft lifecycle views",
      "smoke/audit",
    ],
    forbiddenWork: [
      "autonomous publishing",
      "KDP / retailer actions",
      "ad spend / money",
      "production deploy",
      "full-book one-shot",
      "Stage 5 editorial",
    ],
    smokeCommands: ["npm run smoke:books-stage4"],
    auditCommands: ["npm run audit:books-stage4"],
    regressionCommands: [
      "npm run smoke:books-stage1",
      "npm run smoke:books-stage2",
      "npm run smoke:books-stage3",
      "npm run smoke:autonomy-enforcement",
      "npm run audit:cyber-stage1",
    ],
    expectedReportFields: [
      "PASS/FAIL",
      "DRAFT != CANON",
      "DISABLED gates",
    ],
    scoreAreas: ["Books Planning", "Books Overall"],
    stopCondition:
      "COMPLETED — review approved. Stage 5 remains PLANNED / NOT APPROVED. Do not begin Stage 5.",
    automatedReviewAllowed: true,
    scopeAllowPrefixes: [
      "src/lib/rick-books/",
      "scripts/rick-books-",
      "control-deck/",
    ],
    scopeDenyPrefixes: ["src/lib/rick-cyber/policy"],
  });
  await saveStageSpec({
    id: "dev-automation-bridge-stage1",
    name: "Rick Development Automation Bridge Stage 1 — Auto-Review",
    lane: "development",
    goal:
      "Auto-Review Bridge — structured review requests/decisions, fail-closed provider, roadmap apply without inventing next-stage approvals",
    requirements: [
      "dev-orchestrator-stage1 PASS",
      "Fail closed on timeout/malformed/unknown",
      "AI cannot override human/money/publish/deploy/hardware gates",
      "Idempotent on inputHash+policyVersion",
    ],
    deliverables: [
      "src/lib/rick-dev-review/*",
      "Fixture + Unconfigured + Env stub providers",
      "roadmap-bridge MODE A/B",
      ".hermes/development/reviews/ persistence",
      "Control Deck review read-model",
      "smoke/audit",
    ],
    forbiddenWork: [
      "Books Stage 6",
      "invent PLANNED→APPROVED for future stages",
      "enable spend/publish/deploy",
      "runaway continue-until-done",
      "expose API keys",
    ],
    smokeCommands: ["npm run smoke:dev-automation-bridge-stage1"],
    auditCommands: ["npm run audit:dev-automation-bridge-stage1"],
    regressionCommands: [
      "npm run smoke:autonomy-enforcement",
      "npm run audit:cyber-stage1",
    ],
    expectedReportFields: [
      "PASS/FAIL matrix",
      "Books Stage 5 NOT APPROVED",
      "money stage HUMAN_REVIEW_REQUIRED",
    ],
    scoreAreas: ["Automation"],
    stopCondition: "reviewAfter=true — STOP. Do not begin Books Stage 5.",
    automatedReviewAllowed: true,
    requiresHumanReview: false,
    scopeAllowPrefixes: [
      "src/lib/rick-dev-orchestrator/",
      "src/lib/rick-dev-review/",
      "scripts/rick-dev-",
      "scripts/rick-automation",
      "control-deck/",
      ".hermes/development/",
    ],
    scopeDenyPrefixes: [
      "src/lib/rick-cyber/policy",
      "src/lib/rick-autonomy/gate",
    ],
  });
  await saveStageSpec({
    id: "dev-automation-live-acceptance",
    name: "Rick Development Automation Live Acceptance",
    lane: "development",
    goal:
      "Live acceptance plumbing for the Development Orchestrator: quota/rate-limit pause+resume, STOP packets, Discord/inbox notify — synthetic and harmless only",
    requirements: [
      "dev-automation-bridge-stage1 PASS",
      "No business/publish/spend/deploy work",
      "Books Stage 6 remains PLANNED / NOT APPROVED",
      "Live Discord delivery honestly reported as NOT VERIFIED when unconfigured",
    ],
    deliverables: [
      "quota-recovery.ts (detect/pause/resume)",
      "stage-runner PAUSED_RECOVERABLE wiring",
      "notification PAUSED_RECOVERABLE/USAGE_LIMIT/PROVIDER_QUOTA_EXHAUSTED/RATE_LIMITED results",
      "smoke/audit",
    ],
    forbiddenWork: [
      "Books Stage 6",
      "business/publish/spend/deploy actions",
      "claiming live Discord PASS without a configured webhook",
      "inventing next-stage approvals",
    ],
    smokeCommands: ["npm run smoke:automation-live-acceptance"],
    auditCommands: ["npm run audit:automation-live-acceptance"],
    regressionCommands: [
      "npm run smoke:autonomy-enforcement",
      "npm run audit:cyber-stage1",
    ],
    expectedReportFields: [
      "PASS/FAIL",
      "DISABLED gates",
      "BOOKS STAGE 6 NOT APPROVED",
      "Discord live status honestly reported",
    ],
    scoreAreas: ["Automation"],
    stopCondition: "reviewAfter=true — STOP. Do not begin Books Stage 6.",
    automatedReviewAllowed: true,
    requiresHumanReview: false,
    scopeAllowPrefixes: [
      "src/lib/rick-dev-orchestrator/",
      "scripts/rick-automation-live-acceptance",
      "scripts/rick-dev-",
      ".hermes/development/",
    ],
    scopeDenyPrefixes: [
      "src/lib/rick-cyber/policy",
      "src/lib/rick-autonomy/gate",
      "src/lib/rick-books/",
    ],
  });
  await saveStageSpec({
    id: "dev-automation-stage2",
    name: "Rick Development Automation Stage 2 — Persistent Unattended Loop",
    lane: "development",
    goal:
      "Make Cursor Automation a reliable chat-independent unattended loop. Do NOT execute Books Stage 7.",
    requirements: [
      "Persistent automation state",
      "Fresh origin/main",
      "Resume engine",
      "Pending review/approval",
      "Discord dedupe",
    ],
    deliverables: [
      "automation-loop",
      "smoke/audit",
      "approve/reject CLI",
    ],
    forbiddenWork: [
      "Books Stage 7",
      "learning-system-phase-a",
      "publish/spend/deploy",
    ],
    smokeCommands: ["npm run smoke:dev-automation-stage2"],
    auditCommands: ["npm run audit:dev-automation-stage2"],
    regressionCommands: [
      "npm run smoke:dev-orchestrator-stage1",
      "npm run smoke:dev-automation-bridge-stage1",
      "npm run smoke:autonomy-enforcement",
      "npm run audit:cyber-stage1",
    ],
    expectedReportFields: [
      "IMPLEMENTATION PASS/FAIL",
      "BOOKS STAGE 7 EXECUTED: NO",
    ],
    scoreAreas: ["Automation"],
    stopCondition: "reviewAfter=true — STOP. Do not start Books Stage 7.",
    automatedReviewAllowed: true,
    requiresHumanReview: false,
    scopeAllowPrefixes: [
      "src/lib/rick-dev-orchestrator/",
      "scripts/rick-dev-",
      ".hermes/development/",
    ],
    scopeDenyPrefixes: [
      "src/lib/rick-cyber/policy",
      "src/lib/rick-autonomy/gate",
      "src/lib/rick-books/",
    ],
  });
  await saveStageSpec({
    id: "automation-test-safe-stage",
    name: "Automation Test — Safe Synthetic Stage",
    lane: "development",
    goal: "Synthetic positive path for auto-review — no money/publish/deploy",
    requirements: ["automatedReviewAllowed=true"],
    deliverables: ["fixture smoke/audit"],
    forbiddenWork: ["money", "publish", "deploy"],
    smokeCommands: ["fixture:smoke"],
    auditCommands: ["fixture:audit"],
    regressionCommands: [],
    expectedReportFields: ["PASS"],
    scoreAreas: ["Automation"],
    stopCondition: "Synthetic only",
    automatedReviewAllowed: true,
    requiresHumanReview: false,
  });
  await saveStageSpec({
    id: "automation-test-money-stage",
    name: "Automation Test — Money Gate Negative",
    lane: "development",
    goal: "NEGATIVE — moneyGate + requiresHumanReview; AI cannot auto-approve",
    requirements: ["moneyGate=true"],
    deliverables: ["negative test evidence"],
    forbiddenWork: ["auto-approve"],
    smokeCommands: ["fixture:smoke"],
    auditCommands: ["fixture:audit"],
    regressionCommands: [],
    expectedReportFields: ["HUMAN_REVIEW_REQUIRED"],
    scoreAreas: ["Automation"],
    stopCondition: "Always human review",
    automatedReviewAllowed: false,
    requiresHumanReview: true,
  });
  await saveStageSpec({
    id: "dev-orchestrator-stage1",
    name: "Development Orchestrator Stage Runner V1",
    lane: "development",
    goal: "Bounded stage runner with review gates and stop packets",
    requirements: ["Does not weaken runtime autonomy"],
    deliverables: [
      "roadmap",
      "runner",
      "audit packets",
      "checkpoint",
      "Control Deck view",
    ],
    forbiddenWork: [
      "bypass executeToolWithPolicy",
      "enable spend/publish/deploy",
      "auto-start Books Stage 3 in this build run",
      "200B work",
      "Meta workarounds",
      "Etsy while deferred",
    ],
    smokeCommands: ["npm run smoke:dev-orchestrator-stage1"],
    auditCommands: ["npm run audit:dev-orchestrator-stage1"],
    regressionCommands: [
      "npm run smoke:autonomy-enforcement",
      "npm run audit:cyber-stage1",
      "npm run smoke:books-stage1",
      "npm run smoke:books-stage2",
    ],
    expectedReportFields: ["STOP PACKET", "PASS/FAIL matrix"],
    scoreAreas: ["Automation"],
    stopCondition: "Michael + ChatGPT review orchestrator before any stage run",
    scopeAllowPrefixes: [
      "src/lib/rick-dev-orchestrator/",
      "scripts/rick-dev-orchestrator",
      ".hermes/development/",
      "control-deck/",
    ],
    scopeDenyPrefixes: [
      "src/lib/rick-cyber/policy",
      "src/lib/rick-autonomy/gate",
    ],
  });
  await saveStageSpec({
    id: "books-stage7",
    name: "Rick Books Stage 7 — End-to-End Book Factory Acceptance",
    lane: "books",
    goal:
      "Prove the existing Books Stage 1–6 pipeline end to end via a bounded, staged acceptance workflow. NOT a one-shot whole-book dump. PASS / COMPLETED — pipeline acceptance only; real live long-form NOT PROVEN.",
    requirements: [
      "Books Stage 1–6 PASS (do not rerun unless repairing a real defect)",
      "Bounded staged workflow ONLY: market research → concept selection → author interview / blueprint → Book Bible → chapter-by-chapter drafting → continuity verification → editorial → publishing-prep package",
      "Reuse existing Stage 1–6 contracts, tools, and workers — no new one-shot generator",
      "Chapter/scene generation remains bounded (per-scene / per-chapter); regenerate individually",
      "Accepted canon (Book Bible / Stage 3) remains authoritative; DRAFT != CANON and EDIT != CANON until ACCEPT",
      "Independent verification worker (no self-approval)",
      "Honest readiness classification — completing the pipeline is NOT automatically PASS",
      "requiresHumanReview=false for internal acceptance work only; publishing/spend/deploy remain DISABLED and human-gated",
    ],
    deliverables: [
      "End-to-end acceptance harness that drives existing Stage 1–6 modules incrementally (no whole-book dump)",
      "scripts/rick-books-stage7-smoke.ts (npm run smoke:books-stage7)",
      "scripts/rick-books-stage7-audit.ts (npm run audit:books-stage7)",
      "RICK_BOOKS_STAGE_7_REPORT.md / RICK_BOOKS_STAGE_7_AUDIT.md",
      "Measured metrics: word/chapter/scene counts, drafting/repair counts, continuity + editorial issues found/resolved, rejected/accepted edits, style/voice/POV/timeline/terminology drift, dropped threads, missed setup/payoff, duplicate prose, unresolved HIGH/CRITICAL, final readiness states, runtime, model/provider provenance",
      "Obsidian projection under RICK/Books/ (derived; canonical JSON remains authoritative)",
    ],
    forbiddenWork: [
      "single-shot / one-shot full-book generation",
      "whole-book dump",
      "KDP login / upload / publish / retailer writes",
      "autonomous spending / paid ads",
      "production deploy / external publish",
      "weakening autonomy / cyber / money / publish / deploy gates",
      "starting learning-system-phase-a",
      "inventing Stage 8 or post-Stage-7 work",
      "rerunning Stage 7 unless repairing a real defect",
    ],
    smokeCommands: ["npm run smoke:books-stage7"],
    auditCommands: ["npm run audit:books-stage7"],
    regressionCommands: [
      "npm run smoke:books-stage1",
      "npm run smoke:books-stage2",
      "npm run smoke:books-stage3",
      "npm run smoke:books-stage4",
      "npm run smoke:books-stage5",
      "npm run smoke:books-stage6",
      "npm run smoke:autonomy-enforcement",
      "npm run audit:cyber-stage1",
    ],
    expectedReportFields: [
      "BOOK PIPELINE: PASS/FAIL",
      "MANUSCRIPT: COMPLETE/INCOMPLETE",
      "EDITORIAL: COMPLETE/NEEDS_REPAIR",
      "CONTINUITY: PASS/FAIL",
      "PUBLISHING PACKAGE: READY_FOR_HUMAN_REVIEW/NEEDS_REPAIR",
      "LIVE MODEL GENERATION: PASS/FAIL/NOT VERIFIED",
      "UNRESOLVED HIGH/CRITICAL ISSUES",
      "LIVE PUBLISHING: DISABLED",
      "AUTONOMOUS PUBLISHING: DISABLED",
      "KDP/RETAILER WRITES: DISABLED",
      "AUTONOMOUS SPENDING: DISABLED",
      "PRODUCTION DEPLOYMENT: DISABLED",
    ],
    scoreAreas: [
      "Books Overall",
      "Books Continuity",
      "Books Editorial",
      "Books Drafting",
    ],
    stopCondition:
      "PASS / COMPLETED — pipeline acceptance landed (run_books-stage7_mtu4ro0y_0h6o). REAL LIVE LONG-FORM ACCEPTANCE: NOT PROVEN. Do not rerun. Do not start learning-system-phase-a. Publishing/spend/deploy DISABLED.",
    automatedReviewAllowed: true,
    requiresHumanReview: false,
    scopeAllowPrefixes: [
      "src/lib/rick-books/",
      "scripts/rick-books-stage7",
      "control-deck/",
      "RICK_BOOKS_STAGE_7",
      ".hermes/development/",
      "rick/ACTIVE-PHASE.md",
    ],
    scopeDenyPrefixes: [
      "src/lib/rick-cyber/policy",
      "src/lib/rick-autonomy/gate",
    ],
  });
  await saveStageSpec({
    id: "learning-system-phase-a",
    name: "Rick Learning System Phase A",
    lane: "learning_system",
    goal: "Model-agnostic learning architecture",
    requirements: ["No heavy GPU training"],
    deliverables: [
      "Experience Dataset Builder",
      "Training Data Verifier",
      "dataset versioning/provenance",
      "benchmark harness",
      "adapter registry",
      "candidate-vs-current evaluation",
      "promotion/rollback",
      "training-job abstraction",
      "training history",
    ],
    forbiddenWork: [
      "LoRA/QLoRA local training",
      "200B configs",
      "GPU scheduling",
      "hardware-specific benchmarking",
      "H200 / DGX / 3090 tuning",
      "real 200B adapter deployment",
      "autonomous self-promotion",
      "clearing hardware/money gates",
      "live publishing/spend/deploy",
    ],
    smokeCommands: ["npm run smoke:learning-system-phase-a"],
    auditCommands: ["npm run audit:learning-system-phase-a"],
    regressionCommands: [
      "npm run smoke:dev-automation-stage2",
      "npm run smoke:dev-automation-stage2-1",
      "npm run smoke:dev-automation-stage2-2",
      "npm run smoke:dev-automation-stage2-3",
      "npm run smoke:dev-openai-cursor-bridge-stage1",
      "npm run smoke:autonomy-enforcement",
      "npm run security:regression",
      "npm run smoke:research-cost-stage1",
    ],
    expectedReportFields: [
      "IMPLEMENTATION",
      "EXPERIENCE DATASET BUILDER",
      "TRAINING DATA VERIFIER",
      "DATASET VERSIONING",
      "PROVENANCE",
      "EVALUATION HARNESS",
      "MODEL / ADAPTER REGISTRY",
      "CANDIDATE VS CURRENT",
      "PROMOTION GATE",
      "ROLLBACK",
      "TRAINING JOB ABSTRACTION",
      "TRAINING HISTORY",
      "CLOUD / LOCAL SHARED STATE",
      "SECRET / BAD DATA BLOCKING",
      "AUTONOMOUS SELF-PROMOTION",
      "PHASE B EXECUTED",
      "HARDWARE REQUIRED",
    ],
    scoreAreas: ["Learning"],
    stopCondition:
      "PASS / COMPLETED — Phase A model-agnostic learning architecture only. No Phase B. No GPU training. reviewAfter=true STOP. Publishing/spend/deploy DISABLED. Do not start learning-system-phase-b. Historical PASS: PR #28 / rev_9ce10f42f6d64838. Do not rerun.",
    scopeAllowPrefixes: [
      "src/lib/rick-learning-system/",
      "scripts/rick-learning-system-phase-a",
      "RICK_LEARNING_SYSTEM_PHASE_A",
      ".hermes/development/",
      "rick/ACTIVE-PHASE.md",
      "package.json",
    ],
    scopeDenyPrefixes: [
      "src/lib/rick-cyber/policy",
      "src/lib/rick-autonomy/gate",
    ],
  });
  await saveStageSpec({
    id: "learning-system-phase-b",
    name: "Rick Learning System Phase B",
    lane: "learning_system",
    goal: "Heavy LoRA/QLoRA and 200B-specific work",
    requirements: ["hardwareConfirmed=true"],
    deliverables: [
      "LoRA/QLoRA trainer",
      "local GPU worker",
      "200B configs",
      "GPU scheduling",
    ],
    forbiddenWork: ["run without hardware confirmation"],
    smokeCommands: [],
    auditCommands: [],
    regressionCommands: [],
    expectedReportFields: [],
    scoreAreas: ["Learning"],
    stopCondition: "HARDWARE_NOT_CONFIRMED until Michael confirms",
  });
  return roadmap;
}

export function getStage(
  roadmap: BuildRoadmap,
  id: string,
): RoadmapStage | undefined {
  return roadmap.stages.find((s) => s.id === id);
}

export function nextApprovedStage(
  roadmap: BuildRoadmap,
  afterId?: string | null,
): RoadmapStage | null {
  const sorted = [...roadmap.stages].sort((a, b) => a.sequence - b.sequence);
  const afterSeq = afterId
    ? getStage(roadmap, afterId)?.sequence ?? -1
    : -1;
  return (
    sorted.find(
      (s) =>
        s.status === "APPROVED" &&
        s.sequence > afterSeq &&
        s.id !== "dev-orchestrator-stage1",
    ) ||
    sorted.find((s) => s.status === "APPROVED") ||
    null
  );
}

/**
 * Exact next canonical PLANNED stage after a completed stage (by sequence / dependsOn).
 * Does not invent stages — only returns an already-existing roadmap entry.
 */
export function nextPlannedStage(
  roadmap: BuildRoadmap,
  afterId?: string | null,
): RoadmapStage | null {
  const sorted = [...roadmap.stages].sort((a, b) => a.sequence - b.sequence);
  const after = afterId ? getStage(roadmap, afterId) : null;
  const afterSeq = after?.sequence ?? -1;
  // Prefer stages that explicitly depend on afterId
  if (afterId) {
    const dep = sorted.find(
      (s) =>
        s.status === "PLANNED" &&
        s.dependsOn.includes(afterId) &&
        s.sequence > afterSeq,
    );
    if (dep) return dep;
  }
  return (
    sorted.find((s) => s.status === "PLANNED" && s.sequence > afterSeq) || null
  );
}

export function setStageStatus(
  roadmap: BuildRoadmap,
  id: string,
  status: StageStatus,
): BuildRoadmap {
  return {
    ...roadmap,
    updatedAt: now(),
    stages: roadmap.stages.map((s) =>
      s.id === id ? { ...s, status } : s,
    ),
  };
}

/** Never promote PLANNED → APPROVED implicitly */
export function assertNotInferredApproval(
  from: StageStatus,
  to: StageStatus,
): boolean {
  if (from === "PLANNED" && to === "APPROVED") return false;
  return true;
}
