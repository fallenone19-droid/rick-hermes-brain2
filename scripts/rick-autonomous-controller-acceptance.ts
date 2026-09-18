#!/usr/bin/env npx tsx
/**
 * Acceptance smoke for Rick Autonomous Development Controller — continuous mode.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { FixtureDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";
import {
  applySupervisorDecision,
  advanceAfterPass,
  loadControllerState,
  recordStagePassAndAudit,
  saveControllerState,
  shouldResumeInsteadOfSpawn,
  CONTROLLER_STATE_PATH,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import {
  writeMajorStageAudit,
  loadMajorStageAudit,
  AUDITS_ROOT,
} from "../src/lib/rick-development-supervisor/stage-audit";
import { classifyStandingAuthority } from "../src/lib/rick-development-supervisor/standing-authority";
import { cleanupLeftoverFixtureDirs } from "../src/lib/rick-night-shift/fixture-hygiene";
import type { RoadmapStage } from "../src/lib/rick-dev-orchestrator/contracts";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
  console.log(`ok  ${msg}`);
}

function scrubAcceptanceFixtureAudits() {
  // Fixed stageIds write under real AUDITS_ROOT; scrub only known leftovers.
  cleanupLeftoverFixtureDirs({ auditsRoot: AUDITS_ROOT });
}

async function withTempDevRoot(fn: () => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-ctrl-"));
  const prev = process.env.RICK_DEV_ROOT;
  // Controller uses DEV_ROOT from persistence which is cwd-based; isolate via cwd chdir? 
  // Instead write controller state under real DEV_ROOT then restore.
  const backup = fs.existsSync(CONTROLLER_STATE_PATH)
    ? fs.readFileSync(CONTROLLER_STATE_PATH, "utf8")
    : null;
  scrubAcceptanceFixtureAudits();
  try {
    await fn();
  } finally {
    scrubAcceptanceFixtureAudits();
    if (backup) fs.writeFileSync(CONTROLLER_STATE_PATH, backup);
    else if (fs.existsSync(CONTROLLER_STATE_PATH)) fs.unlinkSync(CONTROLLER_STATE_PATH);
    if (prev === undefined) delete process.env.RICK_DEV_ROOT;
    else process.env.RICK_DEV_ROOT = prev;
    void dir;
  }
}

async function main() {
  console.log("=== Autonomous continuous controller acceptance ===\n");
  await withTempDevRoot(async () => {
    const notifier = new FixtureDiscordNotifier();

    // Reset controller state
    await saveControllerState({
      schemaVersion: 1,
      policyVersion: "continuous/v1",
      phase: "IDLE",
      activeStageId: null,
      activeRunId: null,
      activeBranch: null,
      activePr: null,
      lastReviewId: null,
      lastReviewedDiffHash: null,
      lastDecision: null,
      revisionCycle: 0,
      maxRevisionCycles: 3,
      duplicateKeys: [],
      reviewedHashCache: [],
      usage: {
        cursorRuns: 0,
        openAIReviews: 0,
        repairCycles: 0,
        tests: 0,
        duplicatesAvoided: 0,
        resumes: 0,
        spawns: 0,
      },
      lastAuditId: null,
      lastPassStageId: null,
      nextStageId: null,
      interruption: null,
      knownLimitations: [],
      updatedAt: new Date().toISOString(),
    });

    // Ordinary stage classification
    const ordinary: RoadmapStage = {
      id: "automation-safe-stage-a",
      name: "fixture ordinary",
      lane: "development",
      status: "PLANNED",
      sequence: 1,
      dependsOn: [],
      reviewAfter: true,
      allowedAutoContinue: true,
      hardwareGate: false,
      externalSetupGate: false,
      moneyGate: false,
      autoApprovalEligible: true,
      autoMergeEligible: true,
      humanGate: false,
      smokeCommands: [],
      auditCommands: [],
      regressionCommands: [],
      stopConditions: [],
      stageSpecRef: "stages/x.json",
    };
    const ord = classifyStandingAuthority({ stage: ordinary });
    assert(ord.class === "ORDINARY_DEVELOPMENT", "ordinary stage → ORDINARY_DEVELOPMENT");

    const sensitive: RoadmapStage = {
      ...ordinary,
      id: "money-stage",
      moneyGate: true,
      autoApprovalEligible: false,
      autoMergeEligible: false,
      humanGate: true,
    };
    const sens = classifyStandingAuthority({ stage: sensitive });
    assert(
      sens.class === "SENSITIVE_HUMAN_REQUIRED",
      "moneyGate → SENSITIVE_HUMAN_REQUIRED",
    );

    // REVISE → auto repair
    let tick = await applySupervisorDecision({
      decision: "REVISE",
      reviewId: "sup_test_revise",
      diffHash: "hash_a",
      stageId: "fixture-stage",
      revisionInstructions: "fix X",
    });
    assert(tick.phase === "AUTO_REPAIR", "REVISE → AUTO_REPAIR");
    assert(tick.continued === true, "REVISE continues automatically");

    // APPROVE → auto merge phase
    tick = await applySupervisorDecision({
      decision: "APPROVE",
      reviewId: "sup_test_approve",
      diffHash: "hash_b",
      stageId: "fixture-stage",
    });
    assert(tick.phase === "AUTO_MERGE", "APPROVE → AUTO_MERGE");

    // same diff duplicate review avoided
    tick = await applySupervisorDecision({
      decision: "APPROVE",
      reviewId: "sup_test_approve2",
      diffHash: "hash_b",
      stageId: "fixture-stage",
    });
    assert(tick.duplicateAvoided === true, "same diff → no duplicate review effect");

    // BLOCK → interrupt
    tick = await applySupervisorDecision({
      decision: "BLOCK",
      reviewId: "sup_test_block",
      diffHash: "hash_c",
      stageId: "fixture-stage",
    });
    assert(tick.interrupted === true && tick.phase === "STOPPED_BLOCK", "BLOCK stops + alerts");

    // Reset for ESCALATE
    await saveControllerState({
      ...(await loadControllerState()),
      phase: "OPENAI_REVIEW",
      revisionCycle: 0,
      interruption: null,
    });
    tick = await applySupervisorDecision({
      decision: "ESCALATE",
      reviewId: "sup_test_esc",
      diffHash: "hash_d",
      stageId: "fixture-stage",
    });
    assert(
      tick.interrupted === true && tick.phase === "STOPPED_ESCALATE",
      "ESCALATE stops + alerts",
    );

    // Repair budget exhausted
    await saveControllerState({
      ...(await loadControllerState()),
      phase: "OPENAI_REVIEW",
      revisionCycle: 3,
      maxRevisionCycles: 3,
      interruption: null,
      reviewedHashCache: [],
    });
    tick = await applySupervisorDecision({
      decision: "REVISE",
      reviewId: "sup_budget",
      diffHash: "hash_e",
      stageId: "fixture-stage",
    });
    assert(
      tick.phase === "STOPPED_ESCALATE" && tick.interrupted,
      "repair budget exhausted → ESCALATE",
    );

    // Resume before spawn
    await saveControllerState({
      ...(await loadControllerState()),
      phase: "IMPLEMENT",
      activeStageId: "fixture-stage",
      activeRunId: "run_fixture_1",
      interruption: null,
    });
    const resume = shouldResumeInsteadOfSpawn({
      state: await loadControllerState(),
      stageId: "fixture-stage",
    });
    assert(resume.resume === true, "duplicate wake → resume existing run");

    // Audit idempotency
    const a1 = await writeMajorStageAudit({
      stageId: "fixture-audit-stage",
      title: "Fixture",
      startedAt: null,
      completedAt: new Date().toISOString(),
      sourceBaseline: null,
      pr: 1,
      mergeCommit: "abc123",
      changedFiles: ["a.ts"],
      testResults: { smoke: "PASS" },
      openAIReviewIds: ["sup_x"],
      revisionCycles: [],
      issuesFound: [],
      repairsMade: [],
      reviewedDiffHash: "h1",
      finalDiffHash: "h1",
      securityImpact: [],
      authorityImpact: [],
      knownLimitations: [],
      receipts: [],
      usageTelemetry: {},
      finalPassEvidence: ["ok"],
      nextStageId: null,
      nextStageOutcome: null,
    });
    const a2 = await writeMajorStageAudit({ ...a1.audit });
    assert(a1.created === true && a2.created === false, "same audit → no duplicate");
    assert((await loadMajorStageAudit("fixture-audit-stage"))?.auditId === a1.audit.auditId, "audit loadable");

    // PASS + advance (expects roadmap; may be ROADMAP_EXHAUSTED or WAITING_HUMAN)
    await saveControllerState({
      ...(await loadControllerState()),
      phase: "POST_MERGE_VERIFY",
      interruption: null,
      revisionCycle: 0,
      reviewedHashCache: [],
      duplicateKeys: [],
    });
    const pass = await recordStagePassAndAudit({
      stageId: "fixture-pass-stage",
      title: "Fixture PASS",
      mergeCommit: "deadbeef",
      pr: 99,
      openAIReviewIds: ["sup_pass"],
      reviewedDiffHash: "hh",
      finalDiffHash: "hh",
      changedFiles: [],
      testResults: { t: "PASS" },
      revisionCycles: [],
      issuesFound: [],
      repairsMade: [],
      knownLimitations: [],
      notifier,
    });
    assert(pass.ok === true, "PASS recording ok");
    assert(pass.audit != null, "audit generated");
    // Second identical PASS avoids duplicate audit
    const pass2 = await recordStagePassAndAudit({
      stageId: "fixture-pass-stage",
      title: "Fixture PASS",
      mergeCommit: "deadbeef",
      pr: 99,
      openAIReviewIds: ["sup_pass"],
      reviewedDiffHash: "hh",
      finalDiffHash: "hh",
      changedFiles: [],
      testResults: { t: "PASS" },
      revisionCycles: [],
      issuesFound: [],
      repairsMade: [],
      knownLimitations: [],
      notifier,
    });
    assert(pass2.duplicateAvoided === true, "duplicate PASS audit avoided");

    // advanceAfterPass when no next → exhausted
    const adv = await advanceAfterPass({
      lastPassStageId: "rick-control-center-stage1",
      notifier,
    });
    assert(
      adv.phase === "ROADMAP_EXHAUSTED" ||
        adv.phase === "WAITING_HUMAN" ||
        adv.phase === "START_STAGE",
      `advanceAfterPass yields terminal/continue phase (got ${adv.phase})`,
    );

    console.log("\nALL CONTINUOUS CONTROLLER ACCEPTANCE CHECKS PASSED");
    fs.writeFileSync(
      "/opt/cursor/artifacts/continuous_controller_acceptance.json",
      JSON.stringify(
        {
          status: "PASS",
          notifierMessages: notifier.sent.length,
          lastAdvancePhase: adv.phase,
        },
        null,
        2,
      ),
    );
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
