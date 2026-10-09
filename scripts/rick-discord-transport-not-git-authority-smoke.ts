#!/usr/bin/env npx tsx
/**
 * Focused: Discord transport ≠ Git authority.
 * Pre-dispatch may POST without provider/Git; premerge three-state is canonical.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  preMergeAuthoritativeRevalidate,
} from "../src/lib/rick-discord-human-gate/remote-revalidate";
import { PRODUCTION_MERGE_SCOPE } from "../src/lib/rick-discord-human-gate/runtime-materialize";
import { ALLOWED_GATED_ACTION_MERGE } from "../src/lib/rick-discord-human-gate/types";

function pass(n: string) {
  console.log(`${n}=PASS`);
}

function git(cwd: string, args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function mkRepo() {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "rick-transport-"));
  git(repo, ["init"]);
  git(repo, ["config", "user.email", "t@example.com"]);
  git(repo, ["config", "user.name", "t"]);
  fs.writeFileSync(path.join(repo, "a.txt"), "a\n");
  git(repo, ["add", "a.txt"]);
  git(repo, ["commit", "-m", "base"]);
  const base = git(repo, ["rev-parse", "HEAD"]);
  git(repo, ["branch", "-M", "main"]);
  git(repo, ["checkout", "-b", "cursor/canary-4b54"]);
  fs.writeFileSync(path.join(repo, "b.txt"), "b\n");
  git(repo, ["add", "b.txt"]);
  git(repo, ["commit", "-m", "head"]);
  const head = git(repo, ["rev-parse", "HEAD"]);
  const bare = fs.mkdtempSync(path.join(os.tmpdir(), "rick-transport-bare-"));
  git(bare, ["init", "--bare"]);
  git(repo, ["remote", "add", "origin", bare]);
  git(repo, ["push", "-u", "origin", "main"]);
  git(repo, ["push", "-u", "origin", "cursor/canary-4b54"]);
  const diff = createHash("sha256")
    .update(
      execFileSync("git", ["diff", "--binary", "--full-index", `${base}..${head}`], {
        cwd: repo,
      }),
    )
    .digest("hex");
  return { repo, base, head, branch: "cursor/canary-4b54", diff };
}

function main() {
  const liveRaw = fs.readFileSync(
    "scripts/rick-discord-human-gate-live-dispatch.ps1",
    "utf8",
  );
  assert.match(liveRaw, /DISCORD_IS_TRANSPORT_ONLY=YES/);
  assert.match(liveRaw, /PRE_DISPATCH_GIT_REVALIDATION_REQUIRED=NO/);
  assert.match(liveRaw, /FRESH_PREMERGE_REVALIDATION_REQUIRED=YES/);
  assert.match(liveRaw, /PREMERGE_REVALIDATION_OWNER=CANONICAL_CONTROLLER/);
  assert.match(liveRaw, /POST_GATE_MINT_LIVE_DISPATCH_REVALIDATION=DEFERRED_TO_PREMERGE/);
  assert.match(liveRaw, /MERGE_AUTHORIZED=NO/);
  assert.match(liveRaw, /LIVE_AUTHORITY_EXECUTED=NO/);
  // Must not hard-call Invoke before POST anymore
  assert.ok(
    !/\$reval = Invoke-RickFreshDispatchRevalidation/.test(liveRaw),
    "pre-dispatch must not hard-require Invoke-RickFreshDispatchRevalidation",
  );
  // Function may remain for optional reuse
  assert.match(liveRaw, /function Invoke-RickFreshDispatchRevalidation/);
  // Durable blockers still present
  assert.match(liveRaw, /CONSUMED_GATE_REJECTED/);
  assert.match(liveRaw, /TEST_ONLY_GATE_REJECTED/);
  assert.match(liveRaw, /WINDOWS_RUNTIME_GATE_NOT_PENDING/);
  pass("PRE_DISPATCH_ALLOWS_POST_WITHOUT_PROVIDER");
  pass("PRE_DISPATCH_GRANTS_NO_MERGE_AUTHORITY");

  const twin = fs.readFileSync(
    "control-center/lib/rick-discord-human-gate-live-dispatch.ps1",
    "utf8",
  );
  assert.match(twin, /DISCORD_IS_TRANSPORT_ONLY=YES/);
  assert.ok(!/\$reval = Invoke-RickFreshDispatchRevalidation/.test(twin));

  const r = mkRepo();
  const expect = {
    prNumber: 406,
    pinnedRemoteHead: r.head,
    pinnedCompleteDiffSha256: r.diff,
    pinnedPrBaseRef: "main",
    pinnedBaseSha: r.base,
    supervisorReviewId: "sup_b53d9522c03e06d2",
    boundBranch: r.branch,
    scope: PRODUCTION_MERGE_SCOPE,
    requestedAction: ALLOWED_GATED_ACTION_MERGE,
  };

  // MATCH via provider
  {
    const res = preMergeAuthoritativeRevalidate({
      repoDir: r.repo,
      expect,
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 406,
          baseRef: "main",
          baseSha: r.base,
          remoteHead: r.head,
          source: "origin-pr-view" as const,
        },
      }),
    });
    assert.equal(res.ok, true, res.reason);
    assert.equal(res.revalidation, "MATCH");
    assert.equal(res.markGateStale, false);
    pass("PREMERGE_PROVIDER_MATCH");
  }

  // HEAD drift MISMATCH
  {
    const res = preMergeAuthoritativeRevalidate({
      repoDir: r.repo,
      expect,
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 406,
          baseRef: "main",
          baseSha: r.base,
          remoteHead: "a".repeat(40),
          source: "origin-pr-view" as const,
        },
      }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.revalidation, "MISMATCH");
    assert.equal(res.markGateStale, true);
    pass("PREMERGE_HEAD_DRIFT_BLOCKS");
  }

  // base drift MISMATCH
  {
    const res = preMergeAuthoritativeRevalidate({
      repoDir: r.repo,
      expect,
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 406,
          baseRef: "main",
          baseSha: "b".repeat(40),
          remoteHead: r.head,
          source: "origin-pr-view" as const,
        },
      }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.revalidation, "MISMATCH");
    assert.equal(res.markGateStale, true);
    pass("PREMERGE_BASE_DRIFT_BLOCKS");
  }

  // COMPLETE drift MISMATCH
  {
    const res = preMergeAuthoritativeRevalidate({
      repoDir: r.repo,
      expect: { ...expect, pinnedCompleteDiffSha256: "c".repeat(64) },
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 406,
          baseRef: "main",
          baseSha: r.base,
          remoteHead: r.head,
          source: "origin-pr-view" as const,
        },
      }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.revalidation, "MISMATCH");
    assert.equal(res.markGateStale, true);
    pass("PREMERGE_COMPLETE_DRIFT_BLOCKS");
  }

  // Fetch/tool failure after provider MATCH attempt → UNAVAILABLE (not STALE)
  {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "rick-transport-nofetch-"));
    git(empty, ["init"]);
    const res = preMergeAuthoritativeRevalidate({
      repoDir: empty,
      expect,
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 406,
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
    pass("PREMERGE_FETCH_INFRA_UNAVAILABLE_NO_STALE");
  }

  // Provider MISMATCH cannot use fallback
  {
    let fallbackCalled = false;
    const res = preMergeAuthoritativeRevalidate({
      repoDir: r.repo,
      expect,
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 406,
          baseRef: "main",
          baseSha: "d".repeat(40),
          remoteHead: r.head,
          source: "origin-pr-view" as const,
        },
      }),
      gitFallback: () => {
        fallbackCalled = true;
        return {
          ok: true,
          revalidation: "MATCH",
          reason: "OK",
          markGateStale: false,
          dispatchAllowed: true,
          source: "GIT_REMOTE_EXACT_FALLBACK",
          proofLayer: "POST_GATE_MINT_LIVE_DISPATCH_REVALIDATION",
        };
      },
    });
    assert.equal(res.revalidation, "MISMATCH");
    assert.equal(fallbackCalled, false);
    pass("PREMERGE_PROVIDER_MISMATCH_NO_FALLBACK");
  }

  // UNAVAILABLE + git fallback MATCH
  {
    const res = preMergeAuthoritativeRevalidate({
      repoDir: r.repo,
      expect,
      fetchProvider: () => ({
        ok: false,
        reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
        detail: "simulated",
      }),
    });
    assert.equal(res.ok, true, res.reason + " " + (res.detail || ""));
    assert.equal(res.revalidation, "MATCH");
    assert.equal(res.source, "GIT_REMOTE_EXACT_FALLBACK");
    assert.equal(res.markGateStale, false);
    pass("PREMERGE_UNAVAILABLE_GIT_FALLBACK_MATCH");
  }

  // UNAVAILABLE + git unavailable → no false drift / no stale
  {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "rick-transport-empty-"));
    git(empty, ["init"]);
    const res = preMergeAuthoritativeRevalidate({
      repoDir: empty,
      expect,
      fetchProvider: () => ({
        ok: false,
        reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
        detail: "no_provider",
      }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.revalidation, "UNAVAILABLE");
    assert.equal(res.markGateStale, false);
    pass("PREMERGE_UNAVAILABLE_NO_FALSE_DRIFT");
  }

  console.log("DISCORD_TRANSPORT_NOT_GIT_AUTHORITY_SMOKE=PASS");
}

main();
