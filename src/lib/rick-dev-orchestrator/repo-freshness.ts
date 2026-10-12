/**
 * Repo freshness — ensure automation evaluates canonical origin/main.
 * Fail closed on unexpected dirty worktrees. Never destroy legitimate work.
 *
 * Stage 2.1: orchestrator-managed runtime state dirt is classified separately
 * from unexpected source/config dirt (see managed-state.ts).
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  classifyDirtyWorktree,
  type WorktreeClassification,
} from "./managed-state";
import { rickRepoRoot } from "../rick-repo-root";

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
  /** Stage 2.1 worktree classification */
  worktreeClassification?: WorktreeClassification;
  managedDirtyFiles?: string[];
  unexpectedDirtyFiles?: string[];
};

async function git(
  args: string[],
  cwd = rickRepoRoot(),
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
  cwd = rickRepoRoot(),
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
  const cwd = opts?.cwd || rickRepoRoot();
  const remote = opts?.remote || "origin";
  const mainBranch = opts?.mainBranch || "main";
  const ref = `${remote}/${mainBranch}`;

  const branchR = await git(["rev-parse", "--abbrev-ref", "HEAD"], cwd);
  const headR = await git(["rev-parse", "HEAD"], cwd);
  const branch = branchR.ok ? branchR.stdout : null;
  const startingHead = headR.ok ? headR.stdout : null;

  const dirty = await inspectWorktreeDirty(cwd);
  const classified = await classifyDirtyWorktree(dirty.files, cwd);

  if (dirty.dirty && !opts?.allowDirty) {
    if (classified.classification === "MANAGED_STATE_DIRTY") {
      // Continue — managed runtime dirt is expected after approve / prior wakes.
    } else if (classified.classification === "MANAGED_STATE_INVALID") {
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
        worktreeClassification: "MANAGED_STATE_INVALID",
        managedDirtyFiles: classified.managedFiles,
        unexpectedDirtyFiles: [],
      };
    } else {
      // UNEXPECTED_DIRTY (or anything else non-managed)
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
        worktreeClassification: "UNEXPECTED_DIRTY",
        managedDirtyFiles: classified.managedFiles,
        unexpectedDirtyFiles: classified.unexpectedFiles,
      };
    }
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
        worktreeClassification: classified.classification,
        managedDirtyFiles: classified.managedFiles,
        unexpectedDirtyFiles: classified.unexpectedFiles,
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
      worktreeClassification: classified.classification,
      managedDirtyFiles: classified.managedFiles,
      unexpectedDirtyFiles: classified.unexpectedFiles,
    };
  }
  const originMainHead = originR.stdout;
  const headsDiffer = Boolean(
    startingHead && originMainHead && startingHead !== originMainHead,
  );

  // Behind = local HEAD is ancestor of origin/main (need sync).
  // Ahead = origin/main is ancestor of HEAD (local has landed commits; OK).
  // Diverged = neither is ancestor.
  let ahead = false;
  let behind = false;
  let diverged = false;
  if (headsDiffer && startingHead && originMainHead) {
    const localHasOrigin = await git(
      ["merge-base", "--is-ancestor", originMainHead, startingHead],
      cwd,
    );
    const originHasLocal = await git(
      ["merge-base", "--is-ancestor", startingHead, originMainHead],
      cwd,
    );
    ahead = localHasOrigin.ok;
    behind = originHasLocal.ok;
    diverged = !ahead && !behind;
  }
  const updateRequired = behind || diverged;

  let updated = false;
  let finalBaseCommit = startingHead;

  if (updateRequired && opts?.forceResetToOriginMain !== false) {
    // Only reset when clean of *unexpected* dirt. Never destroy unexpected work.
    // Managed-state dirt alone is OK to refuse hard reset (preserve runtime state).
    if (dirty.dirty && classified.classification !== "MANAGED_STATE_DIRTY") {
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
        worktreeClassification: classified.classification,
        managedDirtyFiles: classified.managedFiles,
        unexpectedDirtyFiles: classified.unexpectedFiles,
      };
    }
    if (dirty.dirty && classified.classification === "MANAGED_STATE_DIRTY") {
      // Stale/behind vs origin/main with only managed dirt — do not hard-reset
      // (would wipe PENDING_APPROVAL etc.). Report recoverable stale.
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
        dirtyWorktree: true,
        dirtyFiles: dirty.files.slice(0, 40),
        disposableCheckout: false,
        worktreeClassification: "MANAGED_STATE_DIRTY",
        managedDirtyFiles: classified.managedFiles,
        unexpectedDirtyFiles: [],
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
          worktreeClassification: "CLEAN",
          managedDirtyFiles: [],
          unexpectedDirtyFiles: [],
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
        dirtyWorktree: dirty.dirty,
        dirtyFiles: dirty.files,
        disposableCheckout: false,
        worktreeClassification: classified.classification,
        managedDirtyFiles: classified.managedFiles,
        unexpectedDirtyFiles: classified.unexpectedFiles,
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
        dirtyWorktree: dirty.dirty,
        dirtyFiles: dirty.files,
        disposableCheckout: false,
        worktreeClassification: classified.classification,
        managedDirtyFiles: classified.managedFiles,
        unexpectedDirtyFiles: classified.unexpectedFiles,
      };
    }
  }

  const worktreeClassification: WorktreeClassification =
    !dirty.dirty
      ? "CLEAN"
      : classified.classification === "MANAGED_STATE_DIRTY"
        ? "MANAGED_STATE_DIRTY"
        : classified.classification;

  return {
    ok: true,
    reason:
      worktreeClassification === "MANAGED_STATE_DIRTY"
        ? "MANAGED_STATE_DIRTY"
        : ahead
          ? "AHEAD_OF_ORIGIN_MAIN"
          : null,
    branch: (await git(["rev-parse", "--abbrev-ref", "HEAD"], cwd)).stdout || branch,
    startingHead,
    originMainHead,
    updateRequired: false,
    updated,
    finalBaseCommit: finalBaseCommit || originMainHead,
    staleDetected: false,
    dirtyWorktree: dirty.dirty,
    dirtyFiles: dirty.files,
    disposableCheckout: updated || !ahead,
    worktreeClassification,
    managedDirtyFiles: classified.managedFiles,
    unexpectedDirtyFiles: classified.unexpectedFiles,
  };
}
