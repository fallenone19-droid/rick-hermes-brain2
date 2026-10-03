#!/usr/bin/env npx tsx
/**
 * Focused regressions: ORIGIN_PR_VIEW_UNAVAILABLE must not auto-stale.
 * THREE-STATE revalidation: MATCH | MISMATCH | UNAVAILABLE + git fallback.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  freshDispatchRevalidate,
  gitRemoteExactFallback,
  type DispatchFreshRevalidateExpect,
} from "../src/lib/rick-discord-human-gate/dispatch-fresh-revalidate";
import { PRODUCTION_MERGE_SCOPE, TEST_ONLY_SCOPE } from "../src/lib/rick-discord-human-gate/runtime-materialize";
import { ALLOWED_GATED_ACTION_MERGE } from "../src/lib/rick-discord-human-gate/types";

function pass(n: string) {
  console.log(`${n}=PASS`);
}

function git(cwd: string, args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function mkRepo(): {
  repo: string;
  base: string;
  head: string;
  branch: string;
  diff: string;
} {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "rick-dfr-"));
  git(repo, ["init"]);
  git(repo, ["config", "user.email", "t@example.com"]);
  git(repo, ["config", "user.name", "t"]);
  fs.writeFileSync(path.join(repo, "a.txt"), "a\n");
  git(repo, ["add", "a.txt"]);
  git(repo, ["commit", "-m", "base"]);
  const base = git(repo, ["rev-parse", "HEAD"]);
  git(repo, ["branch", "-M", "main"]);
  git(repo, ["checkout", "-b", "cursor/test-branch-4b54"]);
  fs.writeFileSync(path.join(repo, "b.txt"), "b\n");
  git(repo, ["add", "b.txt"]);
  git(repo, ["commit", "-m", "head"]);
  const head = git(repo, ["rev-parse", "HEAD"]);
  const branch = "cursor/test-branch-4b54";
  // Simulate origin/* remote refs without network: local bare remote
  const bare = fs.mkdtempSync(path.join(os.tmpdir(), "rick-dfr-bare-"));
  git(bare, ["init", "--bare"]);
  git(repo, ["remote", "add", "origin", bare]);
  git(repo, ["push", "-u", "origin", "main"]);
  git(repo, ["push", "-u", "origin", branch]);
  const diffBuf = execFileSync(
    "git",
    ["diff", "--binary", "--full-index", `${base}..${head}`],
    { cwd: repo },
  );
  const diff = createHash("sha256").update(diffBuf).digest("hex");
  return { repo, base, head, branch, diff };
}

function expectOf(
  r: ReturnType<typeof mkRepo>,
  over: Partial<DispatchFreshRevalidateExpect> = {},
): DispatchFreshRevalidateExpect {
  return {
    prNumber: 406,
    boundHead: r.head,
    boundDiffSha256: r.diff,
    boundBaseRef: "main",
    boundBaseSha: r.base,
    boundBranch: r.branch,
    supervisorReviewId: "sup_0dc3daf2defffb1d",
    status: "PENDING",
    consumedAt: null,
    scope: PRODUCTION_MERGE_SCOPE,
    requestedAction: ALLOWED_GATED_ACTION_MERGE,
    gateType: "PR_MERGE",
    ...over,
  };
}

function main() {
  const r = mkRepo();
  const expect = expectOf(r);

  // PROVIDER_MATCH_EXACT
  {
    const res = freshDispatchRevalidate({
      repoDir: r.repo,
      expect,
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 406,
          baseRef: "main",
          baseSha: r.base,
          headSha: r.head,
          headRef: r.branch,
        },
      }),
    });
    assert.equal(res.ok, true, res.reason);
    assert.equal(res.revalidation, "MATCH");
    assert.equal(res.source, "origin-pr-view");
    assert.equal(res.markGateStale, false);
    assert.equal(res.dispatchAllowed, true);
    pass("PROVIDER_MATCH_EXACT");
  }

  // PROVIDER_MISMATCH_STALES_GATE
  {
    const res = freshDispatchRevalidate({
      repoDir: r.repo,
      expect,
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 406,
          baseRef: "main",
          baseSha: r.base,
          headSha: "a".repeat(40),
          headRef: r.branch,
        },
      }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.revalidation, "MISMATCH");
    assert.equal(res.markGateStale, true);
    assert.equal(res.dispatchAllowed, false);
    pass("PROVIDER_MISMATCH_STALES_GATE");
  }

  // PROVIDER_UNAVAILABLE_NOT_AUTOMATIC_STALE + GIT exact fallback PASS
  {
    const res = freshDispatchRevalidate({
      repoDir: r.repo,
      expect,
      fetchProvider: () => ({
        ok: false,
        unavailable: true,
        detail: "simulated_origin_pr_view_unavailable",
      }),
    });
    assert.equal(res.ok, true, res.reason + " " + res.detail);
    assert.equal(res.revalidation, "MATCH");
    assert.equal(res.source, "GIT_REMOTE_EXACT_FALLBACK");
    assert.equal(res.markGateStale, false);
    assert.equal(res.dispatchAllowed, true);
    pass("PROVIDER_UNAVAILABLE_NOT_AUTOMATIC_STALE");
    pass("PROVIDER_UNAVAILABLE_GIT_EXACT_FALLBACK");
  }

  // GIT_FALLBACK_BASE_SHA_MISMATCH_REJECTED
  {
    const res = gitRemoteExactFallback({
      repoDir: r.repo,
      expect: expectOf(r, { boundBaseSha: "b".repeat(40) }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.reason, "GIT_FALLBACK_BASE_SHA_MISMATCH");
    assert.equal(res.revalidation, "MISMATCH");
    assert.equal(res.markGateStale, true);
    pass("GIT_FALLBACK_BASE_SHA_MISMATCH_REJECTED");
  }

  // GIT_FALLBACK_HEAD_MISMATCH_REJECTED
  {
    // Move remote branch tip away from pinned head
    git(r.repo, ["checkout", r.branch]);
    fs.writeFileSync(path.join(r.repo, "c.txt"), "c\n");
    git(r.repo, ["add", "c.txt"]);
    git(r.repo, ["commit", "-m", "move"]);
    git(r.repo, ["push", "origin", r.branch]);
    const res = gitRemoteExactFallback({
      repoDir: r.repo,
      expect, // still pinned to old head
    });
    assert.equal(res.ok, false);
    assert.equal(res.reason, "GIT_FALLBACK_HEAD_MISMATCH");
    assert.equal(res.markGateStale, true);
    // restore branch tip for later tests
    git(r.repo, ["push", "--force", "origin", `${r.head}:refs/heads/${r.branch}`]);
    pass("GIT_FALLBACK_HEAD_MISMATCH_REJECTED");
  }

  // GIT_FALLBACK_BRANCH_MISSING_REJECTED
  {
    const res = gitRemoteExactFallback({
      repoDir: r.repo,
      expect: expectOf(r, { boundBranch: "cursor/does-not-exist-4b54" }),
    });
    assert.equal(res.ok, false);
    assert.ok(
      res.reason === "GIT_FALLBACK_BRANCH_MISSING" ||
        res.reason === "REVALIDATION_UNAVAILABLE",
      res.reason,
    );
    if (res.reason === "GIT_FALLBACK_BRANCH_MISSING") {
      assert.equal(res.revalidation, "MISMATCH");
      assert.equal(res.markGateStale, true);
    }
    pass("GIT_FALLBACK_BRANCH_MISSING_REJECTED");
  }

  // GIT_FALLBACK_DIFF_MISMATCH_REJECTED
  {
    const res = gitRemoteExactFallback({
      repoDir: r.repo,
      expect: expectOf(r, { boundDiffSha256: "c".repeat(64) }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.reason, "GIT_FALLBACK_DIFF_MISMATCH");
    assert.equal(res.markGateStale, true);
    pass("GIT_FALLBACK_DIFF_MISMATCH_REJECTED");
  }

  // GIT_FALLBACK_SUPERVISOR_BIND_MISMATCH_REJECTED (CLI diagnostic ≠ gate)
  {
    const res = freshDispatchRevalidate({
      repoDir: r.repo,
      expect,
      diagnosticSupervisorReviewId: "sup_deadbeefdeadbeef",
      fetchProvider: () => ({
        ok: false,
        unavailable: true,
        detail: "x",
      }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.reason, "GIT_FALLBACK_SUPERVISOR_BIND_MISMATCH");
    assert.equal(res.markGateStale, true);
    pass("GIT_FALLBACK_SUPERVISOR_BIND_MISMATCH_REJECTED");
  }

  // PROVIDER_REAL_MISMATCH_CANNOT_USE_FALLBACK
  {
    let fallbackCalled = false;
    const res = freshDispatchRevalidate({
      repoDir: r.repo,
      expect,
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 406,
          baseRef: "main",
          baseSha: "d".repeat(40),
          headSha: r.head,
          headRef: r.branch,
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
    assert.equal(res.ok, false);
    assert.equal(res.revalidation, "MISMATCH");
    assert.equal(fallbackCalled, false, "fallback must not run after provider mismatch");
    pass("PROVIDER_REAL_MISMATCH_CANNOT_USE_FALLBACK");
  }

  // GIT_FALLBACK_UNAVAILABLE_FAILS_CLOSED_WITHOUT_STALE
  {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "rick-dfr-empty-"));
    git(empty, ["init"]);
    // no origin remote
    const res = freshDispatchRevalidate({
      repoDir: empty,
      expect,
      fetchProvider: () => ({
        ok: false,
        unavailable: true,
        detail: "no_provider",
      }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.revalidation, "UNAVAILABLE");
    assert.equal(res.reason, "REVALIDATION_UNAVAILABLE");
    assert.equal(res.markGateStale, false);
    assert.equal(res.dispatchAllowed, false);
    pass("GIT_FALLBACK_UNAVAILABLE_FAILS_CLOSED_WITHOUT_STALE");
  }

  // CLI_CANNOT_CREATE_AUTHORITY — wrong diagnostic supervisor rejected
  {
    const res = freshDispatchRevalidate({
      repoDir: r.repo,
      expect,
      diagnosticSupervisorReviewId: "sup_fabricated",
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 406,
          baseRef: "main",
          baseSha: r.base,
          headSha: r.head,
          headRef: r.branch,
        },
      }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.markGateStale, true);
    pass("CLI_CANNOT_CREATE_AUTHORITY");
  }

  // TEST_ONLY_GATE_REJECTED
  {
    const res = freshDispatchRevalidate({
      repoDir: r.repo,
      expect: expectOf(r, {
        scope: TEST_ONLY_SCOPE,
        requestedAction: "NO_ACTION_TEST_ONLY",
      }),
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 406,
          baseRef: "main",
          baseSha: r.base,
          headSha: r.head,
          headRef: r.branch,
        },
      }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.reason, "TEST_ONLY_GATE_REJECTED");
    pass("TEST_ONLY_GATE_REJECTED");
  }

  // CONSUMED_GATE_REJECTED
  {
    const res = freshDispatchRevalidate({
      repoDir: r.repo,
      expect: expectOf(r, { consumedAt: "2026-10-03T21:00:00.000Z" }),
      fetchProvider: () => ({
        ok: true,
        meta: {
          prNumber: 406,
          baseRef: "main",
          baseSha: r.base,
          headSha: r.head,
          headRef: r.branch,
        },
      }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.reason, "CONSUMED_GATE_REJECTED");
    pass("CONSUMED_GATE_REJECTED");
  }

  // PS wiring markers (no transfer-capsule architecture)
  const liveRaw = fs.readFileSync(
    path.join(process.cwd(), "scripts/rick-discord-human-gate-live-dispatch.ps1"),
    "utf8",
  );
  assert.match(liveRaw, /THREE-STATE/);
  assert.match(liveRaw, /dispatch-fresh-revalidate\.ts/);
  assert.match(liveRaw, /GATE_MARKED_STALE=NO/);
  assert.match(liveRaw, /REVALIDATION_UNAVAILABLE/);
  assert.ok(!/rick_discord_human_gate_transfer_v1/.test(liveRaw));
  assert.match(liveRaw, /Invoke-RickFreshDispatchRevalidation/);

  console.log("DISPATCH_FRESH_REVALIDATE_SMOKE=PASS");
}

main();
