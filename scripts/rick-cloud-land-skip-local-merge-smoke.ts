#!/usr/bin/env npx tsx
/**
 * Bootstrap smoke: cloud-owned land skip + MERGE_FAILED never STALE +
 * orphan WAITING_MERGE clear. No live Discord. No forge merge.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  CLOUD_LAND_HOST_SKIP_LOCAL_MERGE,
  LOCAL_MERGE_CREDS_UNAVAILABLE,
  createDurableHumanGate,
  applyDiscordDecision,
  attachDiscordMessageId,
  loadHumanGate,
  markGateStale,
  executeAuthorizedMerge,
  createFixtureMergeDriver,
  executeApprovedResumeMerges,
  shouldSkipLocalApprovedResumeMerge,
  processCloudLandAutoSyncAfterApprove,
  persistWaitingTask,
  clearOrphanWaitingMergeRows,
  recomputeCompleteDiffSha256,
  type TestOnlyAuthorityInjection,
} from "../src/lib/rick-discord-human-gate";
import { execFileSync } from "node:child_process";

function mkTempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "cls-boot-"));
}

const channelBinding = {
  human_gate_channel_name: "#ricks-approvals" as const,
  human_gate_channel_id: "1555002829209600060",
  human_gate_channel_verified: true as const,
  live_gate_dispatch: "READY" as const,
  blocker: null,
};

const FAKE_HEAD = "a".repeat(40);
const FAKE_DIFF = "b".repeat(64);
const FAKE_BASE = "c".repeat(40);

const MERGE_TIP = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const MERGE_BASE = execFileSync(
  "git",
  ["merge-base", "HEAD", "refs/remotes/origin/main"],
  { encoding: "utf8" },
)
  .trim()
  .toLowerCase();
const MERGE_DIFF = recomputeCompleteDiffSha256({
  repoDir: process.cwd(),
  baseCommit: MERGE_BASE,
  remoteHead: MERGE_TIP,
});

function testOnly(pr: number): TestOnlyAuthorityInjection {
  return {
    __rickTestOnlyAuthority: true,
    authoritative: {
      prNumber: pr,
      baseRef: "main",
      baseSha: MERGE_BASE,
      remoteHead: MERGE_TIP,
      source: "test-fixture",
    },
  };
}

async function freshApproved(
  pr: number,
  bind?: { head: string; diff: string; base: string },
) {
  const head = bind?.head ?? FAKE_HEAD;
  const diff = bind?.diff ?? FAKE_DIFF;
  const base = bind?.base ?? FAKE_BASE;
  const g = await createDurableHumanGate({
    roadmap_item: `cloud-skip-${pr}`,
    stage_id: "stage_skip",
    task_id: `rt_skip_${pr}`,
    run_id: `run_skip_${pr}`,
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: pr,
    branch: `cursor/cloud-skip-${pr}-4b54`,
    bound_head: head,
    bound_diff_sha256: diff,
    bound_base_ref: "main",
    bound_base_sha: base,
    supervisor_review_id: `sup_skip_${pr}`,
    supervisor_verdict: "APPROVE",
    channelBinding,
  });
  await attachDiscordMessageId(g.gate_id, `1557${String(pr).padStart(15, "0")}`);
  await applyDiscordDecision(g.gate_id, "APPROVE", "710274017864712283");
  return g;
}

async function main(): Promise<void> {
  const root = mkTempRoot();
  const gateDir = path.join(root, "gates");
  const waitDir = path.join(root, "waiting");
  const paasDir = path.join(root, "paas");
  fs.mkdirSync(gateDir, { recursive: true });
  fs.mkdirSync(waitDir, { recursive: true });
  fs.mkdirSync(paasDir, { recursive: true });

  process.env.RICK_DISCORD_HUMAN_GATE_DIR = gateDir;
  process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
  process.env.RICK_WAITING_TASKS_PATH = path.join(waitDir, "WAITING_TASKS.json");
  process.env.RICK_POST_APPROVE_AUTO_SYNC_DIR = paasDir;
  process.env.RICK_CLOUD_LAND_AUTO_SYNC_WAIT = "1";
  process.env.RICK_CLOUD_LAND_WAIT_MAX_MS = "20";
  process.env.RICK_CLOUD_LAND_DISCORD_REPORT = "0";
  delete process.env.RICK_LAND_HOST;
  delete process.env.CURSOR_API_KEY;

  assert.equal(
    shouldSkipLocalApprovedResumeMerge({
      RICK_CLOUD_LAND_AUTO_SYNC_WAIT: "1",
      CURSOR_API_KEY: "x",
    }).reason,
    CLOUD_LAND_HOST_SKIP_LOCAL_MERGE,
  );
  assert.equal(
    shouldSkipLocalApprovedResumeMerge({
      RICK_LAND_HOST: "cloud",
      RICK_CLOUD_LAND_AUTO_SYNC_WAIT: "0",
    }).reason,
    CLOUD_LAND_HOST_SKIP_LOCAL_MERGE,
  );
  assert.equal(
    shouldSkipLocalApprovedResumeMerge({
      CURSOR_AGENT: "1",
      RICK_CLOUD_LAND_AUTO_SYNC_WAIT: "0",
    }).reason,
    CLOUD_LAND_HOST_SKIP_LOCAL_MERGE,
  );
  assert.equal(
    shouldSkipLocalApprovedResumeMerge({
      RICK_LAND_HOST: "local",
      RICK_CLOUD_LAND_AUTO_SYNC_WAIT: "0",
      CURSOR_API_KEY: "",
    }).reason,
    "PC_ORIGIN_PR_MERGE_ALLOWED",
  );
  assert.equal(
    shouldSkipLocalApprovedResumeMerge({}).reason,
    "PC_ORIGIN_PR_MERGE_ALLOWED",
  );
  console.log("PASS shouldSkipLocalApprovedResumeMerge (PC default; cloud opt-in)");
  void LOCAL_MERGE_CREDS_UNAVAILABLE;

  const gFail = await freshApproved(901, {
    head: MERGE_TIP,
    diff: MERGE_DIFF,
    base: MERGE_BASE,
  });
  const mergeFail = await executeAuthorizedMerge({
    gate_id: gFail.gate_id,
    executionMode: "test",
    repoDir: process.cwd(),
    pinnedAuthoritativeBaseSha: MERGE_BASE,
    testOnly: testOnly(901),
    current: {
      currentPr: 901,
      currentRemoteHead: MERGE_TIP,
      currentDiffSha256: MERGE_DIFF,
      supervisorApprovedHead: MERGE_TIP,
      supervisorApprovedDiffSha256: MERGE_DIFF,
      supervisorVerdict: "APPROVE",
      requiredTestsPass: true,
      branchChangedAfterApproval: false,
      currentPrBaseRef: "main",
      pinnedPrBaseRef: "main",
      currentPrBaseSha: MERGE_BASE,
      pinnedPrBaseSha: MERGE_BASE,
    },
    driver: createFixtureMergeDriver({ failMerge: true }),
  });
  assert.equal(mergeFail.reason, "MERGE_FAILED");
  assert.equal(mergeFail.marked_stale, false);
  assert.equal((await loadHumanGate(gFail.gate_id))!.status, "APPROVED");
  console.log("PASS MERGE_FAILED never STALE");

  const gSkip = await freshApproved(902);
  await persistWaitingTask({
    task_id: "rt_skip_902",
    stage_id: "stage_skip",
    run_id: "run_skip_902",
    kind: "APPROVED_PENDING_RESUME",
    reason: "TEST_CLOUD_LAND_SKIP",
    gate_id: gSkip.gate_id,
  });
  const resume = await executeApprovedResumeMerges({ repoDir: process.cwd() });
  const attempt = resume.attempts.find((a) => a.gate_id === gSkip.gate_id)!;
  assert.equal(attempt.reason, CLOUD_LAND_HOST_SKIP_LOCAL_MERGE);
  assert.equal(attempt.cloud_land_deferred, true);
  assert.equal((await loadHumanGate(gSkip.gate_id))!.status, "APPROVED");
  console.log("PASS local merge skipped; gate APPROVED");

  const waits = await processCloudLandAutoSyncAfterApprove({
    repoDir: process.cwd(),
    wakeReason: "HUMAN_GATE_APPROVED",
    mergeAttempts: resume.attempts,
  });
  assert.ok(waits.some((w) => w.gate_id === gSkip.gate_id));
  console.log("PASS cloud-land wait after skip");

  // Orphan WAITING_MERGE for STALE gate (dhg_9ec9ece6… class)
  const gOrphan = await freshApproved(903);
  await markGateStale(gOrphan.gate_id, "MERGE_FAILED");
  await persistWaitingTask({
    task_id: `waiting_merge_run_skip_903`,
    stage_id: "stage_skip",
    run_id: "run_skip_903",
    kind: "WAITING_MERGE",
    reason: "ORPHAN_STALE_GATE",
    gate_id: gOrphan.gate_id,
  });
  const cleared = await clearOrphanWaitingMergeRows();
  assert.ok(cleared.includes("waiting_merge_run_skip_903"));
  console.log("PASS orphan WAITING_MERGE cleared for STALE gate");

  // COMPLETE freeze must use the same flags as recomputeCompleteDiffSha256
  // (--binary --full-index, two-dot). Source contract + self-consistency.
  const recomputeSrc = fs.readFileSync(
    path.join(
      process.cwd(),
      "src/lib/rick-discord-human-gate/remote-revalidate.ts",
    ),
    "utf8",
  );
  assert.match(
    recomputeSrc,
    /diff[\s\S]*?--binary[\s\S]*?--full-index[\s\S]*?\$\{opts\.baseCommit\}\.\.\$\{opts\.remoteHead\}/,
  );
  assert.match(recomputeSrc, /diff\.renames=true/);
  assert.match(recomputeSrc, /diff\.noprefix=false/);
  assert.equal(
    recomputeCompleteDiffSha256({
      repoDir: process.cwd(),
      baseCommit: MERGE_BASE,
      remoteHead: MERGE_TIP,
    }),
    MERGE_DIFF,
  );
  console.log("PASS COMPLETE recompute uses --binary --full-index two-dot");

  console.log("\nALL CLOUD_LAND_SKIP_BOOTSTRAP SMOKES PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
