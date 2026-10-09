#!/usr/bin/env npx tsx
/**
 * Smoke: post-approve revalidation must fetch PR branch+base before COMPLETE.
 * Infra/fetch failures → UNAVAILABLE + leave APPROVED (not STALE).
 * PC merge report reflects real gate status.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  ensureRevalidationCommitsFetched,
  isRevalidateInfraUnavailableReason,
  preMergeAuthoritativeRevalidate,
  recomputeCompleteDiffSha256,
  writePcMergeControlCenterReport,
  PC_MERGE_CC_REPORT_SCHEMA,
} from "../src/lib/rick-discord-human-gate";
import { PRODUCTION_MERGE_SCOPE } from "../src/lib/rick-discord-human-gate/runtime-materialize";
import { ALLOWED_GATED_ACTION_MERGE } from "../src/lib/rick-discord-human-gate/types";

function pass(m: string): void {
  console.log(`PASS ${m}`);
}

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function initRepo(): {
  repo: string;
  base: string;
  head: string;
  diff: string;
  branch: string;
} {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "rick-rev-fetch-"));
  git(repo, ["init"]);
  git(repo, ["config", "user.email", "rick@test.local"]);
  git(repo, ["config", "user.name", "Rick Test"]);
  fs.writeFileSync(path.join(repo, "a.txt"), "a\n");
  git(repo, ["add", "a.txt"]);
  git(repo, ["commit", "-m", "base"]);
  const base = git(repo, ["rev-parse", "HEAD"]);
  git(repo, ["checkout", "-b", "cursor/feat-test"]);
  fs.writeFileSync(path.join(repo, "b.txt"), "b\n");
  git(repo, ["add", "b.txt"]);
  git(repo, ["commit", "-m", "head"]);
  const head = git(repo, ["rev-parse", "HEAD"]);
  const diff = recomputeCompleteDiffSha256({
    repoDir: repo,
    baseCommit: base,
    remoteHead: head,
  });
  return { repo, base, head, diff, branch: "cursor/feat-test" };
}

async function main(): Promise<void> {
  assert.equal(
    isRevalidateInfraUnavailableReason("REVALIDATE_FETCH_FAILED"),
    true,
  );
  assert.equal(
    isRevalidateInfraUnavailableReason("REMOTE_REVALIDATE_FAILED"),
    true,
  );
  assert.equal(
    isRevalidateInfraUnavailableReason("COMPLETE_DIFF_MISMATCH"),
    false,
  );
  pass("infra reason classifier");

  const r = initRepo();
  const expect = {
    prNumber: 450,
    pinnedRemoteHead: r.head,
    pinnedCompleteDiffSha256: r.diff,
    pinnedPrBaseRef: "main",
    pinnedBaseSha: r.base,
    supervisorReviewId: "sup_edd7b14bb32636ee",
    boundBranch: r.branch,
    scope: PRODUCTION_MERGE_SCOPE,
    requestedAction: ALLOWED_GATED_ACTION_MERGE,
  };

  // Local commits present → MATCH (ensureFetched succeeds without remote).
  {
    const res = preMergeAuthoritativeRevalidate({
      repoDir: r.repo,
      expect,
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 450,
          baseRef: "main",
          baseSha: r.base,
          remoteHead: r.head,
          headRef: r.branch,
          source: "origin-pr-view" as const,
        },
      }),
    });
    assert.equal(res.ok, true, `${res.reason} ${res.detail || ""}`);
    assert.equal(res.revalidation, "MATCH");
    assert.equal(res.markGateStale, false);
    pass("MATCH when commits present locally");
  }

  // Missing objects in empty repo → UNAVAILABLE, not STALE.
  {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "rick-rev-empty-"));
    git(empty, ["init"]);
    const fetched = ensureRevalidationCommitsFetched({
      repoDir: empty,
      baseSha: r.base,
      headSha: r.head,
      baseRef: "main",
      headRef: r.branch,
      prNumber: 450,
    });
    assert.equal(fetched.ok, false);
    if (!fetched.ok) {
      assert.equal(fetched.reason, "REVALIDATE_FETCH_FAILED");
      assert.match(fetched.detail, /base_present=NO|head_present=NO/);
    }
    pass("ensureRevalidationCommitsFetched reports fetch failure");

    let threw = false;
    try {
      recomputeCompleteDiffSha256({
        repoDir: empty,
        baseCommit: r.base,
        remoteHead: r.head,
        ensureFetched: {
          baseRef: "main",
          headRef: r.branch,
          prNumber: 450,
        },
      });
    } catch (e) {
      threw = true;
      const msg = e instanceof Error ? e.message : String(e);
      assert.match(msg, /REVALIDATE_FETCH_FAILED|Invalid revision/i);
    }
    assert.equal(threw, true);
    pass("recompute with ensureFetched throws REVALIDATE_FETCH_FAILED");

    const res = preMergeAuthoritativeRevalidate({
      repoDir: empty,
      expect,
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 450,
          baseRef: "main",
          baseSha: r.base,
          remoteHead: r.head,
          headRef: r.branch,
          source: "origin-pr-view" as const,
        },
      }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.revalidation, "UNAVAILABLE", JSON.stringify(res));
    assert.equal(res.markGateStale, false);
    assert.equal(
      isRevalidateInfraUnavailableReason(res.reason),
      true,
      res.reason,
    );
    pass("missing objects → UNAVAILABLE markGateStale=false (leave APPROVED)");
  }

  // Real HEAD drift still MISMATCH + STALE.
  {
    const res = preMergeAuthoritativeRevalidate({
      repoDir: r.repo,
      expect,
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 450,
          baseRef: "main",
          baseSha: r.base,
          remoteHead: "a".repeat(40),
          headRef: r.branch,
          source: "origin-pr-view" as const,
        },
      }),
    });
    assert.equal(res.revalidation, "MISMATCH");
    assert.equal(res.markGateStale, true);
    pass("real HEAD drift still STALE");
  }

  // PC merge report reflects real gate status.
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pc-merge-status-"));
    process.env.RICK_PC_MERGE_CC_DIR = path.join(root, "cc");
    const staleReport = await writePcMergeControlCenterReport({
      gate_id: "dhg_stale_test",
      pr_number: 450,
      reason: "POST_APPROVAL_REMOTE_REVALIDATION:REMOTE_REVALIDATE_FAILED",
      detail: "gate_status=STALE",
      gate_status: "STALE",
      gate_marked_stale: true,
      merge_attempted: false,
      revalidation: "MISMATCH",
    });
    assert.ok(fs.existsSync(staleReport));
    const staleBody = JSON.parse(
      fs.readFileSync(path.join(root, "cc", "LATEST_REPORT.json"), "utf8"),
    );
    assert.equal(staleBody.kind, PC_MERGE_CC_REPORT_SCHEMA);
    assert.equal(staleBody.outcome, "GATE_MARKED_STALE");
    assert.equal(staleBody.walls.gateMarkedStale, "YES");
    assert.equal(staleBody.gate_status, "STALE");
    pass("PC merge report GATE_MARKED_STALE when gate is STALE");

    const approvedReport = await writePcMergeControlCenterReport({
      gate_id: "dhg_approved_test",
      pr_number: 450,
      reason: "POST_APPROVAL_REMOTE_REVALIDATION:REVALIDATE_FETCH_FAILED",
      detail: "gate_status=APPROVED",
      gate_status: "APPROVED",
      gate_marked_stale: false,
      merge_attempted: false,
      revalidation: "UNAVAILABLE",
    });
    assert.ok(fs.existsSync(approvedReport));
    const okBody = JSON.parse(
      fs.readFileSync(path.join(root, "cc", "LATEST_REPORT.json"), "utf8"),
    );
    assert.equal(
      okBody.outcome,
      "REVALIDATION_UNAVAILABLE_GATE_STAYS_APPROVED",
    );
    assert.equal(okBody.walls.gateMarkedStale, "NO");
    assert.equal(okBody.gate_status, "APPROVED");
    pass("PC merge report stays APPROVED on UNAVAILABLE fetch error");
  }

  // Source contract: remote-revalidate must fetch before COMPLETE.
  const src = fs.readFileSync(
    path.join(
      process.cwd(),
      "src/lib/rick-discord-human-gate/remote-revalidate.ts",
    ),
    "utf8",
  );
  assert.match(src, /ensureRevalidationCommitsFetched/);
  assert.match(src, /REVALIDATE_FETCH_FAILED/);
  assert.match(src, /isRevalidateInfraUnavailableReason/);
  assert.match(src, /headRef/);
  pass("source contract: fetch-before-COMPLETE + infra classifier");

  console.log("\nALL REVALIDATE_FETCH_BEFORE_COMPLETE SMOKES PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
