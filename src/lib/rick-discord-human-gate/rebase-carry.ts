/**
 * Merge queue step for an APPROVED gate whose base fell behind main.
 * Rebase the pull request's own branch onto main, then compare
 * `git patch-id --stable` of the approved change with the rebased change:
 * - same → push the rebased branch (force-with-lease on its own branch) and
 *   mint a successor gate that carries Michael's approval (approval_carried_from).
 * - different or conflict → mark the old gate STALE; the doctor posts ONE
 *   re-approval gate through the Supervisor.
 * - any other git error (e.g. "empty ident name") → FAILED with the real error.
 *   The gate stays APPROVED so the next pass retries.
 */
import { spawnSync } from "../external-call";
import path from "node:path";
import { classifyRebaseFailure, loopGitEnv } from "@/lib/rick-loop-doctor/git-identity";
import { cleanMergeExists, L034_MARKER, mergeMainIntoWorktree } from "@/lib/rick-loop-doctor/merge-main-fallback";
import { resolvePackageJsonConflict } from "@/lib/rick-loop-doctor/package-scripts-merge";
import { clearConflict, conflictKnown, conflictsFile, quarantineUnreadable, readConflictFile, recordConflict } from "@/lib/rick-loop-doctor/rebase-conflict";
import { resolveHermesHome } from "@/lib/rick-worker-orchestrator/hermes-fac-paths";
import { createDurableHumanGate, markGateStale } from "./gate-store";
import { stablePatchId } from "./patch-id";
import { recomputeCompleteDiffSha256 } from "./remote-revalidate";
import type { DiscordHumanGate } from "./types";

// Where the doctor looks when HERMES_HOME is not set (scripts/rick-loop-doctor.mts).
const DEFAULT_HERMES_HOME = "/mnt/c/Users/falle/AppData/Local/hermes";

export const PATCH_ID_CHANGED = "PATCH_ID_CHANGED";
export const REBASE_CONFLICT = "REBASE_CONFLICT";
export const REBASE_CONFLICT_STOPPED = "REBASE_CONFLICT_STOPPED";

export type RebaseCarryResult =
  | { kind: "CARRIED"; successor: DiscordHumanGate; new_head: string; patch_id: string }
  | { kind: "REGATE"; reason: string; old_gate_id: string; /** True when the refusal was a conflict although a plain merge of main into the approved head is clean (L-034): the caller writes the line the lesson counts. */ gaveUpWithCleanMerge?: true }
  | { kind: "FAILED"; reason: string };

/** The reason the merge queue logs for a carry that did not happen: REGATE_<reason>, and the L-034 line when the conflict was refused although a plain merge is clean. */
export function queueRefusalReason(r: Exclude<RebaseCarryResult, { kind: "CARRIED" }>): string {
  return r.kind === "REGATE" ? `REGATE_${r.reason}${r.gaveUpWithCleanMerge ? `; ${L034_MARKER}` : ""}` : r.reason;
}

function git(repoDir: string, args: string[]): { code: number; out: string } {
  const r = spawnSync("git", args, { cwd: repoDir, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: loopGitEnv() });
  return { code: r.status ?? 1, out: `${r.stdout || ""}${r.stderr || ""}`.trim() };
}

export async function rebasePrBranchAndCarry(opts: {
  repoDir: string;
  gate: DiscordHumanGate;
  originMainSha: string;
}): Promise<RebaseCarryResult> {
  const { gate, repoDir } = opts;
  const branch = String(gate.branch || "");
  const oldHead = (gate.bound_head || "").toLowerCase();
  const oldBase = (gate.bound_base_sha || "").toLowerCase();
  const main = opts.originMainSha.toLowerCase();
  if (!branch || branch === "main" || !/^[0-9a-f]{40}$/.test(oldHead) || !/^[0-9a-f]{40}$/.test(oldBase)) {
    return { kind: "FAILED", reason: "GATE_BIND_INCOMPLETE" };
  }
  const fetched = git(repoDir, ["fetch", "origin", "main", `+refs/heads/${branch}:refs/remotes/origin/${branch}`]);
  if (fetched.code !== 0) return { kind: "FAILED", reason: `FETCH_FAILED ${fetched.out.slice(0, 200)}` };
  const remote = git(repoDir, ["rev-parse", `refs/remotes/origin/${branch}`]).out.toLowerCase();
  if (remote !== oldHead) {
    // Someone pushed after approval. Never carry onto unreviewed commits.
    await markGateStale(gate.gate_id, "PR_HEAD_MOVED_AFTER_APPROVAL");
    return { kind: "REGATE", reason: "PR_HEAD_MOVED_AFTER_APPROVAL", old_gate_id: gate.gate_id };
  }

  // L-002 (Michael, 10-19, choice (a)): the same pull request at the same head already ended in a real conflict (here or in the gate-publish route): do not try again.
  // The old gate goes stale; the pull request stays open and Michael has been told once.
  // The same Hermes folder the doctor uses (HERMES_HOME, else the fixed default), so both routes always read the SAME record: no folder never means "no record".
  const hermes = resolveHermesHome() || DEFAULT_HERMES_HOME;
  const conflictFile: string | null = conflictsFile(hermes);
  if (conflictFile) {
    const known = readConflictFile(conflictFile);
    if (known.unreadable) quarantineUnreadable(conflictFile);
    if (known.unreadable || conflictKnown(known.records, gate.pr_number || 0, oldHead)) {
      await markGateStale(gate.gate_id, REBASE_CONFLICT_STOPPED);
      return { kind: "REGATE", reason: REBASE_CONFLICT_STOPPED, old_gate_id: gate.gate_id };
    }
  }

  const approvedPatch = gate.bound_patch_id || stablePatchId(repoDir, oldBase, oldHead);
  const wt = path.join("/tmp", `rick-queue-${gate.pr_number}-${oldHead.slice(0, 8)}-${Date.now().toString(36)}`);
  const add = git(repoDir, ["worktree", "add", "--detach", wt, oldHead]);
  if (add.code !== 0) return { kind: "FAILED", reason: `WORKTREE_ADD_FAILED ${add.out.slice(0, 200)}` };
  try {
    let rebase = git(wt, ["rebase", main]);
    // A conflict that is only package.json (two pull requests both added npm scripts) is merged, not re-gated.
    for (let step = 0; step < 20 && rebase.code !== 0; step++) {
      const stuck = git(wt, ["diff", "--name-only", "--diff-filter=U"]).out.split("\n").filter(Boolean);
      if (stuck.length !== 1 || stuck[0] !== "package.json" || !resolvePackageJsonConflict(wt)) break;
      rebase = git(wt, ["-c", "core.editor=true", "rebase", "--continue"]);
    }
    if (rebase.code !== 0) {
      const unmerged = git(wt, ["diff", "--name-only", "--diff-filter=U"]).out.split("\n").filter(Boolean);
      const reason = classifyRebaseFailure({ unmergedPaths: unmerged, output: rebase.out });
      git(wt, ["rebase", "--abort"]);
      if (reason !== REBASE_CONFLICT) {
        console.log(`MERGE_QUEUE_GIT_ERROR pr=${gate.pr_number} gate=${gate.gate_id} ${reason}`);
        return { kind: "FAILED", reason };
      }
      // The rebase stopped in a middle commit; the finished branch may still merge with main cleanly (PR 603).
      // A merge keeps the patch the same when nothing really conflicts, so the approval still carries below.
      const merged = mergeMainIntoWorktree(wt, { pr: gate.pr_number || 0, mainRef: main });
      if (!merged.ok) {
        // Both failed. A plain merge of main into the approved head that is clean after all is the L-034 mistake: say so, so the caller writes the one line the lesson counts.
        const cleanAfterAll = cleanMergeExists(repoDir, main, oldHead);
        if (conflictFile) recordConflict(conflictFile, gate.pr_number || 0, oldHead, unmerged);
        await markGateStale(gate.gate_id, REBASE_CONFLICT);
        return { kind: "REGATE", reason: REBASE_CONFLICT, old_gate_id: gate.gate_id, ...(cleanAfterAll ? { gaveUpWithCleanMerge: true as const } : {}) };
      }
      console.log(`MERGE_QUEUE_MERGED_MAIN pr=${gate.pr_number} gate=${gate.gate_id} (the rebase conflicted, a merge of main did not)`);
    }
    const newHead = git(wt, ["rev-parse", "HEAD"]).out.toLowerCase();
    const newPatch = stablePatchId(repoDir, main, newHead);
    if (!approvedPatch || !newPatch || approvedPatch !== newPatch) {
      await markGateStale(gate.gate_id, PATCH_ID_CHANGED);
      console.log(
        `MERGE_QUEUE_REGATE pr=${gate.pr_number} gate=${gate.gate_id} approved_patch=${approvedPatch || "none"} rebased_patch=${newPatch || "none"}`,
      );
      return { kind: "REGATE", reason: PATCH_ID_CHANGED, old_gate_id: gate.gate_id };
    }
    const push = git(wt, [
      "push",
      `--force-with-lease=refs/heads/${branch}:${oldHead}`,
      "origin",
      `HEAD:refs/heads/${branch}`,
    ]);
    if (push.code !== 0) return { kind: "FAILED", reason: `PUSH_FAILED ${push.out.slice(0, 200)}` };
    git(repoDir, ["fetch", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`]);

    // Old gate goes STALE (base move) so the successor can carry its approval.
    if (conflictFile) clearConflict(conflictFile, gate.pr_number || 0);
    await markGateStale(gate.gate_id, "STALE_BASE_ADVANCED");
    const successor = await createDurableHumanGate({
      run_id: gate.run_id,
      pr_number: gate.pr_number || 0,
      branch,
      bound_head: newHead,
      bound_diff_sha256: recomputeCompleteDiffSha256({ repoDir, baseCommit: main, remoteHead: newHead }),
      bound_base_ref: "main",
      bound_base_sha: main,
      bound_patch_id: newPatch,
      repoDir,
      supervisor_review_id: gate.supervisor_review_id || "",
      supervisor_verdict: "APPROVE",
      raw_external_verdict: gate.raw_external_verdict,
      roadmap_item: gate.roadmap_item,
      stage_id: gate.stage_id,
      scope: gate.scope,
    });
    if (successor.status !== "APPROVED" || successor.approval_carried_from !== gate.gate_id) {
      return { kind: "REGATE", reason: "CARRY_REFUSED", old_gate_id: gate.gate_id };
    }
    console.log(
      `MERGE_QUEUE_CARRY pr=${gate.pr_number} approval_carried_from=${gate.gate_id} successor=${successor.gate_id} patch_id=${newPatch}`,
    );
    return { kind: "CARRIED", successor, new_head: newHead, patch_id: newPatch };
  } finally {
    git(repoDir, ["worktree", "remove", "--force", wt]);
  }
}
