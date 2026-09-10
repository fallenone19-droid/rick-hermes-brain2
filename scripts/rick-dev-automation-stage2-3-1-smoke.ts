#!/usr/bin/env npx tsx
/**
 * Stage 2.3.1 smoke — wake-time auto-approval before NO_WORK.
 * Avoids executing learning-system-phase-a / Books Stage 7.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  evaluateAutoApprovalEligibility,
  hashRoadmap,
  hashStageSpec,
  __resetAutoApprovalLedger,
  tryWakeAutoApproval,
  trySafeAutoProgression,
  runAutomationLoop,
  __resetAutomationStage2Store,
  getStage,
  decideResumeAction,
  emptyAutomationState,
  emptyPendingReview,
  findAutoApprovalForStage,
  loadStageRuntime,
  savePendingReview,
  saveResumeState,
  ROADMAP_PATH,
  CHECKPOINT_PATH,
} from "../src/lib/rick-dev-orchestrator";
import {
  saveRoadmap,
  saveStageSpec,
  saveCheckpoint,
  loadStageSpec,
  RUNS_PATH,
  SCORECARD_PATH,
} from "../src/lib/rick-dev-orchestrator/persistence";

function ok(msg: string) {
  console.log(`PASS — ${msg}`);
}

function baseStage(partial: Record<string, unknown>): any {
  return {
    lane: "development",
    dependsOn: [],
    reviewAfter: false,
    allowedAutoContinue: true,
    autoApprovalEligible: false,
    autoMergeEligible: false,
    hardwareGate: false,
    externalSetupGate: false,
    moneyGate: false,
    humanGate: false,
    stageSpecRef: `stages/${partial.id}.json`,
    smokeCommands: ["fixture:smoke"],
    auditCommands: ["fixture:audit"],
    regressionCommands: [],
    stopConditions: [],
    automatedReviewAllowed: true,
    requiresHumanReview: false,
    ...partial,
  };
}

function safeSpec(id: string, name: string) {
  return {
    id,
    name,
    lane: "development",
    goal: "TEST_ONLY safe internal fixture",
    requirements: [],
    deliverables: [],
    forbiddenWork: ["money", "publish", "deploy"],
    smokeCommands: ["fixture:smoke"],
    auditCommands: ["fixture:audit"],
    regressionCommands: [],
    expectedReportFields: ["PASS"],
    scoreAreas: ["Automation"],
    stopCondition: "fixture",
    automatedReviewAllowed: true,
    requiresHumanReview: false,
    scopeAllowPrefixes: [
      ".hermes/development/reports/",
      "src/lib/rick-dev-orchestrator/",
    ],
  };
}

function checkpointFor(stageId: string) {
  return {
    lastStage: stageId,
    lastStatus: "PASS",
    lastRunId: `run_${stageId}`,
    currentScores: {},
    knownBlockers: [],
    nextApprovedStage: null,
    reviewRequired: true,
    updatedAt: new Date().toISOString(),
    safety: {
      platformWrites: "DISABLED",
      autonomousSpending: "DISABLED",
      autonomousPublishing: "DISABLED",
      productionDeployment: "DISABLED",
      moneyGate: "NOT_CLEARED",
      hardwareConfirmed: false,
    },
  };
}

async function seedRoadmap(stages: Array<Record<string, unknown>>) {
  const roadmap = {
    roadmapVersion: 1,
    updatedAt: new Date().toISOString(),
    currentStageId: stages.find((s) => s.status === "PASS")?.id ?? null,
    hardwareConfirmed: false,
    infrastructureMoneyGateCleared: false,
    maxStagesPerRunDefault: 1,
    maxStagesHardCap: 5,
    maxRepairAttemptsDefault: 2,
    stages,
  };
  await saveRoadmap(roadmap as never);
  for (const s of stages) {
    await saveStageSpec(safeSpec(String(s.id), String(s.name)) as never);
  }
  return roadmap as never;
}

function freshOk(commit = "abc123ff") {
  return {
    ok: true,
    reason: null,
    branch: "main",
    startingHead: commit,
    originMainHead: commit,
    updateRequired: false,
    updated: false,
    finalBaseCommit: commit,
    staleDetected: false,
    dirtyWorktree: false,
    dirtyFiles: [] as string[],
    disposableCheckout: true,
    worktreeClassification: "CLEAN" as const,
    managedDirtyFiles: [] as string[],
    unexpectedDirtyFiles: [] as string[],
  };
}

async function withIsolatedStore(fn: () => Promise<void>) {
  const snapshot: Record<string, string | null> = {};
  for (const p of [ROADMAP_PATH, CHECKPOINT_PATH, RUNS_PATH, SCORECARD_PATH]) {
    snapshot[p] = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
  }
  process.env.RICK_REVIEW_FIXTURE = "1";
  process.env.RICK_REVIEW_PROVIDER = "fixture";
  await __resetAutomationStage2Store();
  await __resetAutoApprovalLedger();
  try {
    await fn();
  } finally {
    await __resetAutomationStage2Store();
    await __resetAutoApprovalLedger();
    for (const [p, content] of Object.entries(snapshot)) {
      if (content == null) {
        try {
          fs.unlinkSync(p);
        } catch {
          /* ok */
        }
      } else {
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, content);
      }
    }
    delete process.env.RICK_REVIEW_FIXTURE;
    delete process.env.RICK_REVIEW_PROVIDER;
  }
}

function eligiblePair() {
  const prior = baseStage({
    id: "fixture-prior-pass",
    name: "Prior PASS",
    status: "PASS",
    sequence: 1,
    reviewAfter: true,
    allowedAutoContinue: false,
    reviewCompleted: true,
    reviewApproved: true,
    notes: "PASS OpenAI APPROVE rev_fixture_prior",
  });
  const next = baseStage({
    id: "fixture-next-eligible",
    name: "Next Eligible",
    status: "PLANNED",
    sequence: 2,
    dependsOn: ["fixture-prior-pass"],
    reviewAfter: true,
    allowedAutoContinue: true,
    autoApprovalEligible: true,
  });
  return { prior, next };
}

async function main() {
  console.log("=== smoke:dev-automation-stage2-3-1 ===");

  await withIsolatedStore(async () => {
    const { prior, next } = eligiblePair();
    const roadmap = await seedRoadmap([prior, next]);
    await saveCheckpoint(checkpointFor(String(prior.id)) as never);

    const decision = await decideResumeAction({
      roadmap,
      automation: emptyAutomationState(),
      freshness: freshOk() as never,
    });
    assert.equal(decision.action, "NO_WORK");

    const wake = await tryWakeAutoApproval({
      roadmap,
      sourceCommit: "abc123ff",
      unexpectedDirty: false,
      silentNotify: true,
    });
    assert.equal(wake.evaluated, true);
    assert.ok(
      wake.autoApproval === "issued" || wake.autoApproval === "replay",
      String(wake.autoApproval),
    );
    assert.equal(wake.nextStageId, next.id);
    assert.ok(wake.approvalId);

    const rt = await loadStageRuntime();
    assert.equal(rt.stages[String(next.id)]?.status, "APPROVED");

    const first = await findAutoApprovalForStage(String(next.id));
    assert.ok(first);

    const wake2 = await tryWakeAutoApproval({
      roadmap: wake.roadmap,
      sourceCommit: "abc123ff",
      unexpectedDirty: false,
      silentNotify: true,
    });
    // Stage is already APPROVED via runtime overlay — wake should not mint a second AUTO_POLICY.
    const second = await findAutoApprovalForStage(String(next.id));
    assert.ok(second);
    assert.equal(second!.approvalId, first!.approvalId);
    assert.ok(
      wake2.autoApproval === "replay" ||
        wake2.autoApproval === "not_evaluated" ||
        wake2.autoApproval === "denied" ||
        wake2.nextStageId !== next.id,
      `unexpected second wake result ${wake2.autoApproval} next=${wake2.nextStageId}`,
    );

    ok("1 no approved + eligible planned → auto-approve");
    ok("3 eligible approval is single-use / ledgered");
    ok("4 repeated wake does not duplicate approval");
  });

  await withIsolatedStore(async () => {
    const { prior, next } = eligiblePair();
    await seedRoadmap([prior, next]);
    await saveCheckpoint(checkpointFor(String(prior.id)) as never);

    const result = await runAutomationLoop({
      maxStagesPerRun: 1,
      fixtureMode: true,
      silentNotify: true,
      skipFetch: true,
      freshnessOverride: freshOk("wake-start") as never,
    });

    assert.ok(
      result.text.includes("wake auto-approval") ||
        result.decision === "START_APPROVED_STAGE" ||
        result.stagesRun >= 1,
      `decision=${result.decision}\n${result.text.slice(0, 1500)}`,
    );
    assert.notEqual(result.decision, "NO_WORK");
    ok("2 auto-approved stage starts same wake when budget allows");
  });

  await withIsolatedStore(async () => {
    const prior = baseStage({
      id: "fixture-a",
      name: "A",
      status: "PASS",
      sequence: 1,
      reviewApproved: true,
      reviewCompleted: true,
    });
    const done = baseStage({
      id: "fixture-b-done",
      name: "B done",
      status: "PASS",
      sequence: 2,
      dependsOn: ["fixture-a"],
      reviewApproved: true,
      autoApprovalEligible: true,
      allowedAutoContinue: true,
    });
    const further = baseStage({
      id: "fixture-c-ineligible",
      name: "C ineligible",
      status: "PLANNED",
      sequence: 3,
      dependsOn: ["fixture-b-done"],
      autoApprovalEligible: false,
    });
    const roadmap = await seedRoadmap([prior, done, further]);
    await saveCheckpoint(checkpointFor(String(done.id)) as never);
    const wake = await tryWakeAutoApproval({
      roadmap,
      sourceCommit: "abc123ff",
      unexpectedDirty: false,
      silentNotify: true,
    });
    assert.notEqual(wake.nextStageId, done.id);
    assert.equal(wake.autoApproval, "denied");
    ok("5 repeated wake does not rerun completed stage");
  });

  async function denyCase(label: string, patch: Record<string, unknown>) {
    await withIsolatedStore(async () => {
      const { prior, next } = eligiblePair();
      Object.assign(next, patch);
      if (patch.id) next.stageSpecRef = `stages/${patch.id}.json`;
      const roadmap = await seedRoadmap([prior, next]);
      await saveCheckpoint(checkpointFor(String(prior.id)) as never);
      const wake = await tryWakeAutoApproval({
        roadmap,
        sourceCommit: "abc",
        unexpectedDirty: false,
        silentNotify: true,
      });
      assert.equal(
        wake.autoApproval,
        "denied",
        `${label}: ${wake.reasons.join("; ")}`,
      );
      ok(label);
    });
  }

  await denyCase("6 planned but ineligible → no auto-approval", {
    autoApprovalEligible: false,
  });
  await denyCase("7 money stage → denied", {
    id: "fixture-money-stage",
    name: "Money Stage",
    moneyGate: true,
  });
  await denyCase("8 publish stage → denied", {
    id: "docs-publish-kdp-stage",
    name: "KDP Publish Stage",
  });
  await denyCase("9 deploy stage → denied", {
    id: "prod-deploy-stage",
    name: "Production Deploy Stage",
  });
  await denyCase("10 security stage → denied", {
    id: "network-security-boundary",
    name: "Network Security Boundary",
    lane: "security",
  });
  await denyCase("11 hardware stage → denied", {
    id: "fixture-hardware-stage",
    name: "Hardware Stage",
    hardwareGate: true,
  });

  await withIsolatedStore(async () => {
    const { prior, next } = eligiblePair();
    next.id = "fixture-missing-spec";
    next.stageSpecRef = "stages/fixture-missing-spec.json";
    const roadmap = await seedRoadmap([prior, next]);
    const specPath = path.join(
      path.dirname(ROADMAP_PATH),
      "stages",
      "fixture-missing-spec.json",
    );
    try {
      fs.unlinkSync(specPath);
    } catch {
      /* ok */
    }
    await saveCheckpoint(checkpointFor(String(prior.id)) as never);
    const wake = await tryWakeAutoApproval({
      roadmap,
      sourceCommit: "abc",
      unexpectedDirty: false,
      silentNotify: true,
    });
    assert.equal(wake.autoApproval, "denied");
    ok("12 missing stage spec → denied");
  });

  await withIsolatedStore(async () => {
    const { prior, next } = eligiblePair();
    const roadmap = await seedRoadmap([prior, next]);
    const spec = await loadStageSpec(String(next.id));
    const rh = hashRoadmap(roadmap);
    const sh = hashStageSpec(spec);
    const el = evaluateAutoApprovalEligibility({
      roadmap,
      stage: next as never,
      stageSpec: spec,
      priorStageId: String(prior.id),
      priorStageStatus: "PASS",
      priorReviewDecision: "APPROVE",
      priorReviewId: "rev_1",
      deterministicValidationStatus: "APPROVE",
      unresolvedHighCritical: false,
      roadmapHash: rh,
      expectedRoadmapHash: "deadbeef",
      stageSpecHash: sh,
      expectedStageSpecHash: sh,
      sourceCommit: "abc",
      expectedSourceCommit: "abc",
      unexpectedDirty: false,
    });
    assert.equal(el.eligible, false);
    assert.ok(el.blockingGates.some((g) => /ROADMAP_HASH/i.test(g)));
    ok("13 bad roadmap hash → denied");
  });

  await withIsolatedStore(async () => {
    const { prior, next } = eligiblePair();
    const roadmap = await seedRoadmap([prior, next]);
    await saveCheckpoint(checkpointFor(String(prior.id)) as never);
    const wake = await tryWakeAutoApproval({
      roadmap,
      sourceCommit: "abc",
      unexpectedDirty: true,
      silentNotify: true,
    });
    assert.equal(wake.autoApproval, "denied");
    ok("14 unexpected dirty source → denied");
  });

  await withIsolatedStore(async () => {
    const { prior, next } = eligiblePair();
    const roadmap = await seedRoadmap([prior, next]);
    await savePendingReview(
      emptyPendingReview({
        status: "READY",
        stageId: String(prior.id),
        runId: "run_pending",
        reviewId: "rev_pending",
        requestHash: "h1",
        idempotencyKey: "pending-1",
      }),
    );
    const decision = await decideResumeAction({
      roadmap,
      automation: emptyAutomationState(),
      freshness: freshOk() as never,
    });
    assert.equal(decision.action, "RESUME_OPENAI_REVIEW");
    ok("15 review/pending state still takes precedence");
  });

  await withIsolatedStore(async () => {
    const { prior, next } = eligiblePair();
    const roadmap = await seedRoadmap([prior, next]);
    await saveResumeState({
      stageId: String(prior.id),
      runId: "run_quota",
      kind: "USAGE_LIMIT",
      pausedAt: new Date().toISOString(),
      completedWorkPreserved: true,
      detail: "fixture quota",
    } as never);
    const decision = await decideResumeAction({
      roadmap,
      automation: emptyAutomationState(),
      freshness: freshOk() as never,
    });
    assert.equal(decision.action, "RETRY_RECOVERABLE");
    ok("16 recoverable resume still takes precedence");
  });

  await withIsolatedStore(async () => {
    const prior = baseStage({
      id: "fixture-z",
      name: "Z",
      status: "PASS",
      sequence: 1,
      reviewApproved: true,
    });
    const learning = baseStage({
      id: "learning-system-phase-a",
      name: "Learning A",
      status: "PLANNED",
      sequence: 2,
      dependsOn: ["fixture-z"],
      autoApprovalEligible: true,
    });
    const roadmap = await seedRoadmap([prior, learning]);
    const prog = await trySafeAutoProgression({
      roadmap,
      completedStageId: String(prior.id),
      priorReviewDecision: "APPROVE",
      priorReviewId: "r1",
      deterministicValidationStatus: "APPROVE",
      sourceCommit: "abc",
      unexpectedDirty: false,
      silentNotify: true,
    });
    assert.equal(prog.autoApproval, "denied");
    assert.ok(getStage(roadmap, "learning-system-phase-a"));
    ok("guard: learning-system-phase-a never auto-approved");
  });

  console.log("\nSMOKE PASS — Stage 2.3.1");
  console.log("LEARNING SYSTEM PHASE A EXECUTED: NO");
  console.log("BOOKS STAGE 7 EXECUTED: NO");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
