#!/usr/bin/env npx tsx
/**
 * Development Automation Stage 2 — focused smoke + 10-run soak.
 * Does NOT execute Books Stage 7.
 * Backs up and restores canonical roadmap files so the live tree is not destroyed.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  writeAtomicFile,
  writeAtomicJson,
  ensureRepoFreshness,
  inspectWorktreeDirty,
  runAutomationLoop,
  __resetAutomationStage2Store,
  loadAutomationState,
  saveAutomationState,
  emptyAutomationState,
  markCompletion,
  buildIdempotencyKey,
  isCompleted,
  loadPendingReview,
  savePendingReview,
  emptyPendingReview,
  loadPendingApproval,
  requestStageApproval,
  approvePendingApproval,
  rejectPendingApproval,
  consumeApprovedApproval,
  decideResumeAction,
  classifyRecoverable,
  classifyIntegrity,
  FixtureDiscordNotifier,
  getStage,
  nextApprovedStage,
  canStartStage,
  loadRoadmap,
} from "../src/lib/rick-dev-orchestrator";
import { notifyApprovalRequired } from "../src/lib/rick-dev-orchestrator/approval-notify";
import type { BuildRoadmap, RoadmapStage } from "../src/lib/rick-dev-orchestrator/contracts";
import {
  saveResumeState,
  clearResumeState,
} from "../src/lib/rick-dev-orchestrator/quota-recovery";
import { loadLastRun } from "../src/lib/rick-dev-orchestrator/run-ledger";
import { formatAutomationStatus } from "../src/lib/rick-dev-orchestrator/automation-status";
import {
  DEV_ROOT,
  ROADMAP_PATH,
  CHECKPOINT_PATH,
  RUNS_PATH,
  SCORECARD_PATH,
  saveRoadmap,
  saveStageSpec,
} from "../src/lib/rick-dev-orchestrator/persistence";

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
    reviewAfter: true,
    allowedAutoContinue: false,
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
    // Never overwrite real stage specs (e.g. books-stage7) with fixtures.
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

function freshOk(
  partial?: Partial<
    import("../src/lib/rick-dev-orchestrator/repo-freshness").RepoFreshnessResult
  >,
) {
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
    ...partial,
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

async function main() {
  console.log("=== smoke:dev-automation-stage2 ===");
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-a2-backup-"));
  for (const f of [ROADMAP_PATH, CHECKPOINT_PATH, RUNS_PATH, SCORECARD_PATH]) {
    backupFile(f, backupDir);
  }
  backupFile(path.join(DEV_ROOT, "stages", "books-stage7.json"), backupDir);
  // also backup stage2 state files
  for (const name of [
    "AUTOMATION_STATE.json",
    "PENDING_REVIEW.json",
    "PENDING_APPROVAL.json",
    "LAST_RUN.json",
    "RUN_HISTORY.jsonl",
    "resume-state.json",
  ]) {
    backupFile(path.join(DEV_ROOT, name), backupDir);
  }

  const restoreAll = () => {
    for (const f of [ROADMAP_PATH, CHECKPOINT_PATH, RUNS_PATH, SCORECARD_PATH]) {
      restoreFile(f, backupDir);
    }
    restoreFile(path.join(DEV_ROOT, "stages", "books-stage7.json"), backupDir);
    for (const name of [
      "AUTOMATION_STATE.json",
      "PENDING_REVIEW.json",
      "PENDING_APPROVAL.json",
      "LAST_RUN.json",
      "RUN_HISTORY.jsonl",
      "resume-state.json",
    ]) {
      const p = path.join(DEV_ROOT, name);
      const src = path.join(backupDir, name);
      if (fs.existsSync(src)) fs.copyFileSync(src, p);
      else if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  };

  try {
    // Pre-check live roadmap for books-stage7
    const liveBefore = await loadRoadmap();
    assert.ok(liveBefore);
    assert.equal(getStage(liveBefore!, "books-stage7")?.status, "PLANNED");
    ok("20 Books Stage 7 PLANNED on live roadmap (pre)");

    // 1–2 atomic persistence
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-atomic-"));
    const jf = path.join(tmp, "x.json");
    await writeAtomicJson(jf, { a: 1 });
    assert.deepEqual(JSON.parse(fs.readFileSync(jf, "utf8")), { a: 1 });
    await writeAtomicFile(path.join(tmp, "t.txt"), "hello\n");
    assert.equal(fs.readFileSync(path.join(tmp, "t.txt"), "utf8"), "hello\n");
    ok("1–2 persistent state + atomic persistence");

    await __resetAutomationStage2Store();
    await clearResumeState();

    let roadmap = await seedRoadmap([
      baseStage({ id: "auto2-dep", name: "Dep", status: "PASS", sequence: 1 }),
      baseStage({
        id: "auto2-safe",
        name: "Safe fixture stage",
        status: "APPROVED",
        sequence: 2,
        dependsOn: ["auto2-dep"],
      }),
      baseStage({
        id: "books-stage7",
        name: "Books Stage 7",
        status: "PLANNED",
        sequence: 260,
        lane: "books",
      }),
      baseStage({
        id: "auto2-planned",
        name: "Planned needs approval",
        status: "PLANNED",
        sequence: 3,
      }),
    ]);

    assert.equal(canStartStage(roadmap, getStage(roadmap, "auto2-safe")!).ok, true);
    assert.equal(
      canStartStage(roadmap, getStage(roadmap, "auto2-planned")!).ok,
      false,
    );
    assert.equal(
      canStartStage(roadmap, getStage(roadmap, "books-stage7")!).reason,
      "STAGE_NOT_APPROVED",
    );
    ok("6–7 approved-stage start + planned-stage refusal");

    let st = emptyAutomationState();
    const key = buildIdempotencyKey({
      runId: "run_x",
      stageId: "auto2-safe",
      operation: "stage_execute",
    });
    st = markCompletion(st, key);
    await saveAutomationState(st);
    assert.equal(isCompleted(await loadAutomationState(), key), true);
    ok("3 brand-new-process resume markers");

    const runA = await runAutomationLoop({
      maxStagesPerRun: 1,
      fixtureMode: true,
      skipFetch: true,
      silentNotify: true,
      freshnessOverride: freshOk(),
    });
    assert.equal(runA.booksStage7Executed, false);
    assert.equal(runA.stagesRun, 1);
    ok(`chat-independent wake A stagesRun=${runA.stagesRun}`);

    const afterA = await loadAutomationState();
    assert.ok(Object.keys(afterA.completionMarkers).length >= 1);

    const runB = await runAutomationLoop({
      maxStagesPerRun: 1,
      fixtureMode: true,
      skipFetch: true,
      silentNotify: true,
      freshnessOverride: freshOk(),
    });
    assert.equal(runB.booksStage7Executed, false);
    assert.equal(runB.stagesRun, 0);
    ok(`3 chat-independent wake B no redo decision=${runB.decision}`);

    await savePendingReview(
      emptyPendingReview({
        reviewId: "rev_test",
        stageId: "auto2-safe",
        status: "READY",
        runId: "run_review",
        stopPacketHash: "abc",
        createdAt: new Date().toISOString(),
        idempotencyKey: "run_review:auto2-safe:openai_review:v1",
      }),
    );
    const decReview = await decideResumeAction({
      roadmap: (await loadRoadmap())!,
      automation: await loadAutomationState(),
      freshness: freshOk(),
    });
    assert.equal(decReview.action, "RESUME_OPENAI_REVIEW");
    ok("8 pending-review resume detection");

    let auto = await loadAutomationState();
    auto = markCompletion(auto, "run_review:auto2-safe:openai_review:v1");
    await saveAutomationState(auto);
    await savePendingReview({
      ...(await loadPendingReview()),
      status: "APPLIED",
      reviewApplied: true,
    });
    ok("9 review idempotency markers");
    await savePendingReview(emptyPendingReview());

    await __resetAutomationStage2Store();
    roadmap = await seedRoadmap([
      baseStage({
        id: "auto2-planned",
        name: "Needs approval",
        status: "PLANNED",
        sequence: 1,
      }),
      baseStage({
        id: "books-stage7",
        name: "Books 7",
        status: "PLANNED",
        sequence: 260,
        lane: "books",
      }),
    ]);

    const waitRun = await runAutomationLoop({
      maxStagesPerRun: 1,
      fixtureMode: true,
      skipFetch: true,
      silentNotify: true,
      freshnessOverride: freshOk({ finalBaseCommit: "commit1" }),
      requestApprovalForStageId: "auto2-planned",
    });
    assert.equal(waitRun.decision, "WAIT_FOR_APPROVAL");
    assert.equal(waitRun.exitCode, 0);
    const pa = await loadPendingApproval();
    assert.equal(pa.status, "REQUESTED");
    ok("10 pending-approval creation");

    const fixtureDiscord = new FixtureDiscordNotifier();
    const n1 = await notifyApprovalRequired({
      approval: pa,
      commit: "commit1",
      notifier: fixtureDiscord,
    });
    assert.equal(n1.sent, true);
    const n2 = await notifyApprovalRequired({
      approval: pa,
      commit: "commit1",
      notifier: fixtureDiscord,
    });
    assert.equal(n2.deduped, true);
    assert.equal(fixtureDiscord.sent.length, 1);
    ok("14 Discord persistent dedupe");

    assert.equal(
      (await approvePendingApproval({ approvalId: "appr_missing" })).ok,
      false,
    );
    ok("12 stale approval rejection");

    assert.equal(
      (await approvePendingApproval({ approvalId: pa.approvalId! })).ok,
      true,
    );
    assert.equal(
      (await approvePendingApproval({ approvalId: pa.approvalId! })).ok,
      true,
    );
    ok("11 approval mark APPROVED idempotent");

    const consumed = await consumeApprovedApproval({
      approvalId: pa.approvalId!,
      roadmap: (await loadRoadmap())!,
    });
    assert.equal(consumed.ok, true);
    assert.equal(getStage(consumed.roadmap!, "auto2-planned")?.status, "APPROVED");
    assert.equal(
      (
        await consumeApprovedApproval({
          approvalId: pa.approvalId!,
          roadmap: consumed.roadmap!,
        })
      ).ok,
      true,
    );
    assert.equal(
      (await rejectPendingApproval({ approvalId: pa.approvalId! })).ok,
      false,
    );
    ok("11/13 approval consumption + duplicate reject blocked");

    const afterApproveWake = await runAutomationLoop({
      maxStagesPerRun: 1,
      fixtureMode: true,
      skipFetch: true,
      silentNotify: true,
      freshnessOverride: freshOk(),
    });
    assert.equal(afterApproveWake.booksStage7Executed, false);
    assert.equal(afterApproveWake.stagesRun, 1);
    ok(`13 approval resume executed stage stages=${afterApproveWake.stagesRun}`);

    // Stage 2.1: unexpected dirt still blocks; managed-only dirt must not.
    const unexpectedProbe = path.join(process.cwd(), ".__rick_stage2_unexpected_dirty__");
    fs.writeFileSync(unexpectedProbe, "unexpected");
    try {
      const dirtyFresh = await ensureRepoFreshness({
        skipFetch: true,
        forceResetToOriginMain: false,
      });
      assert.equal(dirtyFresh.ok, false);
      assert.equal(dirtyFresh.reason, "WORKTREE_DIRTY");
      assert.equal(dirtyFresh.worktreeClassification, "UNEXPECTED_DIRTY");
      ok("5 dirty-worktree protection (unexpected file)");
    } finally {
      try {
        fs.unlinkSync(unexpectedProbe);
      } catch {
        /* ignore */
      }
    }

    const staleDec = await decideResumeAction({
      roadmap: (await loadRoadmap())!,
      automation: emptyAutomationState(),
      freshness: {
        ok: false,
        reason: "STALE_CHECKOUT",
        branch: "main",
        startingHead: "old",
        originMainHead: "new",
        updateRequired: true,
        updated: false,
        finalBaseCommit: "old",
        staleDetected: true,
        dirtyWorktree: false,
        dirtyFiles: [],
        disposableCheckout: false,
      },
    });
    assert.equal(staleDec.action, "RETRY_RECOVERABLE");
    ok("4 stale-main detection");

    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-fresh-"));
    execFileSync("git", ["init", "-b", "main"], { cwd: repoDir });
    execFileSync("git", ["config", "user.email", "test@example.com"], {
      cwd: repoDir,
    });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: repoDir });
    fs.writeFileSync(path.join(repoDir, "a.txt"), "1\n");
    execFileSync("git", ["add", "."], { cwd: repoDir });
    execFileSync("git", ["commit", "-m", "c1"], { cwd: repoDir });
    const oldHead = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: repoDir,
    })
      .toString()
      .trim();
    fs.writeFileSync(path.join(repoDir, "a.txt"), "2\n");
    execFileSync("git", ["add", "."], { cwd: repoDir });
    execFileSync("git", ["commit", "-m", "c2"], { cwd: repoDir });
    const newHead = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: repoDir,
    })
      .toString()
      .trim();
    execFileSync("git", ["update-ref", "refs/remotes/origin/main", newHead], {
      cwd: repoDir,
    });
    execFileSync("git", ["reset", "--hard", oldHead], { cwd: repoDir });
    const synced = await ensureRepoFreshness({
      cwd: repoDir,
      skipFetch: true,
      forceResetToOriginMain: true,
    });
    assert.equal(synced.ok, true);
    assert.equal(synced.updated, true);
    assert.equal(synced.finalBaseCommit, newHead);
    ok("4 fresh main sync (isolated repo)");

    fs.writeFileSync(path.join(repoDir, "dirty.txt"), "x");
    const dirtyIso = await ensureRepoFreshness({
      cwd: repoDir,
      skipFetch: true,
      forceResetToOriginMain: true,
    });
    assert.equal(dirtyIso.ok, false);
    assert.equal(dirtyIso.reason, "WORKTREE_DIRTY");
    ok("5 dirty-worktree refusal (isolated)");

    assert.equal(classifyRecoverable("429 rate limit"), "RATE_LIMITED");
    assert.equal(
      classifyRecoverable("insufficient_quota"),
      "PROVIDER_QUOTA_EXHAUSTED",
    );
    assert.equal(classifyRecoverable("ECONNRESET"), "NETWORK_TEMPORARY");
    assert.equal(classifyIntegrity("INVALID_APPROVAL: x"), "INVALID_APPROVAL");
    assert.equal(classifyIntegrity("MONEY_GATE"), "MONEY_GATE");
    ok("15/16 quota + network recovery classification");

    await clearResumeState();
    await saveResumeState({
      stageId: "auto2-planned",
      runId: "run_quota",
      kind: "USAGE_LIMIT",
      pausedAt: new Date().toISOString(),
      completedWorkPreserved: true,
    });
    const quotaDec = await decideResumeAction({
      roadmap: (await loadRoadmap())!,
      automation: emptyAutomationState(),
      freshness: freshOk(),
    });
    assert.equal(quotaDec.action, "RETRY_RECOVERABLE");
    await clearResumeState();
    ok("15 quota pause resume detection");

    assert.notEqual(nextApprovedStage((await loadRoadmap())!)?.id, "books-stage7");
    ok("17–18 books-stage7 not next approved");

    const statusText = await formatAutomationStatus({ skipFetch: true });
    assert.match(statusText, /platform writes: DISABLED/i);
    assert.match(statusText, /spend: DISABLED/i);
    assert.match(statusText, /publish: DISABLED/i);
    assert.match(statusText, /deploy: DISABLED/i);
    ok("19 safety gates in status UX");

    // 10-run soak
    await __resetAutomationStage2Store();
    await clearResumeState();
    await seedRoadmap([
      baseStage({ id: "soak-dep", name: "Soak dep", status: "PASS", sequence: 1 }),
      baseStage({
        id: "soak-safe",
        name: "Soak safe",
        status: "APPROVED",
        sequence: 2,
        dependsOn: ["soak-dep"],
      }),
      baseStage({
        id: "books-stage7",
        name: "Books 7",
        status: "PLANNED",
        sequence: 260,
        lane: "books",
      }),
    ]);

    let executed = 0;
    const soakDiscord = new FixtureDiscordNotifier();
    for (let i = 0; i < 10; i++) {
      const freshness =
        i === 2
          ? {
              ...freshOk(),
              ok: false as const,
              reason: "NETWORK_TEMPORARY",
              staleDetected: true,
              updateRequired: true,
            }
          : freshOk({ finalBaseCommit: `soak${i}` });
      const r = await runAutomationLoop({
        maxStagesPerRun: 1,
        fixtureMode: true,
        skipFetch: true,
        silentNotify: true,
        freshnessOverride: freshness,
      });
      assert.equal(r.booksStage7Executed, false);
      executed += r.stagesRun;
      if (i === 2) assert.equal(r.decision, "RETRY_RECOVERABLE");
    }
    const soakAppr = await requestStageApproval({
      stageId: "books-stage7",
      stageTitle: "Books 7",
      reason: "should not execute",
      sourceCommit: "soak",
    });
    await notifyApprovalRequired({
      approval: soakAppr.approval,
      commit: "soak",
      notifier: soakDiscord,
    });
    await notifyApprovalRequired({
      approval: soakAppr.approval,
      commit: "soak",
      notifier: soakDiscord,
    });
    assert.equal(soakDiscord.sent.length, 1);
    assert.ok(executed <= 1, `expected at most one stage execution, got ${executed}`);
    assert.ok(await loadLastRun());
    ok(`10-run soak PASS executed=${executed} discordMsgs=${soakDiscord.sent.length}`);

    console.log("ALL smoke:dev-automation-stage2 checks PASS");
    console.log("BOOKS STAGE 7 EXECUTED: NO");
  } finally {
    restoreAll();
    // Remove leftover fixture stage specs if any
    for (const id of [
      "auto2-dep",
      "auto2-planned",
      "auto2-safe",
      "soak-dep",
      "soak-safe",
    ]) {
      const p = path.join(DEV_ROOT, "stages", `${id}.json`);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    const liveAfter = await loadRoadmap();
    assert.equal(getStage(liveAfter!, "books-stage7")?.status, "PLANNED");
    assert.equal(getStage(liveAfter!, "books-stage6")?.status, "PASS");
    const spec7 = path.join(DEV_ROOT, "stages", "books-stage7.json");
    if (fs.existsSync(spec7)) {
      const j = JSON.parse(fs.readFileSync(spec7, "utf8"));
      assert.notEqual(j.goal, "fixture");
    }
    console.log("Restored canonical roadmap (books-stage6 PASS, books-stage7 PLANNED)");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
