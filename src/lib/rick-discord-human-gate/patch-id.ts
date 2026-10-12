/**
 * Stable patch-id of a whole change (GitLab 16.7 / Gerrit trivial-rebase style).
 * A rebase that only moves line numbers or context keeps the same id.
 */
import { execFileSync } from "node:child_process";

export function stablePatchId(repoDir: string, baseSha: string, headSha: string): string | null {
  try {
    const diff = execFileSync("git", ["diff", "--no-color", "--no-ext-diff", baseSha, headSha], {
      cwd: repoDir,
      maxBuffer: 256 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (!diff.length) return null;
    const out = execFileSync("git", ["patch-id", "--stable"], {
      cwd: repoDir,
      input: diff,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    });
    const id = out.trim().split(/\s+/)[0] || "";
    return /^[0-9a-f]{40}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
