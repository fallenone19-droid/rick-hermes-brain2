/**
 * Post-freeze git wall.
 *
 * After the exact remote HEAD is frozen, Supervisor review and machine
 * receipts must not mutate the git worktree. Receipts live outside the repo.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export type GitWorktreeSnapshot = {
  head: string;
  status: string;
};

export function snapshotGitWorktree(repoDir: string): GitWorktreeSnapshot {
  const head = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: repoDir,
    encoding: "utf8",
  }).trim();
  const status = execFileSync("git", ["status", "--porcelain"], {
    cwd: repoDir,
    encoding: "utf8",
  });
  return { head, status };
}

export function assertGitWorktreeUnchanged(
  repoDir: string,
  before: GitWorktreeSnapshot,
): GitWorktreeSnapshot {
  const after = snapshotGitWorktree(repoDir);
  if (after.head !== before.head) {
    throw new Error(
      `POST_SUPERVISOR_HEAD_CHANGED before=${before.head} after=${after.head}`,
    );
  }
  if (after.status !== before.status) {
    throw new Error("POST_SUPERVISOR_GIT_STATUS_CHANGED");
  }
  return after;
}

/**
 * Reject a receipt path that resolves inside the git worktree.
 * The receipt file itself need not exist yet.
 */
export function assertExternalReceiptPath(
  repoDir: string,
  receiptPath: string,
): void {
  const repo = fs.realpathSync(repoDir);
  const abs = path.resolve(receiptPath);
  const rel = path.relative(repo, abs);
  const inside =
    rel === "" ||
    (!rel.startsWith(`..${path.sep}`) && rel !== ".." && !path.isAbsolute(rel));
  if (inside) {
    throw new Error("RECEIPT_INSIDE_GIT_FORBIDDEN");
  }
}
