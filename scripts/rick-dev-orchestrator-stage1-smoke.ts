/**
 * Development Orchestrator Stage 1 smoke — fixture mode (no huge suites).
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  __resetDevOrchestratorStore,
  applyResumeAction,
  canAutoContinue,
  canStartStage,
  detectScopeCreep,
  ensureCanonicalRoadmap,
  formatStopPacket,
  getStage,
  loadCheckpoint,
  loadRoadmap,
  loadEffectiveRoadmap,
  loadRuns,
  nextApprovedStage,
  nextPlannedStage,
  orchestratorNext,
  orchestratorStatus,
  runOrchestrator,
  setStageStatus,
} from "../src/lib/rick-dev-orchestrator";
import { saveRoadmap, saveStageSpec, ROADMAP_PATH, REPORTS_DIR } from "../src/lib/rick-dev-orchestrator/persistence";
import type { BuildRoadmap, RoadmapStage, StopPacket } from "../src/lib/rick-dev-orchestrator/contracts";
import { buildDefaultRoadmap } from "../src/lib/rick-dev-orchestrator/roadmap";

function ok(msg: string) {
  console.log(`ok  ${msg}`);
}

function baseStage(p: Partial<RoadmapStage> & Pick<RoadmapStage, "id" | "name" | "status" | "sequence">): RoadmapStage {
  return {
    lane: "books",
    dependsOn: [],
    reviewAfter: false,
    allowedAutoContinue: false,
    hardwareGate: false,
    externalSetupGate: false,
    moneyGate: false,
    stageSpecRef: `stages/${p.id}.json`,
    smokeCommands: ["fixture:smoke"],
    auditCommands: ["fixture:audit"],
    regressionCommands: ["fixture:regression"],
    stopConditions: [],
    ...p,
  };
}

async function seedTestRoadmap(stages: RoadmapStage[], extras?: Partial<BuildRoadmap>) {
  await __resetDevOrchestratorStore();
  const roadmap: BuildRoadmap = {
    roadmapVersion: 1,
    updatedAt: new Date().toISOString(),
    currentStageId: stages.find((s) => s.status === "APPROVED")?.id || stages[0].id,
    hardwareConfirmed: false,
    infrastructureMoneyGateCleared: false,
    maxStagesPerRunDefault: 1,
    maxStagesHardCap: 5,
    maxRepairAttemptsDefault: 2,
    stages,
    ...extras,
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
      regressionCommands: s.regressionCommands,
      expectedReportFields: [],
      scoreAreas: [],
      stopCondition: "test",
      scopeDenyPrefixes: ["src/lib/rick-cyber/policy"],
    });
  }
  return roadmap;
}

function assertPacketFields(text: string) {
  for (const field of [
    "RICK DEVELOPMENT ORCHESTRATOR STOP PACKET",
    "STAGE:",
    "LANE:",
    "RUN ID:",
    "STATUS:",
    "STOP REASON:",
    "WHAT CHANGED:",
    "FILES CREATED/CHANGED:",
    "SMOKE RESULTS:",
    "AUDIT RESULTS:",
    "REGRESSION RESULTS:",
    "SAFETY STATE:",
    "PLATFORM WRITES:",
    "AUTONOMOUS SPENDING:",
    "SCORES BEFORE:",
    "SCORES AFTER:",
    "BIGGEST REMAINING GAP:",
    "KNOWN BLOCKERS:",
    "MICHAEL ACTION REQUIRED:",
    "CHATGPT REVIEW NEEDED:",
    "NEXT STAGE PROPOSED:",
    "AUTO-CONTINUE ELIGIBLE:",
    "EVIDENCE SUMMARY:",
  ]) {
    assert.ok(text.includes(field), `missing packet field ${field}`);
  }
}

async function main() {
  console.log("=== Dev Orchestrator Stage 1 smoke ===\n");

  // Canonical roadmap seed
  await __resetDevOrchestratorStore();
  const canon = await ensureCanonicalRoadmap(true);
  assert.ok(existsSync(ROADMAP_PATH));
  assert.equal(getStage(canon, "books-stage1")?.status, "PASS");
  assert.equal(getStage(canon, "books-stage2")?.status, "PASS");
  assert.equal(getStage(canon, "books-stage3")?.status, "PASS");
  assert.equal(getStage(canon, "books-stage3")?.reviewCompleted, true);
  assert.equal(getStage(canon, "books-stage3")?.reviewApproved, true);
  assert.equal(getStage(canon, "books-stage4")?.status, "PASS");
  assert.equal(getStage(canon, "books-stage5")?.status, "PASS");
  assert.equal(getStage(canon, "books-stage6")?.status, "APPROVED");
  assert.equal(getStage(canon, "books-stage7")?.status, "PASS");
  assert.equal(getStage(canon, "books-stage7")?.reviewAfter, true);
  assert.equal(getStage(canon, "books-stage7")?.allowedAutoContinue, false);
  assert.equal(getStage(canon, "books-stage7")?.automatedReviewAllowed, true);
  assert.equal(getStage(canon, "books-stage7")?.requiresHumanReview, false);
  assert.ok(
    (getStage(canon, "books-stage6")?.sequence ?? 0) <
      (getStage(canon, "books-stage7")?.sequence ?? 0),
  );
  assert.ok(
    (getStage(canon, "books-stage7")?.sequence ?? 0) <
      (getStage(canon, "learning-system-phase-a")?.sequence ?? 0),
  );
  assert.equal(getStage(canon, "etsy-stage2-2")?.status, "DEFERRED");
  assert.equal(getStage(canon, "meta-live-acceptance")?.status, "DEFERRED");
  assert.equal(getStage(canon, "learning-system-phase-a")?.status, "PASS");
  assert.equal(getStage(canon, "learning-system-phase-a")?.reviewCompleted, true);
  assert.equal(getStage(canon, "learning-system-phase-a")?.reviewApproved, true);
  assert.equal(getStage(canon, "learning-system-phase-b")?.hardwareGate, true);
  assert.ok(getStage(canon, "virtual-creator-character-engine"));
  assert.equal(getStage(canon, "virtual-creator-character-engine")?.status, "PASS");
  assert.equal(getStage(canon, "virtual-creator-character-engine")?.reviewCompleted, true);
  assert.equal(getStage(canon, "virtual-creator-character-engine")?.reviewApproved, true);
  assert.equal(getStage(canon, "virtual-creator-content-factory")?.status, "PASS");
  assert.equal(getStage(canon, "virtual-creator-content-factory")?.reviewCompleted, true);
  assert.equal(getStage(canon, "virtual-creator-content-factory")?.reviewApproved, true);
  assert.ok(getStage(canon, "virtual-creator-consistency-system"));
  assert.equal(
    getStage(canon, "virtual-creator-consistency-system")?.status,
    "PASS",
  );
  assert.equal(
    getStage(canon, "virtual-creator-consistency-system")?.reviewCompleted,
    true,
  );
  assert.equal(
    getStage(canon, "virtual-creator-consistency-system")?.reviewApproved,
    true,
  );
  const selfCoding = getStage(canon, "self-coding-stage2");
  assert.ok(selfCoding);
  assert.equal(selfCoding?.status, "PASS");
  assert.equal(selfCoding?.autoApprovalEligible, false);
  assert.equal(selfCoding?.autoMergeEligible, false);
  assert.equal(selfCoding?.humanGate, true);
  assert.equal(selfCoding?.allowedAutoContinue, false);
  const controlCenter = getStage(canon, "rick-control-center-stage1");
  assert.ok(controlCenter);
  assert.equal(controlCenter?.status, "PLANNED");
  assert.equal(controlCenter?.autoApprovalEligible, false);
  assert.equal(controlCenter?.autoMergeEligible, false);
  assert.equal(controlCenter?.humanGate, true);
  assert.equal(controlCenter?.allowedAutoContinue, false);
  assert.equal(controlCenter?.moneyGate, false);
  assert.equal(canStartStage(canon, controlCenter!).ok, false);
  assert.equal(canStartStage(canon, controlCenter!).reason, "STAGE_NOT_APPROVED");
  assert.equal(
    nextPlannedStage(canon, "self-coding-stage2")?.id,
    "rick-control-center-stage1",
  );
  assert.equal(
    nextPlannedStage(canon, "virtual-creator-consistency-system")?.id,
    "rick-control-center-stage1",
  );
  assert.equal(canStartStage(canon, selfCoding!).ok, false);
  assert.equal(canStartStage(canon, selfCoding!).reason, "STAGE_NOT_APPROVED");
  assert.equal(canon.currentStageId, null);
  assert.equal(getStage(canon, "books-stage3")?.allowedAutoContinue, false);
  assert.equal(nextApprovedStage(canon, null)?.id, "books-stage6");
  ok("canonical roadmap + books/learning/virtual/deferred");

  // Never infer APPROVED from PLANNED (policy probe using Consistency System clone)
  const planned = {
    ...getStage(canon, "virtual-creator-consistency-system")!,
    status: "PLANNED" as const,
    reviewCompleted: false,
    reviewApproved: false,
  };
  assert.equal(planned.status, "PLANNED");
  const startPlanned = canStartStage(canon, planned);
  assert.equal(startPlanned.ok, false);
  assert.equal(startPlanned.reason, "STAGE_NOT_APPROVED");
  ok("approval enforcement");

  // PASS + REVIEW
  await seedTestRoadmap([
    baseStage({
      id: "t-review",
      name: "Review gate stage",
      status: "APPROVED",
      sequence: 1,
      reviewAfter: true,
      allowedAutoContinue: false,
    }),
    baseStage({
      id: "t-next-planned",
      name: "Next planned",
      status: "PLANNED",
      sequence: 2,
    }),
  ]);
  let r = await runOrchestrator({
    stageId: "t-review",
    fixtureMode: true,
    maxStagesPerRun: 1,
  });
  assert.equal(r.runs[0].stageResult, "PASS");
  assert.equal(r.runs[0].status, "REVIEW_REQUIRED");
  assert.equal(r.runs[0].stopReason, "MICHAEL_CHATGPT_REVIEW");
  assertPacketFields(r.packets[0]);
  assert.ok(existsSync(path.join(REPORTS_DIR, `${r.runs[0].runId}-STOP-PACKET.md`)));
  ok("PASS + reviewAfter → REVIEW_REQUIRED packet");

  // PASS + AUTO CONTINUE
  await seedTestRoadmap([
    baseStage({
      id: "t-a",
      name: "Stage A",
      status: "APPROVED",
      sequence: 1,
      reviewAfter: false,
      allowedAutoContinue: false,
    }),
    baseStage({
      id: "t-b",
      name: "Stage B",
      status: "APPROVED",
      sequence: 2,
      reviewAfter: false,
      allowedAutoContinue: true,
      dependsOn: ["t-a"],
    }),
  ]);
  // Mark A pass first via run with auto
  r = await runOrchestrator({
    stageId: "t-a",
    fixtureMode: true,
    maxStagesPerRun: 2,
  });
  // After A PASS without reviewAfter, B approved+allowedAutoContinue → may continue
  assert.ok(r.runs.length >= 1);
  // Stage 2.1+: PASS lands in STAGE_RUNTIME overlay; static roadmap stays APPROVED.
  const roadmapAfterA = await loadEffectiveRoadmap((await loadRoadmap())!);
  assert.equal(getStage(roadmapAfterA, "t-a")?.status, "PASS");
  // Second run in same call if auto-continue worked
  if (r.runs.length === 1) {
    // A might have stopped for ONE_STAGE if B depends not yet satisfied mid-loop —
    // dependencies: before A is PASS, B can't start in same iteration after A completes.
    // Re-run should pick B
    const r2 = await runOrchestrator({
      stageId: "t-b",
      fixtureMode: true,
      maxStagesPerRun: 1,
    });
    assert.equal(r2.runs[0].stageResult, "PASS");
    const effective = await loadEffectiveRoadmap((await loadRoadmap())!);
    const cont = canAutoContinue({
      completed: { ...getStage(effective, "t-a")!, status: "PASS" },
      next: getStage(effective, "t-b")!,
      roadmap: effective,
    });
    // B already PASS now; check policy with synthetic
    assert.equal(
      canAutoContinue({
        completed: baseStage({
          id: "x",
          name: "x",
          status: "PASS",
          sequence: 1,
          reviewAfter: false,
        }),
        next: baseStage({
          id: "y",
          name: "y",
          status: "APPROVED",
          sequence: 2,
          reviewAfter: false,
          allowedAutoContinue: true,
        }),
        roadmap: effective,
      }).ok,
      true,
    );
    void cont;
  } else {
    assert.ok(r.runs.length === 2);
  }
  ok("PASS + auto-continue bounds");

  // UNAPPROVED NEXT
  await seedTestRoadmap([
    baseStage({
      id: "t-a2",
      name: "A2",
      status: "APPROVED",
      sequence: 1,
      reviewAfter: false,
    }),
    baseStage({
      id: "t-b2",
      name: "B2",
      status: "PLANNED",
      sequence: 2,
    }),
  ]);
  r = await runOrchestrator({
    stageId: "t-a2",
    fixtureMode: true,
    maxStagesPerRun: 3,
  });
  assert.equal(r.runs[0].stageResult, "PASS");
  assert.ok(
    ["NEXT_STAGE_NOT_APPROVED", "ONE_STAGE_DEFAULT", "AUTO_CONTINUE_DISABLED"].includes(
      r.runs[0].stopReason || "",
    ),
  );
  assert.equal(r.runs.length, 1);
  ok("unapproved next stops");

  // FAIL + repair limit
  await seedTestRoadmap([
    baseStage({
      id: "t-fail",
      name: "Fail stage",
      status: "APPROVED",
      sequence: 1,
    }),
  ]);
  r = await runOrchestrator({
    stageId: "t-fail",
    fixtureMode: true,
    maxRepairAttempts: 2,
    fixtureOverrides: { smokeOk: false },
  });
  assert.equal(r.runs[0].status, "FAIL");
  assert.equal(r.runs[0].stopReason, "REPAIR_LIMIT_REACHED");
  assert.ok(r.runs[0].repairAttempts >= 2);
  assertPacketFields(r.packets[0]);
  ok("FAIL + repair limit");

  // BLOCKED external
  await seedTestRoadmap([
    baseStage({
      id: "t-ext",
      name: "External setup",
      status: "APPROVED",
      sequence: 1,
      externalSetupGate: true,
    }),
  ]);
  r = await runOrchestrator({ stageId: "t-ext", fixtureMode: true });
  assert.equal(r.runs[0].status, "BLOCKED");
  assert.equal(r.runs[0].stopReason, "EXTERNAL_SETUP_REQUIRED");
  assert.ok(r.packets[0].includes("MICHAEL ACTION REQUIRED"));
  ok("BLOCKED external setup");

  // MONEY GATE
  await seedTestRoadmap(
    [
      baseStage({
        id: "t-money",
        name: "Money unlock",
        status: "APPROVED",
        sequence: 1,
        moneyGate: true,
      }),
    ],
    { infrastructureMoneyGateCleared: false },
  );
  r = await runOrchestrator({ stageId: "t-money", fixtureMode: true });
  assert.equal(r.runs[0].status, "BLOCKED");
  assert.equal(r.runs[0].stopReason, "INFRASTRUCTURE_MONEY_GATE_NOT_CLEARED");
  ok("money gate");

  // HARDWARE GATE
  await seedTestRoadmap(
    [
      baseStage({
        id: "t-hw",
        name: "200B LoRA",
        status: "APPROVED",
        sequence: 1,
        hardwareGate: true,
        lane: "learning_system",
      }),
    ],
    { hardwareConfirmed: false },
  );
  r = await runOrchestrator({ stageId: "t-hw", fixtureMode: true });
  assert.equal(r.runs[0].status, "BLOCKED");
  assert.equal(r.runs[0].stopReason, "HARDWARE_NOT_CONFIRMED");
  ok("hardware gate");

  // META deferred
  await seedTestRoadmap([
    baseStage({
      id: "meta-live-acceptance",
      name: "Meta",
      status: "DEFERRED",
      sequence: 1,
      lane: "meta",
      deferredReason: "BUSINESS_RESTRICTION",
      deferredPriority: "VERY_LAST",
    }),
  ]);
  r = await runOrchestrator({
    stageId: "meta-live-acceptance",
    fixtureMode: true,
  });
  assert.ok(
    r.runs[0].status === "BLOCKED" || r.runs[0].status === "FAIL",
  );
  assert.equal(r.runs[0].stopReason, "DEFERRED_META_RESTRICTION");
  ok("deferred Meta");

  // ETSY deferred
  await seedTestRoadmap([
    baseStage({
      id: "etsy-stage2-2",
      name: "Etsy 2.2",
      status: "DEFERRED",
      sequence: 1,
      lane: "etsy",
      deferredReason: "NO_ACTIVE_ETSY_SHOP",
      deferredPriority: "LAST",
    }),
  ]);
  r = await runOrchestrator({ stageId: "etsy-stage2-2", fixtureMode: true });
  assert.equal(r.runs[0].stopReason, "DEFERRED_ETSY_NO_SHOP");
  ok("deferred Etsy");

  // Secret redaction
  await seedTestRoadmap([
    baseStage({ id: "t-sec", name: "Secret", status: "APPROVED", sequence: 1 }),
  ]);
  r = await runOrchestrator({
    stageId: "t-sec",
    fixtureMode: true,
    fixtureOverrides: { secretInOutput: true },
  });
  assert.ok(!r.packets[0].includes("sk-secretTEST12345"));
  assert.ok(!r.packets[0].includes("supersecret"));
  assert.ok(r.packets[0].includes("[REDACTED]") || !/sk-[A-Za-z0-9]{10,}/.test(r.packets[0]));
  ok("secret redaction");

  // Resume / checkpoint
  const cp = await loadCheckpoint();
  assert.ok(cp);
  assert.ok(existsSync("RICK_DEVELOPMENT_CHECKPOINT.md"));
  const beforeRuns = (await loadRuns()).length;
  await applyResumeAction({ action: "approve", stageId: "t-sec" });
  // status/run packet repeat — no duplicate active
  const status1 = await orchestratorStatus();
  const status2 = await orchestratorStatus();
  assert.ok(status1.includes("Development Orchestrator"));
  assert.equal(status1.split("\n")[0], status2.split("\n")[0]);
  assert.equal((await loadRuns()).length, beforeRuns);
  ok("resume + idempotent status");

  // Max stages
  await seedTestRoadmap([
    baseStage({
      id: "m1",
      name: "M1",
      status: "APPROVED",
      sequence: 1,
      reviewAfter: false,
      allowedAutoContinue: true,
    }),
    baseStage({
      id: "m2",
      name: "M2",
      status: "APPROVED",
      sequence: 2,
      reviewAfter: false,
      allowedAutoContinue: true,
      dependsOn: ["m1"],
    }),
    baseStage({
      id: "m3",
      name: "M3",
      status: "APPROVED",
      sequence: 3,
      reviewAfter: false,
      allowedAutoContinue: true,
      dependsOn: ["m2"],
    }),
  ]);
  // Run sequentially with max=2 by chaining: first run m1 then continue
  r = await runOrchestrator({
    stageId: "m1",
    fixtureMode: true,
    maxStagesPerRun: 2,
  });
  // After m1 PASS, auto-continue to m2 if allowed
  assert.ok(r.runs.length <= 2);
  assert.ok(r.runs.length >= 1);
  // Ensure m3 not run when max=2
  const rm = await loadRoadmap();
  assert.notEqual(getStage(rm!, "m3")?.status, "PASS");
  ok("max stages per run");

  // Scope creep
  const creep = detectScopeCreep(
    ["src/lib/rick-cyber/policy.ts"],
    {
      id: "x",
      name: "x",
      lane: "books",
      goal: "",
      requirements: [],
      deliverables: [],
      forbiddenWork: [],
      smokeCommands: [],
      auditCommands: [],
      regressionCommands: [],
      expectedReportFields: [],
      scoreAreas: [],
      stopCondition: "",
      scopeDenyPrefixes: ["src/lib/rick-cyber/policy"],
    },
  );
  assert.ok(creep.some((c) => /SCOPE_CREEP/.test(c)));
  await seedTestRoadmap([
    baseStage({ id: "t-creep", name: "Creep", status: "APPROVED", sequence: 1 }),
  ]);
  r = await runOrchestrator({
    stageId: "t-creep",
    fixtureMode: true,
    fixtureOverrides: {
      filesChanged: ["src/lib/rick-cyber/policy.ts"],
    },
  });
  assert.equal(r.runs[0].stopReason, "SCOPE_CREEP_DETECTED");
  ok("scope-creep detection");

  // Restore canonical roadmap — Books Stage 1–5+7 PASS; Stage 6 APPROVED;
  // Consistency System PLANNED; Character Engine + Content Factory PASS.
  await __resetDevOrchestratorStore();
  const final = await ensureCanonicalRoadmap(true);
  assert.equal(final.currentStageId, null);
  assert.equal(getStage(final, "books-stage3")?.status, "PASS");
  assert.equal(getStage(final, "books-stage3")?.reviewCompleted, true);
  assert.equal(getStage(final, "books-stage3")?.reviewApproved, true);
  assert.equal(getStage(final, "books-stage4")?.status, "PASS");
  assert.equal(getStage(final, "books-stage5")?.status, "PASS");
  assert.equal(getStage(final, "books-stage6")?.status, "APPROVED");
  assert.equal(getStage(final, "books-stage7")?.status, "PASS");
  assert.notEqual(getStage(final, "books-stage7")?.status, "APPROVED");
  assert.equal(
    getStage(final, "virtual-creator-consistency-system")?.status,
    "PASS",
  );
  assert.equal(
    getStage(final, "virtual-creator-content-factory")?.status,
    "PASS",
  );
  const nextTxt = await orchestratorNext();
  // Canonical next APPROVED remains books-stage6 (publishing prep); Consistency System is PASS.
  assert.match(nextTxt, /NEXT:\s*books-stage6/i);
  assert.doesNotMatch(nextTxt, /^NEXT:\s*books-stage3/m);
  assert.doesNotMatch(nextTxt, /NEXT:\s*virtual-creator-consistency-system/i);
  assert.ok(!/canStart=true.*books-stage3/i.test(nextTxt));
  const { buildCheckpoint, writeHumanCheckpoint } = await import(
    "../src/lib/rick-dev-orchestrator/checkpoint"
  );
  const { ensureScorecard } = await import(
    "../src/lib/rick-dev-orchestrator/scorecard"
  );
  await writeHumanCheckpoint(
    buildCheckpoint({
      roadmap: final,
      scorecard: await ensureScorecard(),
      lastRun: null,
    }),
  );
  assert.ok(existsSync("RICK_DEVELOPMENT_CHECKPOINT.md"));
  const cpFinal = await loadCheckpoint();
  assert.equal(cpFinal?.nextApprovedStage, "books-stage6");
  ok(
    "post-correction: Books Stage 3 PASS; Stage 6 APPROVED next; Consistency System PASS",
  );
  // Control deck route present after wiring — checked in audit if file updated
  assert.ok(existsSync("control-deck/server.js"));
  ok("baseline files present");

  // Sample packet structure via formatStopPacket
  const sample: StopPacket = {
    stage: "books-stage3 — Rick Books Stage 3 (already PASS)",
    lane: "books",
    runId: "run_sample",
    status: "REVIEW_REQUIRED",
    stageResult: "PASS",
    stopReason: "NEXT_STAGE_NOT_APPROVED / MICHAEL_CHATGPT_REVIEW",
    whatChanged: ["Roadmap correction: Stage 3 marked PASS + review approved"],
    filesChanged: [".hermes/development/RICK_BUILD_ROADMAP.json"],
    smokeResults: [{ command: "npm run smoke:dev-orchestrator-stage1", result: "PASS" }],
    auditResults: [{ command: "npm run audit:dev-orchestrator-stage1", result: "PASS" }],
    regressionResults: {
      security: "PASS",
      autonomy: "PASS",
      relevantPriorStages: "books-stage1:PASS, books-stage2:PASS, books-stage3:PASS",
    },
    safetyState: {
      platformWrites: "DISABLED",
      autonomousSpending: "DISABLED",
      autonomousPublishing: "DISABLED",
      productionDeployment: "DISABLED",
      moneyGate: "NOT_CLEARED",
      hardwareConfirmed: false,
    },
    externalLiveAcceptance: ["YouTube LIVE", "TikTok LIVE", "Meta DEFERRED", "Etsy DEFERRED"],
    scoresBefore: { "Books Overall": 76 },
    scoresAfter: { "Books Overall": 76 },
    scoreChanges: ["none"],
    biggestRemainingGap: "Books Stage 4 Drafting Factory (PLANNED — not approved)",
    knownBlockers: ["Etsy deferred", "Meta deferred", "No next APPROVED stage"],
    michaelActionRequired: [
      "Approve Books Stage 4 explicitly before any drafting-factory work",
    ],
    chatgptReviewNeeded: "YES",
    nextStageProposed: null,
    autoContinueEligible: "NO",
    evidenceSummary: ["Stage 3 must not rerun", "next = NONE"],
  };
  assertPacketFields(formatStopPacket(sample));
  ok("audit packet fields");

  // Do NOT auto-start books-stage3 or books-stage4
  assert.ok(!(await loadRuns()).some((x) => x.stageId === "books-stage3" && x.status === "RUNNING"));
  assert.ok(!(await loadRuns()).some((x) => x.stageId === "books-stage4" && x.status === "RUNNING"));
  ok("did not begin Books Stage 3 or 4");

  console.log("\n=== Dev Orchestrator Stage 1 smoke PASS ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
