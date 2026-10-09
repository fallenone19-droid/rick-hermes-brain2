#!/usr/bin/env npx tsx
/**
 * Authoritative COMPLETE freeze CLI.
 *
 * Computes COMPLETE only from committed objects:
 *   git -c diff.renames=true -c diff.noprefix=false -c core.autocrlf=false -c core.eol=lf \
 *     diff --binary --full-index BASE..HEAD
 *
 * Refuses a dirty main worktree unless a detached worktree at HEAD is used
 * (default: auto-detach when porcelain non-empty).
 * Prints the exact command + hash for the freeze report.
 *
 * Usage:
 *   npx tsx scripts/rick-freeze-complete.ts \
 *     --base <40> --head <40> --out /opt/cursor/artifacts/PR.../
 *
 * Optional: --require-clean (fail instead of detached worktree)
 * Optional: --expect-sha256 <64> (fail if hash differs — PC preflight)
 */
import fs from "node:fs";
import path from "node:path";
import {
  generateCompleteArtifact,
  generateCompleteArtifactClean,
  gitStatusPorcelain,
  hashCompleteDiff,
} from "../src/lib/rick-complete-artifact";

function arg(name: string): string {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) {
    throw new Error(`MISSING_ARG ${name}`);
  }
  return process.argv[i + 1];
}

function hasFlag(name: string): boolean {
  return process.argv.includes(name);
}

async function main(): Promise<void> {
  const repoDir = process.cwd();
  const base = arg("--base").trim().toLowerCase();
  const head = arg("--head").trim().toLowerCase();
  const outDir = path.resolve(arg("--out"));
  const requireClean = hasFlag("--require-clean");
  const expectSha = process.argv.includes("--expect-sha256")
    ? arg("--expect-sha256").trim().toLowerCase()
    : null;

  if (!/^[0-9a-f]{40}$/.test(base) || !/^[0-9a-f]{40}$/.test(head)) {
    throw new Error("BASE_OR_HEAD_NOT_FULL_SHA");
  }

  fs.mkdirSync(outDir, { recursive: true });

  const porcelain = gitStatusPorcelain(repoDir);
  const dirty = porcelain.trim() !== "";
  console.log(`FREEZE_REPO=${repoDir}`);
  console.log(`FREEZE_BASE=${base}`);
  console.log(`FREEZE_HEAD=${head}`);
  console.log(`WORKTREE_PORCELAIN_EMPTY=${dirty ? "NO" : "YES"}`);
  if (dirty) {
    console.log("WORKTREE_PORCELAIN_PREVIEW<<EOF");
    console.log(porcelain.trim().split("\n").slice(0, 30).join("\n"));
    console.log("EOF");
  }

  let art;
  let usedDetached = false;
  if (dirty && requireClean) {
    throw new Error(
      "WORKTREE_DIRTY --require-clean set; refuse freeze (commit/stash or omit flag to use detached worktree)",
    );
  }
  if (dirty) {
    console.log("FREEZE_MODE=DETACHED_WORKTREE_AT_HEAD");
    const clean = generateCompleteArtifactClean({
      repoDir,
      baseCommit: base,
      headCommit: head,
      outDir,
      expectedRemoteHead: head,
      basename: "COMPLETE",
    });
    art = clean;
    usedDetached = clean.usedDetachedWorktree;
  } else {
    console.log("FREEZE_MODE=CLEAN_WORKTREE");
    art = generateCompleteArtifact({
      repoDir,
      baseCommit: base,
      headCommit: head,
      outDir,
      expectedRemoteHead: head,
      basename: "COMPLETE",
      allowDirtyWorktree: false,
    });
  }

  // Rename COMPLETE_<head>.patch → COMPLETE.patch for supervisor conveniences
  const finalPatch = path.join(outDir, "COMPLETE.patch");
  const finalB64 = path.join(outDir, "COMPLETE.b64");
  if (art.patchPath !== finalPatch) {
    fs.copyFileSync(art.patchPath, finalPatch);
    fs.copyFileSync(art.b64Path, finalB64);
  }

  // Independent recompute from object IDs in the main repo (worktree may be gone).
  const recomputed = hashCompleteDiff({
    repoDir,
    baseCommit: base,
    headCommit: head,
  });
  if (recomputed.sha256 !== art.completeDiffSha256) {
    throw new Error(
      `FREEZE_RECOMPUTE_MISMATCH art=${art.completeDiffSha256} recompute=${recomputed.sha256}`,
    );
  }

  if (expectSha && expectSha !== art.completeDiffSha256) {
    throw new Error(
      `COMPLETE_EXPECT_SHA256_MISMATCH expected=${expectSha} got=${art.completeDiffSha256}`,
    );
  }

  const report = {
    schemaVersion: 1,
    kind: "rick_complete_freeze_report_v1",
    base,
    head,
    completeDiffSha256: art.completeDiffSha256,
    threeDotSha256: art.threeDotSha256,
    completeDiffBytes: art.completeDiffBytes,
    changedFiles: art.changedFiles,
    gitDiffCommand: art.gitDiffCommand,
    gitDiffCommandThreeDot: art.gitDiffCommandThreeDot,
    worktreeCleanAtStart: !dirty,
    usedDetachedWorktree: usedDetached,
    freezeRepoDir: art.freezeRepoDir,
    patchPath: finalPatch,
    b64Path: finalB64,
  };
  fs.writeFileSync(
    path.join(outDir, "FREEZE_REPORT.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  fs.writeFileSync(
    path.join(outDir, "COMPLETE_SHA256.txt"),
    art.completeDiffSha256 + "\n",
  );
  fs.writeFileSync(path.join(outDir, "BASE.txt"), base + "\n");
  fs.writeFileSync(path.join(outDir, "HEAD.txt"), head + "\n");

  console.log(`FREEZE_GIT_DIFF_COMMAND=${art.gitDiffCommand}`);
  console.log(`FREEZE_GIT_DIFF_COMMAND_THREE_DOT=${art.gitDiffCommandThreeDot}`);
  console.log(`COMPLETE_DIFF_SHA256=${art.completeDiffSha256}`);
  console.log(`COMPLETE_DIFF_SHA256_THREE_DOT=${art.threeDotSha256}`);
  console.log(`COMPLETE_DIFF_BYTES=${art.completeDiffBytes}`);
  console.log(`COMPLETE_CHANGED_FILES=${art.changedFiles}`);
  console.log(`COMPLETE_PATCH=${finalPatch}`);
  console.log(`FREEZE_REPORT=${path.join(outDir, "FREEZE_REPORT.json")}`);
  console.log(`USED_DETACHED_WORKTREE=${usedDetached ? "YES" : "NO"}`);
  console.log("FREEZE_COMPLETE=PASS");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
