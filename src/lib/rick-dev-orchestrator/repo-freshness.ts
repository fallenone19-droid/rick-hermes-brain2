/**
 * Repo freshness — ensure automation evaluates canonical origin/main.
 * Fail closed on unexpected dirty worktrees. Never destroy legitimate work.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type RepoFreshnessResult = {
  ok: boolean;
  reason: string | null;
  branch: string | null;
  startingHead: string | null;
  originMainHead: string | null;
  updateRequired: boolean;
  updated: boolean;
  finalBaseCommit: string | null;
  staleDetected: boolean;
  dirtyWorktree: boolean;
  dirtyFiles: string[];
  disposableCheckout: boolean;
};

async function git(
  args: string[],
  cwd = process.cwd(),
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync("git", args, {
      cwd,
      maxBuffer: 2 * 1024 * 1024,
    });
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message?: string };
    return {
      ok: false,
      stdout: (err.stdout || "").toString().trim(),
      stderr: (err.stderr || err.message || "").toString().trim(),
    };
  }
}

export async function inspectWorktreeDirty(
  cwd = process.cwd(),
): Promise<{ dirty: boolean; files: string[] }> {
  const r = await git(["status", "--porcelain"], cwd);
  if (!r.ok) return { dirty: true, files: ["GIT_STATUS_FAILED"] };
  const files = r.stdout
    ? r.stdout.split("\n").map((l) => l.trim()).filter(Boolean)
    : [];
  return { dirty: files.length > 0, files };
}

/**
 * Verify/fetch origin/main freshness for disposable automation checkouts.
 *
 * Options:
 * - skipFetch: tests
 * - allowDirty: only for fixture tests that intentionally dirty the tree to assert refusal
 * - forceResetToOriginMain: only when worktree is clean AND disposable (cloud agent)
 */
export async function ensureRepoFreshness(opts?: {
  cwd?: string;
  skipFetch?: boolean;
  allowDirty?: boolean;
  forceResetToOriginMain?: boolean;
  remote?: string;
  mainBranch?: string;
}): Promise<RepoFreshnessResult> {
  const cwd = opts?.cwd || process.cwd();
  const remote = opts?.remote || "origin";
  const mainBranch = opts?.mainBranch || "main";
  const ref = `${remote}/${mainBranch}`;

  const branchR = await git(["rev-parse", "--abbrev-ref", "HEAD"], cwd);
  const headR = await git(["rev-parse", "HEAD"], cwd);
  const branch = branchR.ok ? branchR.stdout : null;
  const startingHead = headR.ok ? headR.stdout : null;

  const dirty = await inspectWorktreeDirty(cwd);
  if (dirty.dirty && !opts?.allowDirty) {
    return {
      ok: false,
      reason: "WORKTREE_DIRTY",
      branch,
      startingHead,
      originMainHead: null,
      updateRequired: false,
      updated: false,
      finalBaseCommit: startingHead,
      staleDetected: false,
      dirtyWorktree: true,
      dirtyFiles: dirty.files.slice(0, 40),
      disposableCheckout: false,
    };
  }

  if (!opts?.skipFetch) {
    const fetch = await git(["fetch", remote, mainBranch, "--prune"], cwd);
    if (!fetch.ok) {
      // Network temporary — recoverable
      return {
        ok: false,
        reason: "NETWORK_TEMPORARY",
        branch,
        startingHead,
        originMainHead: null,
        updateRequired: true,
        updated: false,
        finalBaseCommit: startingHead,
        staleDetected: true,
        dirtyWorktree: dirty.dirty,
        dirtyFiles: dirty.files,
        disposableCheckout: false,
      };
    }
  }

  const originR = await git(["rev-parse", ref], cwd);
  if (!originR.ok) {
    return {
      ok: false,
      reason: "STALE_CHECKOUT",
      branch,
      startingHead,
      originMainHead: null,
      updateRequired: true,
      updated: false,
      finalBaseCommit: startingHead,
      staleDetected: true,
      dirtyWorktree: dirty.dirty,
      dirtyFiles: dirty.files,
      disposableCheckout: false,
    };
  }
  const originMainHead = originR.stdout;
  const updateRequired = Boolean(
    startingHead && originMainHead && startingHead !== originMainHead,
  );

  let updated = false;
  let finalBaseCommit = startingHead;

  if (updateRequired && opts?.forceResetToOriginMain !== false) {
    // Only reset when clean. Never destroy dirty work.
    if (dirty.dirty) {
      return {
        ok: false,
        reason: "WORKTREE_DIRTY",
        branch,
        startingHead,
        originMainHead,
        updateRequired: true,
        updated: false,
        finalBaseCommit: startingHead,
        staleDetected: true,
        dirtyWorktree: true,
        dirtyFiles: dirty.files.slice(0, 40),
        disposableCheckout: false,
      };
    }
    const mayReset =
      opts?.forceResetToOriginMain === true ||
      process.env.RICK_AUTOMATION_RESET_TO_MAIN === "1" ||
      process.env.RICK_DEV_AUTOMATION === "1";

    if (mayReset) {
      const co = await git(["checkout", mainBranch], cwd);
      if (!co.ok) {
        await git(["checkout", "-B", mainBranch, ref], cwd);
      }
      const reset = await git(["reset", "--hard", ref], cwd);
      if (!reset.ok) {
        return {
          ok: false,
          reason: "STALE_CHECKOUT",
          branch,
          startingHead,
          originMainHead,
          updateRequired: true,
          updated: false,
          finalBaseCommit: startingHead,
          staleDetected: true,
          dirtyWorktree: false,
          dirtyFiles: [],
          disposableCheckout: true,
        };
      }
      const after = await git(["rev-parse", "HEAD"], cwd);
      finalBaseCommit = after.ok ? after.stdout : originMainHead;
      updated = true;
    } else if (opts?.skipFetch) {
      // Observational mode (tests / status): report stale but do not block.
      return {
        ok: true,
        reason: null,
        branch,
        startingHead,
        originMainHead,
        updateRequired: true,
        updated: false,
        finalBaseCommit: startingHead,
        staleDetected: true,
        dirtyWorktree: false,
        dirtyFiles: [],
        disposableCheckout: false,
      };
    } else {
      return {
        ok: false,
        reason: "STALE_CHECKOUT",
        branch,
        startingHead,
        originMainHead,
        updateRequired: true,
        updated: false,
        finalBaseCommit: startingHead,
        staleDetected: true,
        dirtyWorktree: false,
        dirtyFiles: [],
        disposableCheckout: false,
      };
    }
  }

  return {
    ok: true,
    reason: null,
    branch: (await git(["rev-parse", "--abbrev-ref", "HEAD"], cwd)).stdout || branch,
    startingHead,
    originMainHead,
    updateRequired,
    updated,
    finalBaseCommit: finalBaseCommit || originMainHead,
    staleDetected: updateRequired,
    dirtyWorktree: dirty.dirty,
    dirtyFiles: dirty.files,
    disposableCheckout: updated || !updateRequired,
  };
}
