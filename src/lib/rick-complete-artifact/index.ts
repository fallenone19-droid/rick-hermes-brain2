/**
 * COMPLETE Supervisor artifact freeze helpers.
 * Produces git diff --binary --full-index against committed objects only.
 *
 * Authoritative command (must match PC / revalidate):
 *   git -c diff.renames=true -c diff.noprefix=false -c core.autocrlf=false -c core.eol=lf \
 *     diff --binary --full-index BASE..HEAD
 *
 * Three-dot BASE...HEAD must hash-identical (fail closed if not).
 * Dirty worktree refused by default (or freeze via detached worktree at HEAD).
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const COMPLETE_DIFF_GIT_CONFIG = [
  "-c",
  "diff.renames=true",
  "-c",
  "diff.noprefix=false",
  "-c",
  "core.autocrlf=false",
  "-c",
  "core.eol=lf",
] as const;

export type CompleteArtifactResult = {
  baseCommit: string;
  headCommit: string;
  patchPath: string;
  b64Path: string;
  completeDiffSha256: string;
  completeDiffBytes: number;
  completeDiffLines: number;
  changedFiles: number;
  remoteHeadVerified: boolean;
  noCommitsAfterArtifact: boolean;
  gitDiffCommand: string;
  gitDiffCommandThreeDot: string;
  threeDotSha256: string;
  worktreeClean: boolean;
  freezeRepoDir: string;
};

function runGit(args: string[], cwd: string): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function runGitBuffer(args: string[], cwd: string): Buffer {
  return execFileSync("git", args, {
    cwd,
    maxBuffer: 64 * 1024 * 1024,
  }) as Buffer;
}

export function gitStatusPorcelain(repoDir: string): string {
  return runGit(["status", "--porcelain"], repoDir);
}

export function assertCleanWorktree(repoDir: string): void {
  const status = gitStatusPorcelain(repoDir);
  if (status.trim() !== "") {
    const preview = status.trim().split("\n").slice(0, 20).join("\n");
    throw new Error(
      `WORKTREE_DIRTY refuse freeze while git status --porcelain is non-empty:\n${preview}`,
    );
  }
}

/** Exact argv for authoritative COMPLETE diff (two-dot, committed objects). */
export function completeDiffGitArgs(base: string, head: string): string[] {
  return [
    ...COMPLETE_DIFF_GIT_CONFIG,
    "diff",
    "--binary",
    "--full-index",
    `${base}..${head}`,
  ];
}

export function completeDiffGitArgsThreeDot(
  base: string,
  head: string,
): string[] {
  return [
    ...COMPLETE_DIFF_GIT_CONFIG,
    "diff",
    "--binary",
    "--full-index",
    `${base}...${head}`,
  ];
}

export function formatGitCommand(args: string[]): string {
  return `git ${args.join(" ")}`;
}

/**
 * Hash COMPLETE diff for BASE..HEAD from committed objects only.
 * Fails if two-dot and three-dot hashes diverge.
 */
export function hashCompleteDiff(opts: {
  repoDir: string;
  baseCommit: string;
  headCommit: string;
}): {
  sha256: string;
  threeDotSha256: string;
  bytes: number;
  patch: Buffer;
  gitDiffCommand: string;
  gitDiffCommandThreeDot: string;
} {
  const base = opts.baseCommit.trim().toLowerCase();
  const head = opts.headCommit.trim().toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(base) || !/^[0-9a-f]{40}$/.test(head)) {
    throw new Error("COMPLETE_COMMIT_SHA_INVALID");
  }
  const twoArgs = completeDiffGitArgs(base, head);
  const threeArgs = completeDiffGitArgsThreeDot(base, head);
  const patch = runGitBuffer(twoArgs, opts.repoDir);
  const threePatch = runGitBuffer(threeArgs, opts.repoDir);
  const sha = createHash("sha256").update(patch).digest("hex");
  const threeSha = createHash("sha256").update(threePatch).digest("hex");
  if (sha !== threeSha) {
    throw new Error(
      `COMPLETE_TWO_DOT_THREE_DOT_MISMATCH two=${sha} three=${threeSha} — refuse freeze`,
    );
  }
  return {
    sha256: sha,
    threeDotSha256: threeSha,
    bytes: patch.length,
    patch,
    gitDiffCommand: formatGitCommand(twoArgs),
    gitDiffCommandThreeDot: formatGitCommand(threeArgs),
  };
}

/**
 * Generate COMPLETE.patch + COMPLETE.b64 for BASE..HEAD.
 * Verifies HEAD equals expectedRemoteHead when provided.
 * Refuse dirty worktree unless allowDirtyWorktree (tests only).
 */
export function generateCompleteArtifact(opts: {
  repoDir: string;
  baseCommit: string;
  headCommit: string;
  outDir: string;
  expectedRemoteHead?: string;
  /** If set, fail when any commits exist after head on this tip (e.g. origin/branch). */
  tipRefForAfterCheck?: string;
  basename?: string;
  /**
   * Default false — refuse non-empty `git status --porcelain`.
   * Tests may set true; production freeze CLI uses a detached worktree instead.
   */
  allowDirtyWorktree?: boolean;
}): CompleteArtifactResult {
  const base = opts.baseCommit.trim().toLowerCase();
  const head = opts.headCommit.trim().toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(base) || !/^[0-9a-f]{40}$/.test(head)) {
    throw new Error("COMPLETE_COMMIT_SHA_INVALID");
  }
  let remoteHeadVerified = true;
  if (opts.expectedRemoteHead) {
    const exp = opts.expectedRemoteHead.trim().toLowerCase();
    if (exp !== head) {
      throw new Error("REMOTE_HEAD_MISMATCH");
    }
  }

  let worktreeClean = true;
  if (!opts.allowDirtyWorktree) {
    assertCleanWorktree(opts.repoDir);
  } else {
    worktreeClean = gitStatusPorcelain(opts.repoDir).trim() === "";
  }

  const hashed = hashCompleteDiff({
    repoDir: opts.repoDir,
    baseCommit: base,
    headCommit: head,
  });
  const patch = hashed.patch;
  fs.mkdirSync(opts.outDir, { recursive: true });
  const baseName = opts.basename || `COMPLETE_${head}`;
  const patchPath = path.join(opts.outDir, `${baseName}.patch`);
  const b64Path = path.join(opts.outDir, `${baseName}.b64`);
  fs.writeFileSync(patchPath, patch);
  fs.writeFileSync(b64Path, patch.toString("base64"));

  const sha = hashed.sha256;
  const lineCount = patch.reduce((n, b) => n + (b === 10 ? 1 : 0), 0);

  const filesRaw = runGit(
    [...COMPLETE_DIFF_GIT_CONFIG, "diff", "--name-only", `${base}..${head}`],
    opts.repoDir,
  ).trim();
  const changedFiles = filesRaw ? filesRaw.split("\n").filter(Boolean).length : 0;

  const tip = opts.tipRefForAfterCheck || head;
  const after = runGit(
    ["rev-list", "--count", `${head}..${tip}`],
    opts.repoDir,
  ).trim();
  if (after !== "0") {
    throw new Error("COMMITS_AFTER_ARTIFACT");
  }

  const decoded = Buffer.from(fs.readFileSync(b64Path, "utf8"), "base64");
  const decodedSha = createHash("sha256").update(decoded).digest("hex");
  if (decodedSha !== sha || decoded.length !== patch.length) {
    throw new Error("B64_DECODE_IDENTITY_MISMATCH");
  }

  return {
    baseCommit: base,
    headCommit: head,
    patchPath,
    b64Path,
    completeDiffSha256: sha,
    completeDiffBytes: patch.length,
    completeDiffLines: lineCount,
    changedFiles,
    remoteHeadVerified,
    noCommitsAfterArtifact: true,
    gitDiffCommand: hashed.gitDiffCommand,
    gitDiffCommandThreeDot: hashed.gitDiffCommandThreeDot,
    threeDotSha256: hashed.threeDotSha256,
    worktreeClean,
    freezeRepoDir: opts.repoDir,
  };
}

/**
 * Freeze from a clean detached worktree at HEAD when the main tree is dirty.
 * Always diffs committed objects only.
 */
export function generateCompleteArtifactClean(opts: {
  repoDir: string;
  baseCommit: string;
  headCommit: string;
  outDir: string;
  expectedRemoteHead?: string;
  tipRefForAfterCheck?: string;
  basename?: string;
}): CompleteArtifactResult & { usedDetachedWorktree: boolean } {
  const status = gitStatusPorcelain(opts.repoDir);
  if (status.trim() === "") {
    return {
      ...generateCompleteArtifact({ ...opts, allowDirtyWorktree: false }),
      usedDetachedWorktree: false,
    };
  }

  const head = opts.headCommit.trim().toLowerCase();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-freeze-wt-"));
  const wt = path.join(tmp, "wt");
  try {
    runGit(
      ["worktree", "add", "--detach", wt, head],
      opts.repoDir,
    );
    const art = generateCompleteArtifact({
      ...opts,
      repoDir: wt,
      allowDirtyWorktree: false,
    });
    return { ...art, usedDetachedWorktree: true, freezeRepoDir: wt };
  } finally {
    try {
      runGit(["worktree", "remove", "--force", wt], opts.repoDir);
    } catch {
      try {
        fs.rmSync(tmp, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

/** Independent decode proof for a .b64 file. */
export function verifyCompleteB64(
  b64Path: string,
  expectedSha256: string,
): { ok: true; sha256: string; bytes: number } | { ok: false; reason: string } {
  const b64 = fs.readFileSync(b64Path, "utf8").replace(/\s+/g, "");
  let buf: Buffer;
  try {
    buf = Buffer.from(b64, "base64");
  } catch {
    return { ok: false, reason: "B64_DECODE_FAILED" };
  }
  const sha = createHash("sha256").update(buf).digest("hex");
  if (sha !== expectedSha256.toLowerCase()) {
    return { ok: false, reason: "SHA256_MISMATCH" };
  }
  return { ok: true, sha256: sha, bytes: buf.length };
}
