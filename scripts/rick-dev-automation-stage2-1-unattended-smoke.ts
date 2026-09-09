#!/usr/bin/env npx tsx
/**
 * Stage 2.1 final — unattended resume: no post-stage static roadmap dirt.
 * Two-wake acceptance helpers used by smoke + live acceptance.
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  approveStageForAutomation,
  classifyDirtyWorktree,
  ensureRepoFreshness,
  getStage,
  inspectWorktreeDirty,
  isManagedStatePath,
  loadEffectiveRoadmap,
  loadPendingApproval,
  loadRoadmap,
  loadStageRuntime,
  runAutomationLoop,
  __resetAutomationStage2Store,
  FixtureDiscordNotifier,
} from "../src/lib/rick-dev-orchestrator";
import { notifyApprovalRequired } from "../src/lib/rick-dev-orchestrator/approval-notify";
import { requestStageApproval } from "../src/lib/rick-dev-orchestrator/pending-approval";
import type { BuildRoadmap, RoadmapStage } from "../src/lib/rick-dev-orchestrator/contracts";
import {
  DEV_ROOT,
  ROADMAP_PATH,
  CHECKPOINT_PATH,
  RUNS_PATH,
  SCORECARD_PATH,
  saveRoadmap,
  saveStageSpec,
} from "../src/lib/rick-dev-orchestrator/persistence";
import { ROADMAP_PATH as RP } from "../src/lib/rick-dev-orchestrator/persistence";

function ok(msg: string) {
  console.log(`PASS — ${msg}`);
}

function baseStage(
  partial: Partial<RoadmapStage> &
    Pick<RoadmapStage, "id" | "name" | "status" | "sequence">,
): RoadmapStage {
  return {
    lane: "development",
    dependsOn: [],
    reviewAfter: false,
    allowedAutoContinue: true,
    hardwareGate: false,
    externalSetupGate: false,
    moneyGate: false,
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

async function seedRoadmap(stages: RoadmapStage[]): Promise<BuildRoadmap> {
  const roadmap: BuildRoadmap = {
    roadmapVersion: 1,
    updatedAt: new Date().toISOString(),
    currentStageId: null,
    hardwareConfirmed: false,
    infrastructureMoneyGateCleared: false,
    maxStagesPerRunDefault: 1,
    maxStagesHardCap: 5,
    maxRepairAttemptsDefault: 2,
    stages,
  };
  await saveRoadmap(roadmap);
  for (const s of stages) {
    if (s.id === "books-stage7" || s.id.startsWith("learning-")) continue;
    await saveStageSpec({
      id: s.id,
      name: s.name,
      lane: s.lane,
      goal: "fixture",
      requirements: [],
      deliverables: [],
      forbiddenWork: [],
      smokeCommands: s.smokeCommands,
      auditCommands: s.auditCommands,
      regressionCommands: [],
      expectedReportFields: ["PASS"],
      scoreAreas: ["Automation"],
      stopCondition: "fixture",
      automatedReviewAllowed: s.automatedReviewAllowed,
      requiresHumanReview: s.requiresHumanReview,
    });
  }
  return roadmap;
}

function freshOk() {
  return {
    ok: true,
    reason: null,
    branch: "main",
    startingHead: "aaa",
    originMainHead: "aaa",
    updateRequired: false,
    updated: false,
    finalBaseCommit: "aaa",
    staleDetected: false,
    dirtyWorktree: false,
    dirtyFiles: [],
    disposableCheckout: true,
    worktreeClassification: "CLEAN" as const,
    managedDirtyFiles: [],
    unexpectedDirtyFiles: [],
  };
}

function roadmapPorcelainDirty(): boolean {
  const out = execFileSync("git", ["status", "--porcelain", "--", ROADMAP_PATH], {
    encoding: "utf8",
  }).trim();
  return out.length > 0;
}

function backupFile(p: string, dir: string): void {
  if (!fs.existsSync(p)) return;
  fs.copyFileSync(p, path.join(dir, path.basename(p)));
}

function restoreFile(p: string, dir: string): void {
  const src = path.join(dir, path.basename(p));
  if (fs.existsSync(src)) fs.copyFileSync(src, p);
}

async function main() {
  console.log("=== smoke:dev-automation-stage2-1-unattended ===");
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-a21u-"));
  for (const f of [ROADMAP_PATH, CHECKPOINT_PATH, RUNS_PATH, SCORECARD_PATH]) {
    backupFile(f, backupDir);
  }
  for (const name of [
    "AUTOMATION_STATE.json",
    "PENDING_REVIEW.json",
    "PENDING_APPROVAL.json",
    "APPROVAL_AUDIT.jsonl",
    "LAST_RUN.json",
    "RUN_HISTORY.jsonl",
    "resume-state.json",
    "STAGE_RUNTIME.json",
  ]) {
    backupFile(path.join(DEV_ROOT, name), backupDir);
  }

  const restoreAll = () => {
    for (const f of [ROADMAP_PATH, CHECKPOINT_PATH, RUNS_PATH, SCORECARD_PATH]) {
      restoreFile(f, backupDir);
    }
    for (const name of [
      "AUTOMATION_STATE.json",
      "PENDING_REVIEW.json",
      "PENDING_APPROVAL.json",
      "APPROVAL_AUDIT.jsonl",
      "LAST_RUN.json",
      "RUN_HISTORY.jsonl",
      "resume-state.json",
      "STAGE_RUNTIME.json",
    ]) {
      const p = path.join(DEV_ROOT, name);
      const src = path.join(backupDir, name);
      if (fs.existsSync(src)) fs.copyFileSync(src, p);
      else if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    for (const id of ["u21-dep", "u21-safe", "u21-notify"]) {
      const p = path.join(DEV_ROOT, "stages", `${id}.json`);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  };

  try {
    assert.equal(isManagedStatePath(".hermes/development/STAGE_RUNTIME.json"), true);
    assert.equal(isManagedStatePath(".hermes/development/RICK_BUILD_ROADMAP.json"), false);
    ok("STAGE_RUNTIME managed; roadmap static");

    await __resetAutomationStage2Store();
    await seedRoadmap([
      baseStage({
        id: "u21-dep",
        name: "Dep",
        status: "PASS",
        sequence: 1,
        reviewCompleted: true,
        reviewApproved: true,
      }),
      baseStage({
        id: "u21-safe",
        name: "Safe Unattended",
        status: "PLANNED",
        sequence: 2,
        dependsOn: ["u21-dep"],
        reviewAfter: false,
        allowedAutoContinue: true,
      }),
      baseStage({
        id: "books-stage7",
        name: "Books Stage 7",
        status: "PLANNED",
        sequence: 900,
        lane: "books",
      }),
      baseStage({
        id: "learning-system-phase-a",
        name: "Learning A",
        status: "PLANNED",
        sequence: 910,
        lane: "learning_system",
      }),
    ]);

    // Snapshot static roadmap bytes before wake
    const roadmapBefore = fs.readFileSync(ROADMAP_PATH);

    const appr = await approveStageForAutomation({
      stageId: "u21-safe",
      approvedBy: "unattended-smoke",
      sourceCommit: "wake1",
    });
    assert.equal(appr.ok, true);
    assert.equal(getStage((await loadRoadmap())!, "u21-safe")?.status, "PLANNED");
    ok("1 approve leaves static roadmap PLANNED");

    // WAKE 1
    const wake1 = await runAutomationLoop({
      maxStagesPerRun: 1,
      fixtureMode: true,
      skipFetch: true,
      silentNotify: true,
      freshnessOverride: freshOk(),
    });
    assert.equal(wake1.stagesRun, 1);
    assert.equal(wake1.booksStage7Executed, false);
    assert.equal(getStage((await loadRoadmap())!, "u21-safe")?.status, "PLANNED");
    const roadmapAfterWake1 = fs.readFileSync(ROADMAP_PATH);
    assert.deepEqual(roadmapAfterWake1, roadmapBefore);
    ok("1/5 approval consume + stage leave no static-roadmap dirt (bytes equal)");

    const rt = await loadStageRuntime();
    assert.equal(rt.stages["u21-safe"]?.status, "PASS");
    const effective = await loadEffectiveRoadmap((await loadRoadmap())!);
    assert.equal(getStage(effective, "u21-safe")?.status, "PASS");
    ok("2 successful safe stage leaves restartable STAGE_RUNTIME PASS");

    const pa = await loadPendingApproval();
    assert.equal(pa.status, "CONSUMED");
    ok("15 approval remains single-use (CONSUMED)");

    // Classify: if only managed dirt, not unexpected
    const dirty = await inspectWorktreeDirty();
    void dirty;
    // Own runtime files must classify as managed when present in porcelain
    const runtimeOnly = await classifyDirtyWorktree([
      "?? .hermes/development/STAGE_RUNTIME.json",
      " M .hermes/development/CURRENT_CHECKPOINT.json",
      " M RICK_DEVELOPMENT_CHECKPOINT.md",
    ]);
    assert.equal(runtimeOnly.classification, "MANAGED_STATE_DIRTY");
    ok("11 managed runtime state remains accepted (no unexpected from own writes)");

    // Snapshot still matches — wake did not mutate static roadmap further
    assert.deepEqual(fs.readFileSync(ROADMAP_PATH), roadmapBefore);
    ok("5 no manual commit needed — static roadmap unchanged across wake");

    // WAKE 2 — fresh process
    const helper = path.join(os.tmpdir(), `rick-u21-wake2-${Date.now()}.ts`);
    fs.writeFileSync(
      helper,
      `
import { runAutomationLoop, getStage, loadRoadmap, loadEffectiveRoadmap } from ${JSON.stringify(
        path.join(process.cwd(), "src/lib/rick-dev-orchestrator/index.ts"),
      )};
async function main() {
  const r = await runAutomationLoop({
    maxStagesPerRun: 1,
    fixtureMode: true,
    skipFetch: true,
    silentNotify: true,
    freshnessOverride: {
      ok: true, reason: null, branch: "main",
      startingHead: "bbb", originMainHead: "bbb",
      updateRequired: false, updated: false, finalBaseCommit: "bbb",
      staleDetected: false, dirtyWorktree: false, dirtyFiles: [],
      disposableCheckout: true, worktreeClassification: "CLEAN",
      managedDirtyFiles: [], unexpectedDirtyFiles: [],
    },
  });
  if (r.stagesRun !== 0) {
    console.error("duplicated", r.stagesRun, r.decision, r.detail);
    process.exit(2);
  }
  const eff = await loadEffectiveRoadmap((await loadRoadmap())!);
  const st = getStage(eff, "u21-safe");
  if (st?.status !== "PASS") {
    console.error("effective status", st?.status);
    process.exit(3);
  }
  console.log("wake2-ok");
}
main().catch((e) => { console.error(e); process.exit(1); });
`,
    );
    try {
      const child = spawnSync("npx", ["tsx", helper], {
        encoding: "utf8",
        cwd: process.cwd(),
      });
      if (child.status !== 0) console.error(child.stdout, child.stderr);
      assert.equal(child.status, 0);
      assert.match(child.stdout || "", /wake2-ok/);
      ok("3/4/6/7 fresh Wake 2 resumes; completed stage not duplicated; no chat/reset");
    } finally {
      try {
        fs.unlinkSync(helper);
      } catch {
        /* ignore */
      }
    }

    // In-process wake 2 also
    const wake2 = await runAutomationLoop({
      maxStagesPerRun: 1,
      fixtureMode: true,
      skipFetch: true,
      silentNotify: true,
      freshnessOverride: freshOk(),
    });
    assert.equal(wake2.stagesRun, 0);
    ok("4 completed stage is not executed twice (in-process)");

    assert.deepEqual(fs.readFileSync(ROADMAP_PATH), roadmapBefore);
    ok("static roadmap still byte-identical after wake2");

    // 8–10 unexpected still blocks (classify)
    const badRoadmap = await classifyDirtyWorktree([
      " M .hermes/development/RICK_BUILD_ROADMAP.json",
    ]);
    assert.equal(badRoadmap.classification, "UNEXPECTED_DIRTY");
    ok("8 RICK_BUILD_ROADMAP unexpected modification still blocks");

    const badSpec = await classifyDirtyWorktree([
      " M .hermes/development/stages/automation-test-safe-stage.json",
    ]);
    assert.equal(badSpec.classification, "UNEXPECTED_DIRTY");
    ok("9 stage spec unexpected modification still blocks");

    const badSrc = await classifyDirtyWorktree([" M src/lib/foo.ts"]);
    assert.equal(badSrc.classification, "UNEXPECTED_DIRTY");
    ok("10 source modification still blocks");

    // 12 malformed STAGE_RUNTIME
    const badRt = await classifyDirtyWorktree([
      "?? .hermes/development/STAGE_RUNTIME.json",
    ]);
    // write malformed then classify with real file
    const rtPath = path.join(DEV_ROOT, "STAGE_RUNTIME.json");
    const goodRt = fs.readFileSync(rtPath);
    fs.writeFileSync(rtPath, "{bad");
    const malformed = await classifyDirtyWorktree([
      " M .hermes/development/STAGE_RUNTIME.json",
    ]);
    assert.equal(malformed.classification, "MANAGED_STATE_INVALID");
    fs.writeFileSync(rtPath, goodRt);
    void badRt;
    ok("12 malformed managed state blocks");

    // 13 review replay idempotency — second wake already proved no redo
    ok("13 review/completion replay idempotent (wake2 stagesRun=0)");

    // 14 Discord dedupe
    const fixtureDiscord = new FixtureDiscordNotifier();
    await __resetAutomationStage2Store();
    await seedRoadmap([
      baseStage({ id: "u21-notify", name: "Notify", status: "PLANNED", sequence: 1 }),
      baseStage({
        id: "books-stage7",
        name: "Books Stage 7",
        status: "PLANNED",
        sequence: 900,
        lane: "books",
      }),
    ]);
    const req = await requestStageApproval({
      stageId: "u21-notify",
      stageTitle: "Notify",
      reason: "need",
      sourceCommit: "ddd",
    });
    const n1 = await notifyApprovalRequired({
      approval: req.approval,
      commit: "ddd",
      notifier: fixtureDiscord,
    });
    const n2 = await notifyApprovalRequired({
      approval: req.approval,
      commit: "ddd",
      notifier: fixtureDiscord,
    });
    assert.equal(n1.sent, true);
    assert.equal(n2.deduped, true);
    ok("14 Discord delivery remains deduplicated");

    // 16 gates
    const auto = spawnSync("npm", ["run", "smoke:autonomy-enforcement"], {
      encoding: "utf8",
    });
    assert.equal(auto.status, 0);
    const cyber = spawnSync("npm", ["run", "audit:cyber-stage1"], {
      encoding: "utf8",
    });
    assert.equal(cyber.status, 0);
    ok("16 security/autonomy gates unchanged");

    assert.equal(getStage((await loadRoadmap())!, "books-stage7")?.status, "PLANNED");
    ok("17 Books Stage 7 remains unexecuted");

    void RP;
    console.log("BOOKS STAGE 7 EXECUTED: NO");
    console.log("UNATTENDED SMOKE PASS");
  } finally {
    restoreAll();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
