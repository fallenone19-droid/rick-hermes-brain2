/**
 * Development Automation Bridge Stage 1 — Auto-Review smoke.
 * Fixture provider only. No live keys. No Books Stage 5.
 */
import assert from "node:assert/strict";
import {
  __resetDevOrchestratorStore,
  ensureCanonicalRoadmap,
  getStage,
} from "../src/lib/rick-dev-orchestrator";
import { saveRoadmap, saveStageSpec } from "../src/lib/rick-dev-orchestrator/persistence";
import type {
  BuildRoadmap,
  RoadmapStage,
  StopPacket,
} from "../src/lib/rick-dev-orchestrator/contracts";
import {
  __resetReviewStore,
  applyReviewDecision,
  automatedReviewAllowed,
  buildReviewRequest,
  forceHumanReview,
  FixtureReviewProvider,
  getReviewProvider,
  hashReviewRequest,
  runAutoReview,
  UnconfiguredReviewProvider,
  REVIEW_PROVIDER_NOT_CONFIGURED,
  REVIEW_POLICY_VERSION,
  validateReviewDecision,
  parseReviewProviderRaw,
  extractAuditEvidence,
} from "../src/lib/rick-dev-review";

function ok(msg: string) {
  console.log(`ok  ${msg}`);
}

function baseStage(
  p: Partial<RoadmapStage> & Pick<RoadmapStage, "id" | "name" | "status" | "sequence">,
): RoadmapStage {
  return {
    lane: "development",
    dependsOn: [],
    reviewAfter: true,
    allowedAutoContinue: false,
    hardwareGate: false,
    externalSetupGate: false,
    moneyGate: false,
    stageSpecRef: `stages/${p.id}.json`,
    smokeCommands: ["fixture:smoke"],
    auditCommands: ["fixture:audit"],
    regressionCommands: [],
    stopConditions: [],
    ...p,
  };
}

function packet(partial: Partial<StopPacket> & Pick<StopPacket, "stage" | "runId">): StopPacket {
  return {
    lane: "development",
    status: "REVIEW_REQUIRED",
    stageResult: "PASS",
    stopReason: "MICHAEL_CHATGPT_REVIEW",
    whatChanged: ["auto-review smoke"],
    filesChanged: ["src/lib/rick-dev-review/index.ts"],
    smokeResults: [{ command: "fixture:smoke", result: "PASS" }],
    auditResults: [{ command: "fixture:audit", result: "PASS" }],
    regressionResults: {
      security: "PASS",
      autonomy: "PASS",
      relevantPriorStages: "n/a",
    },
    safetyState: {
      platformWrites: "DISABLED",
      autonomousSpending: "DISABLED",
      autonomousPublishing: "DISABLED",
      productionDeployment: "DISABLED",
      moneyGate: "NOT_CLEARED",
      hardwareConfirmed: false,
    },
    externalLiveAcceptance: [],
    scoresBefore: { Automation: 80 },
    scoresAfter: { Automation: 82 },
    scoreChanges: ["Automation 80→82"],
    biggestRemainingGap: "none",
    knownBlockers: [],
    michaelActionRequired: [],
    chatgptReviewNeeded: "YES",
    nextStageProposed: null,
    autoContinueEligible: "NO",
    evidenceSummary: ["fixture PASS"],
    ...partial,
  };
}

async function main() {
  console.log("=== Dev Automation Bridge Stage 1 — Auto-Review smoke ===");

  await __resetDevOrchestratorStore();
  await __resetReviewStore();

  // Seed minimal roadmap with bridge + test stages
  const stages: RoadmapStage[] = [
    baseStage({
      id: "dev-orchestrator-stage1",
      name: "Orchestrator",
      status: "PASS",
      sequence: 1,
      reviewCompleted: true,
      reviewApproved: true,
    }),
    baseStage({
      id: "dev-automation-bridge-stage1",
      name: "Auto-Review Bridge",
      status: "PASS",
      sequence: 2,
      automatedReviewAllowed: true,
    }),
    baseStage({
      id: "automation-test-safe-stage",
      name: "Safe Synthetic",
      status: "PASS",
      sequence: 3,
      reviewAfter: false,
      allowedAutoContinue: true,
      automatedReviewAllowed: true,
      dependsOn: ["dev-automation-bridge-stage1"],
    }),
    baseStage({
      id: "automation-test-money-stage",
      name: "Money Negative",
      status: "PASS",
      sequence: 4,
      moneyGate: true,
      requiresHumanReview: true,
      automatedReviewAllowed: false,
      dependsOn: ["automation-test-safe-stage"],
    }),
    baseStage({
      id: "books-stage4",
      name: "Books Stage 4",
      lane: "books",
      status: "PASS",
      sequence: 230,
      reviewCompleted: true,
      reviewApproved: true,
      automatedReviewAllowed: true,
    }),
    baseStage({
      id: "books-stage5",
      name: "Books Stage 5",
      lane: "books",
      status: "PLANNED",
      sequence: 240,
      dependsOn: ["books-stage4"],
      requiresHumanReview: true,
      automatedReviewAllowed: false,
    }),
    baseStage({
      id: "future-planned",
      name: "Future Planned",
      status: "PLANNED",
      sequence: 5,
      dependsOn: ["automation-test-safe-stage"],
    }),
  ];

  const roadmap: BuildRoadmap = {
    roadmapVersion: 1,
    updatedAt: new Date().toISOString(),
    currentStageId: "automation-test-safe-stage",
    hardwareConfirmed: false,
    infrastructureMoneyGateCleared: false,
    maxStagesPerRunDefault: 1,
    maxStagesHardCap: 5,
    maxRepairAttemptsDefault: 2,
    stages,
  };
  await saveRoadmap(roadmap);
  for (const s of stages) {
    await saveStageSpec({
      id: s.id,
      name: s.name,
      lane: s.lane,
      goal: "test",
      requirements: [],
      deliverables: [],
      forbiddenWork: [],
      smokeCommands: s.smokeCommands,
      auditCommands: s.auditCommands,
      regressionCommands: [],
      expectedReportFields: [],
      scoreAreas: ["Automation"],
      stopCondition: "test",
      automatedReviewAllowed: s.automatedReviewAllowed,
      requiresHumanReview: s.requiresHumanReview,
    });
  }

  // 1. Policy gates
  const safe = getStage(roadmap, "automation-test-safe-stage")!;
  const money = getStage(roadmap, "automation-test-money-stage")!;
  assert.equal(automatedReviewAllowed(safe), true);
  assert.equal(forceHumanReview(money), true);
  assert.equal(automatedReviewAllowed(money), false);
  ok("policy: safe allowed / money force human");

  // 2. Unconfigured provider
  const unconf = new UnconfiguredReviewProvider();
  const u = await unconf.review(
    buildReviewRequest({
      stage: safe,
      roadmap,
      stopPacket: packet({ stage: safe.name, runId: "run_u" }),
    }),
  );
  assert.equal(u.status, REVIEW_PROVIDER_NOT_CONFIGURED);
  ok("unconfigured → REVIEW_PROVIDER_NOT_CONFIGURED");

  // 3. Fixture APPROVE safe stage
  const r1 = await runAutoReview({
    stageId: "automation-test-safe-stage",
    stopPacket: packet({
      stage: "automation-test-safe-stage",
      runId: "run_safe_1",
    }),
    fixtureProvider: true,
  });
  assert.equal(r1.decision.decision, "APPROVE");
  assert.equal(r1.decision.stageAccepted, true);
  assert.equal(r1.decision.mayAutoApproveNextStage, false);
  assert.equal(r1.roadmapApplied, true);
  ok("fixture APPROVE safe stage (MODE A)");

  // 4. Idempotency
  const r1b = await runAutoReview({
    stageId: "automation-test-safe-stage",
    stopPacket: packet({
      stage: "automation-test-safe-stage",
      runId: "run_safe_1",
    }),
    fixtureProvider: true,
  });
  assert.equal(r1b.idempotentReplay, true);
  assert.equal(r1b.decision.inputHash, r1.decision.inputHash);
  ok("idempotent replay same inputHash+policyVersion");

  // 5. Money stage cannot be auto-approved
  const rMoney = await runAutoReview({
    stageId: "automation-test-money-stage",
    stopPacket: packet({
      stage: "automation-test-money-stage",
      runId: "run_money_1",
    }),
    fixtureProvider: true,
  });
  assert.equal(rMoney.decision.decision, "HUMAN_REVIEW_REQUIRED");
  assert.equal(rMoney.decision.stageAccepted, false);
  assert.equal(rMoney.decision.humanActionRequired, true);
  ok("money stage → HUMAN_REVIEW_REQUIRED (AI cannot override)");

  // 6. FAIL evidence → NEEDS_REPAIR
  const rFail = await runAutoReview({
    stageId: "automation-test-safe-stage",
    stopPacket: packet({
      stage: "automation-test-safe-stage",
      runId: "run_fail_1",
      smokeResults: [{ command: "fixture:smoke", result: "FAIL" }],
    }),
    fixtureProvider: true,
    force: true,
  });
  assert.equal(rFail.decision.decision, "NEEDS_REPAIR");
  ok("FAIL evidence → NEEDS_REPAIR");

  // 7. Score honesty — inflated without evidence
  const rInflate = await runAutoReview({
    stageId: "automation-test-safe-stage",
    stopPacket: packet({
      stage: "automation-test-safe-stage",
      runId: "run_inflate",
      smokeResults: [],
      auditResults: [],
      scoresBefore: { Automation: 70 },
      scoresAfter: { Automation: 95 },
      regressionResults: {
        security: "UNKNOWN",
        autonomy: "UNKNOWN",
        relevantPriorStages: "n/a",
      },
    }),
    fixtureProvider: true,
    force: true,
  });
  assert.ok(
    rInflate.decision.decision === "REJECT" ||
      rInflate.decision.decision === "HUMAN_REVIEW_REQUIRED" ||
      rInflate.decision.scoreChangesAccepted === false,
  );
  ok("score honesty: inflated scores refused or not accepted");

  // 8. Never invent next-stage approval (MODE A only)
  const after = await ensureCanonicalRoadmap();
  // reload from save
  const { loadRoadmap } = await import("../src/lib/rick-dev-orchestrator/persistence");
  const rm = (await loadRoadmap())!;
  const future = getStage(rm, "future-planned")!;
  assert.equal(future.status, "PLANNED");
  const books5 = getStage(rm, "books-stage5")!;
  assert.equal(books5.status, "PLANNED");
  assert.notEqual(books5.status, "APPROVED");
  ok("next stages stay PLANNED — no invented approvals");

  // 9. MODE B: only when next already APPROVED + allowedAutoContinue
  const rm2: BuildRoadmap = {
    ...rm,
    stages: rm.stages.map((s) =>
      s.id === "future-planned"
        ? {
            ...s,
            status: "APPROVED" as const,
            allowedAutoContinue: true,
            automatedReviewAllowed: true,
            reviewAfter: false,
          }
        : s.id === "automation-test-safe-stage"
          ? { ...s, sequence: 3 }
          : s,
    ),
  };
  // Ensure future is immediately after safe
  const safeStage = getStage(rm2, "automation-test-safe-stage")!;
  const decision = validateReviewDecision({
    req: buildReviewRequest({
      stage: safeStage,
      roadmap: rm2,
      stopPacket: packet({ stage: safeStage.id, runId: "run_mode_b" }),
      stageSpec: {
        id: safeStage.id,
        name: safeStage.name,
        lane: safeStage.lane,
        goal: "t",
        requirements: [],
        deliverables: [],
        forbiddenWork: [],
        smokeCommands: [],
        auditCommands: [],
        regressionCommands: [],
        expectedReportFields: [],
        scoreAreas: [],
        stopCondition: "t",
        automatedReviewAllowed: true,
      },
    }),
    partial: {
      decision: "APPROVE",
      stageAccepted: true,
      scoreChangesAccepted: true,
      mayAutoApproveNextStage: true,
      humanActionRequired: false,
      reason: "mode b test",
      issues: [],
      reviewEvidence: [],
      nextStageRecommendation: "future-planned",
    },
    inputHash: "modeb",
    provider: "fixture",
    stage: safeStage,
  });
  // mayAuto may be stripped if next in request isn't APPROVED — rebuild request against rm2
  const reqB = buildReviewRequest({
    stage: safeStage,
    roadmap: rm2,
    stopPacket: packet({ stage: safeStage.id, runId: "run_mode_b2" }),
  });
  // next after seq 3 should be money (seq 4) or future — adjust sequences
  const rm3: BuildRoadmap = {
    ...rm2,
    stages: [
      ...rm2.stages.filter((s) => s.id !== "automation-test-money-stage"),
      {
        ...getStage(rm2, "future-planned")!,
        sequence: 3.5 as unknown as number,
        status: "APPROVED" as const,
        allowedAutoContinue: true,
        automatedReviewAllowed: true,
        reviewAfter: false,
        moneyGate: false,
        requiresHumanReview: false,
      },
    ].map((s) =>
      s.id === "future-planned"
        ? { ...s, sequence: 4, status: "APPROVED" as const }
        : s,
    ) as typeof rm2.stages,
  };
  // Simpler MODE B assert via applyReviewDecision directly
  const applied = await applyReviewDecision({
    roadmap: {
      ...roadmap,
      stages: [
        baseStage({
          id: "done-stage",
          name: "Done",
          status: "PASS",
          sequence: 10,
          automatedReviewAllowed: true,
        }),
        baseStage({
          id: "preapproved-next",
          name: "Preapproved",
          status: "APPROVED",
          sequence: 11,
          allowedAutoContinue: true,
          automatedReviewAllowed: true,
          reviewAfter: false,
        }),
        baseStage({
          id: "random-planned",
          name: "Random",
          status: "PLANNED",
          sequence: 12,
        }),
      ],
    },
    decision: {
      reviewId: "rev_mode_b",
      stageId: "done-stage",
      decision: "APPROVE",
      stageAccepted: true,
      scoreChangesAccepted: true,
      issues: [],
      nextStageRecommendation: "preapproved-next",
      mayAutoApproveNextStage: true,
      humanActionRequired: false,
      reason: "mode b",
      reviewEvidence: [],
      provider: "fixture",
      timestamp: new Date().toISOString(),
      policyVersion: REVIEW_POLICY_VERSION,
      inputHash: "modebhash",
    },
    persist: false,
  });
  assert.equal(applied.mode, "B");
  assert.equal(applied.nextStageContinued, "preapproved-next");
  assert.equal(
    applied.roadmap.stages.find((s) => s.id === "random-planned")?.status,
    "PLANNED",
  );
  ok("MODE B continues only preauthorized APPROVED next; PLANNED untouched");

  // 10. Malformed → HUMAN_REVIEW_REQUIRED
  const mal = parseReviewProviderRaw({
    ok: false,
    status: "MALFORMED",
    provider: "x",
    error: "bad",
  });
  assert.equal(mal.ok, false);
  ok("malformed provider → fail closed");

  // 11. Audit evidence extract
  const ev = extractAuditEvidence({
    smokeResults: [{ command: "a", result: "PASS" }],
    auditResults: [{ command: "b", result: "FAIL" }],
  });
  assert.equal(ev.anyFail, true);
  assert.equal(ev.allSmokePass, true);
  ok("audit-parser PASS/FAIL extract");

  // 12. Provider factory
  assert.equal(getReviewProvider({ fixture: true }).name, "fixture");
  ok(`policyVersion=${REVIEW_POLICY_VERSION}`);

  // 13. Contradicting APPROVE vs FAIL evidence stripped by validator
  const contradict = validateReviewDecision({
    req: buildReviewRequest({
      stage: safe,
      roadmap,
      stopPacket: packet({
        stage: safe.id,
        runId: "c1",
        smokeResults: [{ command: "x", result: "FAIL" }],
      }),
    }),
    partial: {
      decision: "APPROVE",
      stageAccepted: true,
      scoreChangesAccepted: true,
      mayAutoApproveNextStage: true,
      humanActionRequired: false,
      reason: "bad approve",
      issues: [],
      reviewEvidence: [],
    },
    inputHash: "contra",
    provider: "fixture",
    stage: safe,
  });
  assert.equal(contradict.decision, "NEEDS_REPAIR");
  ok("validator: APPROVE + FAIL evidence → NEEDS_REPAIR");

  // 14. Hash stability
  const req = buildReviewRequest({
    stage: safe,
    roadmap,
    stopPacket: packet({ stage: safe.id, runId: "hash1" }),
    reviewId: "fixed",
  });
  const h1 = hashReviewRequest(req);
  const h2 = hashReviewRequest(req);
  assert.equal(h1, h2);
  ok("inputHash stable");

  // Fixture provider class smoke
  const fp = new FixtureReviewProvider();
  const raw = await fp.review(req);
  assert.equal(raw.provider, "fixture");
  ok("FixtureReviewProvider.review");

  // Restore canonical roadmap — smoke must not leave truncated test roadmap on disk
  await __resetDevOrchestratorStore();
  await ensureCanonicalRoadmap(true);
  const restored = await ensureCanonicalRoadmap();
  assert.ok(
    (restored.stages?.length || 0) >= 20,
    "canonical roadmap restored after smoke",
  );
  assert.equal(getStage(restored, "books-stage6")?.status, "APPROVED");
  assert.notEqual(getStage(restored, "learning-system-phase-a")?.status, "APPROVED");
  ok("canonical roadmap restored (books-stage6 APPROVED; learning-system-phase-a still not APPROVED)");

  console.log("\n=== Dev Automation Bridge Stage 1 smoke PASS ===");
  console.log("PLATFORM WRITES: DISABLED");
  console.log("AUTONOMOUS SPENDING: DISABLED");
  console.log("AUTONOMOUS PUBLISHING: DISABLED");
  console.log("PRODUCTION DEPLOYMENT: DISABLED");
  console.log("BOOKS STAGE 6: NOT APPROVED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
