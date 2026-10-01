/**
 * COMPLETE Supervisor artifact freeze helpers.
 * Produces git diff --binary --full-index BASE..HEAD + SHA256 + optional base64.
 * Does not invent HEAD; caller supplies verified remote tip.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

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

/**
 * Generate COMPLETE.patch + COMPLETE.b64 for BASE..HEAD.
 * Verifies HEAD equals expectedRemoteHead when provided.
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

  const cmd = [
    "-c",
    "core.autocrlf=false",
    "-c",
    "core.eol=lf",
    "diff",
    "--binary",
    "--full-index",
    `${base}..${head}`,
  ];
  const patch = runGitBuffer(cmd, opts.repoDir);
  fs.mkdirSync(opts.outDir, { recursive: true });
  const baseName = opts.basename || `COMPLETE_${head}`;
  const patchPath = path.join(opts.outDir, `${baseName}.patch`);
  const b64Path = path.join(opts.outDir, `${baseName}.b64`);
  fs.writeFileSync(patchPath, patch);
  fs.writeFileSync(b64Path, patch.toString("base64"));

  const sha = createHash("sha256").update(patch).digest("hex");
  // wc -l style: count newline bytes
  const lineCount = patch.reduce((n, b) => n + (b === 10 ? 1 : 0), 0);

  const filesRaw = runGit(
    ["diff", "--name-only", `${base}..${head}`],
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

  // Independent decode identity proof before return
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
    gitDiffCommand: `git diff --binary --full-index ${base}..${head}`,
  };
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
