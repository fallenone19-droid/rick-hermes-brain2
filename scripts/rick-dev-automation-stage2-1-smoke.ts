#!/usr/bin/env npx tsx
/**
 * Development Automation Stage 2.1 — approval / dirty-worktree deadlock fix.
 *
 * Proves managed-state dirt does not block; unexpected dirt still fail-closes.
 * Does NOT execute Books Stage 7 or learning-system-phase-a.
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  approveStageForAutomation,
  approvePendingApproval,
  classifyDirtyWorktree,
  ensureRepoFreshness,
  getStage,
  isManagedStatePath,
  loadEffectiveRoadmap,
  loadPendingApproval,
  loadRoadmap,
  loadStageRuntime,
  runAutomationLoop,
  __resetAutomationStage2Store,
  FixtureDiscordNotifier,
  MANAGED_STATE_EXACT_REL_PATHS,
  STATIC_CANONICAL_REL_PATHS,
} from "../src/lib/rick-dev-orchestrator";
import { withIsolatedRegressionState } from "../src/lib/rick-dev-orchestrator/test-isolation";
import { notifyApprovalRequired } from "../src/lib/rick-dev-orchestrator/approval-notify";
import type { BuildRoadmap, RoadmapStage } from "../src/lib/rick-dev-orchestrator/contracts";
import {
  DEV_ROOT,
  ROADMAP_PATH,
  CHECKPOINT_PATH,
  RUNS_PATH,
  SCORECARD_PATH,
  HUMAN_CHECKPOINT,
  saveRoadmap,
  saveStageSpec,
} from "../src/lib/rick-dev-orchestrator/persistence";
import { writeAtomicJson } from "../src/lib/rick-dev-orchestrator/atomic";
import { requestStageApproval } from "../src/lib/rick-dev-orchestrator/pending-approval";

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
    currentStageId: stages.find((s) => s.status === "APPROVED")?.id || null,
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

function backupFile(p: string, dir: string): void {
  if (!fs.existsSync(p)) return;
  fs.copyFileSync(p, path.join(dir, path.basename(p)));
}

function restoreFile(p: string, dir: string): void {
  const src = path.join(dir, path.basename(p));
  if (fs.existsSync(src)) fs.copyFileSync(src, p);
}

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function makeIsolatedRepo(): string {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-a21-repo-"));
  git(repoDir, ["init"]);
  git(repoDir, ["config", "user.email", "stage21@test"]);
  git(repoDir, ["config", "user.name", "stage21"]);
  fs.mkdirSync(path.join(repoDir, ".hermes", "development", "stages"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(repoDir, ".hermes", "development", "reports"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(repoDir, "rick"), { recursive: true });
  fs.writeFileSync(path.join(repoDir, "package.json"), '{"name":"t"}\n');
  fs.writeFileSync(path.join(repoDir, "AGENTS.md"), "# agents\n");
  fs.writeFileSync(path.join(repoDir, "rick", "LOCKED-PLAN.md"), "# plan\n");
  fs.writeFileSync(
    path.join(repoDir, ".hermes", "development", "RICK_BUILD_ROADMAP.json"),
    JSON.stringify({ roadmapVersion: 1, stages: [] }, null, 2),
  );
  fs.writeFileSync(
    path.join(
      repoDir,
      ".hermes",
      "development",
      "stages",
      "automation-test-safe-stage.json",
    ),
    JSON.stringify({ id: "automation-test-safe-stage" }, null, 2),
  );
  fs.writeFileSync(
    path.join(repoDir, ".hermes", "development", "CURRENT_CHECKPOINT.json"),
    JSON.stringify({ updatedAt: new Date().toISOString(), lastStage: null }, null, 2),
  );
  fs.writeFileSync(
    path.join(repoDir, ".gitignore"),
    [
      ".hermes/development/AUTOMATION_STATE.json",
      ".hermes/development/PENDING_APPROVAL.json",
      ".hermes/development/PENDING_REVIEW.json",
      ".hermes/development/APPROVAL_AUDIT.jsonl",
      ".hermes/development/LAST_RUN.json",
      ".hermes/development/RUN_HISTORY.jsonl",
      ".hermes/development/resume-state.json",
      ".hermes/development/reports/",
      "",
    ].join("\n"),
  );
  git(repoDir, ["add", "."]);
  git(repoDir, ["commit", "-m", "init"]);
  git(repoDir, ["branch", "-M", "main"]);
  const head = git(repoDir, ["rev-parse", "HEAD"]);
  git(repoDir, ["update-ref", "refs/remotes/origin/main", head]);
  return repoDir;
}

async function assertIsoUnexpectedBlocks(
  repoDir: string,
  relPath: string,
  label: string,
) {
  const abs = path.join(repoDir, relPath);
  const existed = fs.existsSync(abs);
  const prev = existed ? fs.readFileSync(abs) : null;
  try {
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(
      abs,
      (prev ? prev.toString() : "") + "\n/* stage21 unexpected */\n",
    );
    const f = await ensureRepoFreshness({
      cwd: repoDir,
      skipFetch: true,
      forceResetToOriginMain: false,
    });
    assert.equal(f.ok, false, label);
    assert.equal(f.reason, "WORKTREE_DIRTY", label);
    assert.equal(f.worktreeClassification, "UNEXPECTED_DIRTY", label);
    ok(label);
  } finally {
    if (prev) fs.writeFileSync(abs, prev);
    else {
      try {
        fs.unlinkSync(abs);
      } catch {
        /* ignore */
      }
    }
  }
}

async function main() {
  console.log("=== smoke:dev-automation-stage2-1 ===");
  const iso = await withIsolatedRegressionState(
    { fixtureReview: true, label: "stage2-1-smoke" },
    async () => {
      await runStage21Body();
    },
  );
  if (!iso.ok || iso.status !== "PASS") {
    throw new Error(
      iso.error ||
        `nested isolation failed: ${iso.status} diffs=${iso.diffs.join(",")}`,
    );
  }
}

async function runStage21Body() {
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-a21-backup-"));
  for (const f of [
    ROADMAP_PATH,
    CHECKPOINT_PATH,
    RUNS_PATH,
    SCORECARD_PATH,
    HUMAN_CHECKPOINT,
    path.join(process.cwd(), ".hermes/memory/rick-progress.jsonl"),
  ]) {
    backupFile(f, backupDir);
  }
  backupFile(path.join(DEV_ROOT, "stages", "books-stage7.json"), backupDir);
  for (const name of [
    "AUTOMATION_STATE.json",
    "PENDING_REVIEW.json",
    "PENDING_APPROVAL.json",
    "APPROVAL_AUDIT.jsonl",
    "LAST_RUN.json",
    "RUN_HISTORY.jsonl",
    "resume-state.json",
  ]) {
    backupFile(path.join(DEV_ROOT, name), backupDir);
  }
  // Clean fixture stage specs created by prior failed runs
  for (const id of ["s21-dep", "s21-safe", "s21-fresh", "s21-notify"]) {
    const p = path.join(DEV_ROOT, "stages", `${id}.json`);
    if (fs.existsSync(p)) backupFile(p, backupDir);
  }

  const restoreAll = () => {
    for (const f of [
      ROADMAP_PATH,
      CHECKPOINT_PATH,
      RUNS_PATH,
      SCORECARD_PATH,
      HUMAN_CHECKPOINT,
      path.join(process.cwd(), ".hermes/memory/rick-progress.jsonl"),
    ]) {
      restoreFile(f, backupDir);
    }
    restoreFile(path.join(DEV_ROOT, "stages", "books-stage7.json"), backupDir);
    for (const name of [
      "AUTOMATION_STATE.json",
      "PENDING_REVIEW.json",
      "PENDING_APPROVAL.json",
      "APPROVAL_AUDIT.jsonl",
      "LAST_RUN.json",
      "RUN_HISTORY.jsonl",
      "resume-state.json",
    ]) {
      const p = path.join(DEV_ROOT, name);
      const src = path.join(backupDir, name);
      if (fs.existsSync(src)) fs.copyFileSync(src, p);
      else if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    for (const id of ["s21-dep", "s21-safe", "s21-fresh", "s21-notify"]) {
      const p = path.join(DEV_ROOT, "stages", `${id}.json`);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  };

  const repoDir = makeIsolatedRepo();

  try {
    const liveBefore = await loadRoadmap();
    assert.ok(liveBefore);
    assert.equal(getStage(liveBefore!, "books-stage7")?.status, "PASS");
    assert.equal(
      getStage(liveBefore!, "learning-system-phase-a")?.status,
      "PASS",
    );
    ok("preflight: books-stage7 PASS + learning-system-phase-a PASS");

    assert.equal(
      isManagedStatePath(".hermes/development/PENDING_APPROVAL.json"),
      true,
    );
    assert.equal(
      isManagedStatePath(".hermes/development/RICK_BUILD_ROADMAP.json"),
      false,
    );
    assert.equal(
      isManagedStatePath(".hermes/development/stages/books-stage7.json"),
      false,
    );
    assert.equal(isManagedStatePath("AGENTS.md"), false);
    assert.equal(isManagedStatePath("package.json"), false);
    assert.equal(isManagedStatePath("rick/LOCKED-PLAN.md"), false);
    assert.equal(
      isManagedStatePath(".hermes/development/reports/x-STOP-PACKET.md"),
      true,
    );
    assert.equal(
      isManagedStatePath(".hermes/development/reports/../../RICK_BUILD_ROADMAP.json"),
      false,
    );
    ok("allowlist exact/scoped (no broad .hermes/development)");

    await __resetAutomationStage2Store();
    await seedRoadmap([
      baseStage({
        id: "s21-dep",
        name: "Dep",
        status: "PASS",
        sequence: 1,
        reviewAfter: false,
        reviewCompleted: true,
        reviewApproved: true,
      }),
      baseStage({
        id: "s21-safe",
        name: "Safe",
        status: "PLANNED",
        sequence: 2,
        dependsOn: ["s21-dep"],
        reviewAfter: false,
        allowedAutoContinue: true,
      }),
      baseStage({
        id: "books-stage7",
        name: "Books Stage 7",
        status: "PASS",
        sequence: 900,
        lane: "books",
        reviewAfter: true,
        allowedAutoContinue: false,
      }),
      baseStage({
        id: "learning-system-phase-a",
        name: "Learning Phase A",
        status: "PLANNED",
        sequence: 910,
        lane: "learning_system",
      }),
    ]);

    // 1. approval CLI creates expected managed-state mutations
    const beforeRoadmap = JSON.stringify(await loadRoadmap());
    const approved = await approveStageForAutomation({
      stageId: "s21-safe",
      approvedBy: "stage21-smoke",
      sourceCommit: "aaa",
    });
    assert.equal(approved.ok, true);
    assert.equal(approved.approval.status, "APPROVED");
    assert.equal(approved.approval.stageId, "s21-safe");
    assert.ok(fs.existsSync(path.join(DEV_ROOT, "PENDING_APPROVAL.json")));
    assert.equal(JSON.stringify(await loadRoadmap()), beforeRoadmap);
    assert.equal(getStage((await loadRoadmap())!, "s21-safe")?.status, "PLANNED");
    ok("1 approval CLI creates managed-state only (roadmap untouched)");

    // 2. managed-state-only dirty worktree does NOT block (isolated repo)
    const managedClass = await classifyDirtyWorktree([
      "?? .hermes/development/PENDING_APPROVAL.json",
      " M .hermes/development/CURRENT_CHECKPOINT.json",
      "?? .hermes/development/APPROVAL_AUDIT.jsonl",
    ]);
    assert.equal(managedClass.classification, "MANAGED_STATE_DIRTY");
    // Tracked checkpoint dirty in isolated repo
    fs.writeFileSync(
      path.join(repoDir, ".hermes", "development", "CURRENT_CHECKPOINT.json"),
      JSON.stringify(
        { updatedAt: new Date().toISOString(), lastStage: "x", lastRunId: "r" },
        null,
        2,
      ),
    );
    // Untracked managed (even if gitignored — force add path via writing + classify)
    fs.writeFileSync(
      path.join(repoDir, ".hermes", "development", "PENDING_APPROVAL.json"),
      JSON.stringify(
        {
          approvalId: "appr_x",
          stageId: "s",
          status: "APPROVED",
          stageTitle: "s",
          reason: null,
          requestedAt: null,
          requestedBy: null,
          scope: null,
          expiresAt: null,
          allowedParameters: {},
          singleUse: true,
          consumedAt: null,
          sourceCommit: null,
          notificationDeliveryKey: null,
          approvedAt: null,
          approvedBy: null,
        },
        null,
        2,
      ),
    );
    // Force tracked-like dirt: temporarily remove from gitignore effect by adding -f
    git(repoDir, ["add", "-f", ".hermes/development/PENDING_APPROVAL.json"]);
    // Now it's staged — still dirty porcelain. Reset soft? Use --intent?
    // Simpler: modify tracked CURRENT_CHECKPOINT only (already done) — that's enough managed dirt
    git(repoDir, ["reset", "HEAD", ".hermes/development/PENDING_APPROVAL.json"]);
    const managedFresh = await ensureRepoFreshness({
      cwd: repoDir,
      skipFetch: true,
      forceResetToOriginMain: false,
    });
    assert.equal(managedFresh.ok, true, JSON.stringify(managedFresh));
    assert.equal(managedFresh.worktreeClassification, "MANAGED_STATE_DIRTY");
    ok("2 managed-state-only dirty does not block");

    // Restore checkpoint to clean for subsequent unexpected tests
    git(repoDir, ["checkout", "--", ".hermes/development/CURRENT_CHECKPOINT.json"]);

    // 3–8 unexpected dirty blocks (isolated)
    await assertIsoUnexpectedBlocks(
      repoDir,
      "src/probe.ts",
      "3 source file dirty DOES block",
    );
    await assertIsoUnexpectedBlocks(
      repoDir,
      ".hermes/development/RICK_BUILD_ROADMAP.json",
      "4 roadmap dirty DOES block",
    );
    await assertIsoUnexpectedBlocks(
      repoDir,
      ".hermes/development/stages/automation-test-safe-stage.json",
      "5 stage spec dirty DOES block",
    );
    await assertIsoUnexpectedBlocks(repoDir, "AGENTS.md", "6 AGENTS.md dirty DOES block");
    await assertIsoUnexpectedBlocks(
      repoDir,
      "rick/LOCKED-PLAN.md",
      "7 LOCKED-PLAN dirty DOES block",
    );
    await assertIsoUnexpectedBlocks(
      repoDir,
      "package.json",
      "8 package.json dirty DOES block",
    );

    // 9. mixed managed + unexpected blocks
    const mixed = await classifyDirtyWorktree([
      "?? .hermes/development/PENDING_APPROVAL.json",
      " M package.json",
    ]);
    assert.equal(mixed.classification, "UNEXPECTED_DIRTY");
    assert.ok(mixed.unexpectedFiles.includes("package.json"));
    // isolated: checkpoint managed + package unexpected
    fs.writeFileSync(
      path.join(repoDir, ".hermes", "development", "CURRENT_CHECKPOINT.json"),
      JSON.stringify({ updatedAt: new Date().toISOString() }, null, 2),
    );
    fs.writeFileSync(
      path.join(repoDir, "package.json"),
      '{"name":"dirty"}\n',
    );
    const mixedFresh = await ensureRepoFreshness({
      cwd: repoDir,
      skipFetch: true,
      forceResetToOriginMain: false,
    });
    assert.equal(mixedFresh.ok, false);
    assert.equal(mixedFresh.worktreeClassification, "UNEXPECTED_DIRTY");
    git(repoDir, ["checkout", "--", "."]);
    ok("9 mixed managed-state + unexpected dirty blocks");

    // 10. malformed managed-state file blocks
    const badClass = await classifyDirtyWorktree([
      " M .hermes/development/PENDING_APPROVAL.json",
    ]);
    // write malformed into a temp path and validate via classify with real file in repo
    fs.writeFileSync(
      path.join(repoDir, ".hermes", "development", "CURRENT_CHECKPOINT.json"),
      "NOT_JSON{{{",
    );
    const badFresh = await ensureRepoFreshness({
      cwd: repoDir,
      skipFetch: true,
      forceResetToOriginMain: false,
    });
    assert.equal(badFresh.ok, false);
    assert.equal(badFresh.worktreeClassification, "MANAGED_STATE_INVALID");
    git(repoDir, ["checkout", "--", "."]);
    void badClass;
    ok("10 malformed managed-state file blocks");

    // 11. stale approval blocks
    const stale = await approvePendingApproval({
      approvalId: "appr_does_not_exist",
    });
    assert.equal(stale.ok, false);
    ok("11 stale approval blocks");

    // 12. valid approval resumes and executes exactly once
    const wake1 = await runAutomationLoop({
      maxStagesPerRun: 1,
      fixtureMode: true,
      skipFetch: true,
      silentNotify: true,
      freshnessOverride: freshOk(),
    });
    assert.equal(wake1.booksStage7Executed, false);
    assert.equal(wake1.stagesRun, 1);
    assert.equal(getStage((await loadRoadmap())!, "s21-safe")?.status, "PLANNED");
    assert.equal(
      getStage(await loadEffectiveRoadmap((await loadRoadmap())!), "s21-safe")
        ?.status,
      "PASS",
    );
    assert.equal((await loadStageRuntime()).stages["s21-safe"]?.status, "PASS");
    const paAfter = await loadPendingApproval();
    assert.equal(paAfter.status, "CONSUMED");
    ok("12 valid approval resumes and executes exactly once");

    // 13. consumed approval does not execute again
    const wake2 = await runAutomationLoop({
      maxStagesPerRun: 1,
      fixtureMode: true,
      skipFetch: true,
      silentNotify: true,
      freshnessOverride: freshOk(),
    });
    assert.equal(wake2.stagesRun, 0);
    assert.equal(getStage((await loadRoadmap())!, "books-stage7")?.status, "PASS");
    assert.equal(
      getStage((await loadRoadmap())!, "learning-system-phase-a")?.status,
      "PLANNED",
    ); // synthetic seed still PLANNED — live restore asserted after restoreAll
    ok("13 consumed approval does not execute again");

    // 14. fresh process can resume after approval
    await __resetAutomationStage2Store();
    await seedRoadmap([
      baseStage({
        id: "s21-dep",
        name: "Dep",
        status: "PASS",
        sequence: 1,
        reviewAfter: false,
        reviewCompleted: true,
        reviewApproved: true,
      }),
      baseStage({
        id: "s21-fresh",
        name: "Fresh Proc",
        status: "PLANNED",
        sequence: 2,
        dependsOn: ["s21-dep"],
        reviewAfter: false,
        allowedAutoContinue: true,
      }),
      baseStage({
        id: "books-stage7",
        name: "Books Stage 7",
        status: "PASS",
        sequence: 900,
        lane: "books",
      }),
      baseStage({
        id: "learning-system-phase-a",
        name: "Learning Phase A",
        status: "PLANNED",
        sequence: 910,
        lane: "learning_system",
      }),
    ]);
    const appr = await approveStageForAutomation({
      stageId: "s21-fresh",
      approvedBy: "stage21-smoke",
      sourceCommit: "bbb",
    });
    assert.equal(appr.ok, true);
    const helper = path.join(
      os.tmpdir(),
      `rick-stage21-fresh-${Date.now()}.ts`,
    );
    fs.writeFileSync(
      helper,
      `
import { runAutomationLoop } from ${JSON.stringify(
        path.join(process.cwd(), "src/lib/rick-dev-orchestrator/automation-loop.ts"),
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
  if (r.stagesRun !== 1) {
    console.error("stagesRun", r.stagesRun, r.decision, r.detail);
    process.exit(2);
  }
  console.log("fresh-process-ok");
}
main().catch((e) => { console.error(e); process.exit(1); });
`,
    );
    try {
      const child = spawnSync("npx", ["tsx", helper], {
        encoding: "utf8",
        cwd: process.cwd(),
      });
      if (child.status !== 0) {
        console.error(child.stdout, child.stderr);
      }
      assert.equal(child.status, 0, "fresh process exit");
      assert.match(child.stdout || "", /fresh-process-ok/);
      assert.equal(
        getStage((await loadRoadmap())!, "s21-fresh")?.status,
        "PLANNED",
      );
      assert.equal(
        getStage(
          await loadEffectiveRoadmap((await loadRoadmap())!),
          "s21-fresh",
        )?.status,
        "PASS",
      );
      ok("14 fresh process can resume after approval");
    } finally {
      try {
        fs.unlinkSync(helper);
      } catch {
        /* ignore */
      }
    }

    // Discord dedupe
    const fixtureDiscord = new FixtureDiscordNotifier();
    await __resetAutomationStage2Store();
    await seedRoadmap([
      baseStage({
        id: "s21-notify",
        name: "Notify",
        status: "PLANNED",
        sequence: 1,
      }),
      baseStage({
        id: "books-stage7",
        name: "Books Stage 7",
        status: "PASS",
        sequence: 900,
        lane: "books",
      }),
      baseStage({
        id: "learning-system-phase-a",
        name: "Learning Phase A",
        status: "PLANNED",
        sequence: 910,
        lane: "learning_system",
      }),
    ]);
    const req = await requestStageApproval({
      stageId: "s21-notify",
      stageTitle: "Notify",
      reason: "need approval",
      sourceCommit: "ccc",
    });
    const n1 = await notifyApprovalRequired({
      approval: req.approval,
      commit: "ccc",
      notifier: fixtureDiscord,
    });
    const n2 = await notifyApprovalRequired({
      approval: req.approval,
      commit: "ccc",
      notifier: fixtureDiscord,
    });
    assert.equal(n1.sent, true);
    assert.equal(n2.deduped, true);
    assert.equal(fixtureDiscord.sent.length, 1);
    ok("discord dedupe remains intact");

    // 15. safety/autonomy/security gates unchanged
    const auto = spawnSync("npm", ["run", "smoke:autonomy-enforcement"], {
      encoding: "utf8",
    });
    assert.equal(auto.status, 0, auto.stderr || auto.stdout);
    ok("15 autonomy gate unchanged");

    const cyber = spawnSync("npm", ["run", "audit:cyber-stage1"], {
      encoding: "utf8",
    });
    assert.equal(cyber.status, 0, cyber.stderr || cyber.stdout);
    ok("15 security gate unchanged");

    void MANAGED_STATE_EXACT_REL_PATHS;
    void STATIC_CANONICAL_REL_PATHS;
    void writeAtomicJson;

    console.log("BOOKS STAGE 7 EXECUTED: NO");
    console.log("LEARNING SYSTEM PHASE A EXECUTED: NO");
    console.log("SMOKE PASS");
  } finally {
    restoreAll();
    try {
      fs.rmSync(repoDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
