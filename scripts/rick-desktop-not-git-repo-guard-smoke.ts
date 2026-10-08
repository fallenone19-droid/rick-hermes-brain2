#!/usr/bin/env npx tsx
/**
 * Smoke: Desktop runtime path must never be accepted as a git repo.
 * No live Discord. No Windows. Pure path + script contract checks.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_CANONICAL_LINUX_REPO,
  DEFAULT_WINDOWS_DESKTOP_RUNTIME,
  DEFAULT_WINDOWS_DESKTOP_RUNTIME_WSL,
  assertNotDesktopGitRepo,
  isWindowsDesktopRuntimePath,
  resolveGitRepoPath,
} from "../src/lib/rick-canonical-repo-runtime";

const root = process.cwd();

function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function main(): void {
  assert.equal(isWindowsDesktopRuntimePath(DEFAULT_WINDOWS_DESKTOP_RUNTIME), true);
  assert.equal(
    isWindowsDesktopRuntimePath(DEFAULT_WINDOWS_DESKTOP_RUNTIME_WSL),
    true,
  );
  assert.equal(
    isWindowsDesktopRuntimePath("/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain/"),
    true,
  );
  assert.equal(
    isWindowsDesktopRuntimePath(
      "C:/Users/falle/OneDrive/Desktop/rick-hermes-brain/scripts",
    ),
    true,
  );
  assert.equal(isWindowsDesktopRuntimePath(DEFAULT_CANONICAL_LINUX_REPO), false);
  assert.equal(
    isWindowsDesktopRuntimePath("/home/omni/rick-hermes-brain2/.rick-controller-wake-run"),
    false,
  );
  console.log("PASS isWindowsDesktopRuntimePath desktop vs canonical");

  const blocked = assertNotDesktopGitRepo(DEFAULT_WINDOWS_DESKTOP_RUNTIME_WSL);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.reason, "DESKTOP_PATH_NOT_GIT_REPO");
    assert.equal(blocked.role, "DESTINATION_ONLY");
    assert.equal(blocked.canonicalLinuxRepo, DEFAULT_CANONICAL_LINUX_REPO);
  }
  const ok = assertNotDesktopGitRepo(DEFAULT_CANONICAL_LINUX_REPO);
  assert.equal(ok.ok, true);
  console.log("PASS assertNotDesktopGitRepo fail-closed");

  const resolved = resolveGitRepoPath({
    proposed: DEFAULT_WINDOWS_DESKTOP_RUNTIME_WSL,
  });
  assert.equal(resolved.rejectedDesktop, true);
  assert.equal(resolved.repo, DEFAULT_CANONICAL_LINUX_REPO);
  assert.equal(resolved.rejectedPath, DEFAULT_WINDOWS_DESKTOP_RUNTIME_WSL);
  const good = resolveGitRepoPath({ proposed: DEFAULT_CANONICAL_LINUX_REPO });
  assert.equal(good.rejectedDesktop, false);
  assert.equal(good.repo, DEFAULT_CANONICAL_LINUX_REPO);
  console.log("PASS resolveGitRepoPath rejects Desktop");

  const assertPs1 = read("scripts/rick-assert-not-desktop-git-repo.ps1");
  assert.match(assertPs1, /Assert-RickNotDesktopGitRepo/);
  assert.match(assertPs1, /Test-RickWindowsDesktopRuntimePath/);
  assert.match(assertPs1, /DESKTOP_PATH_NOT_GIT_REPO/);
  assert.match(assertPs1, /\/mnt\/c\/Users\/falle\/OneDrive\/Desktop\/rick-hermes-brain/);
  assert.match(assertPs1, /\/home\/omni\/rick-hermes-brain2/);
  console.log("PASS assert helper PS1 markers");

  const seedPs1 = read("scripts/rick-seed-roadmap-selection.ps1");
  assert.match(seedPs1, /Get-RickCanonicalLinuxRepoOrFail/);
  assert.match(seedPs1, /DESKTOP_GIT_OPS=FORBIDDEN/);
  assert.match(seedPs1, /npm run seed:roadmap-selection/);
  assert.doesNotMatch(
    seedPs1,
    /REPO=\s*['"]?\/mnt\/c\/Users\/falle\/OneDrive\/Desktop\/rick-hermes-brain/,
  );
  console.log("PASS seed helper PS1 uses canonical only");

  for (const rel of [
    "scripts/rick-controller-wake-once.ps1",
    "control-center/lib/rick-controller-wake-once.ps1",
    "scripts/rick-canonical-sync.ps1",
    "scripts/sync-hermes.ps1",
    "scripts/rick-post-approve-auto-sync.ps1",
    "control-center/lib/rick-post-approve-auto-sync.ps1",
    "scripts/rick-live-wake-startup-verify.ps1",
  ]) {
    const src = read(rel);
    assert.match(src, /DESKTOP_PATH_NOT_GIT_REPO|Assert-RickNotDesktopGitRepo/, rel);
    console.log(`PASS wired ${rel}`);
  }

  const seedTs = read("scripts/rick-seed-roadmap-selection-tasks.ts");
  assert.match(seedTs, /DESTINATION_ONLY/);
  assert.match(seedTs, /rick-seed-roadmap-selection\.ps1/);
  console.log("PASS seed tsx documents canonical-only");

  console.log("PASS DESKTOP_NOT_GIT_REPO_GUARD_SMOKE");
}

main();
