/**
 * When a preserved APPROVED gate is rediscovered but main advanced past the
 * bound base: fail closed (STALE_BASE_ADVANCED), do NOT merge under the old
 * authority, and prepare the smallest reconciliation branch for a NEW
 * Supervisor + human-gate cycle.
 *
 * Does NOT remint the old gate. Does NOT re-approve the old gate.
 * Does NOT widen old approval onto a new integration base.
 */
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { DEV_ROOT } from "@/lib/rick-dev-orchestrator/persistence";
import { loadHumanGate, markGateStale } from "./gate-store";
import { persistWaitingTask } from "./waiting-tasks";
import { recomputeCompleteDiffSha256 } from "./remote-revalidate";
import type { DiscordHumanGate } from "./types";

export const STALE_BASE_ADVANCED = "STALE_BASE_ADVANCED" as const;

/**
 * APPROVED+unconsumed gate whose bound_head is already contained in origin/main
 * (superseding tip landed without consuming this gate). Fail closed: do NOT merge,
 * do NOT prepare reconcile branch, do NOT create a NEW human gate. Preserve bind
 * fields; flip status to STALE with this reason + durable receipt.
 * Alias class: APPROVED_HEAD_ALREADY_ON_MAIN_WITHOUT_CONSUME (restart-recovery).
 */
export const SUPERSEDED_WITHOUT_EXECUTION =
  "SUPERSEDED_WITHOUT_EXECUTION" as const;

export type StaleBaseClassifyResult =
  | {
      kind: "EXACT_BIND_STILL_VALID";
      bound_base_sha: string;
      live_base_sha: string;
      origin_main_sha: string;
    }
  | {
      kind: "STALE_BASE_ADVANCED";
      bound_base_sha: string;
      live_base_sha: string;
      origin_main_sha: string;
      pinned_is_ancestor_of_main: boolean;
    }
  | {
      kind: "BASE_DIVERGED_OR_UNRESOLVED";
      bound_base_sha: string;
      live_base_sha: string | null;
      origin_main_sha: string | null;
      detail: string;
    };

export type StaleBasePrepareResult = {
  ok: boolean;
  reason: string;
  old_gate_id: string;
  old_gate_status_after: string;
  old_head: string;
  old_complete: string;
  old_base: string;
  origin_main_sha: string;
  reconcile_branch: string | null;
  new_head: string | null;
  new_complete: string | null;
  new_base: string | null;
  receipt_path: string | null;
  next_action:
    | "SUPERVISOR_REVIEW_REQUIRED_FOR_RECONCILED_ARTIFACT"
    | "PREPARE_FAILED"
    | "NO_OP";
  walls: {
    oldApprovalAuthorityWidened: "NO";
    remintOldGate: "NO";
    reapproveOldGate: "NO";
    mergeUnderOldBind: "NO";
  };
};

function sh(
  cmd: string,
  args: string[],
  cwd: string,
): { code: number; stdout: string; stderr: string } {
  const r = spawnSync(cmd, args, { encoding: "utf8", cwd });
  return {
    code: r.status == null ? -1 : r.status,
    stdout: (r.stdout || "").trim(),
    stderr: (r.stderr || "").trim(),
  };
}

function isAncestor(repoDir: string, anc: string, desc: string): boolean {
  try {
    execFileSync(
      "git",
      ["-C", repoDir, "merge-base", "--is-ancestor", anc, desc],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    return true;
  } catch {
    return false;
  }
}

/** Fetch + resolve refs/remotes/origin/main (40-char lowercase) or null. */
export function resolveOriginMainSha(repoDir: string): string | null {
  sh("git", ["fetch", "origin", "main"], repoDir);
  const mainR = sh(
    "git",
    ["rev-parse", "refs/remotes/origin/main"],
    repoDir,
  );
  const originMain = mainR.stdout.toLowerCase();
  if (mainR.code !== 0 || !/^[0-9a-f]{40}$/.test(originMain)) return null;
  return originMain;
}

/**
 * True when bound_head equals or is an ancestor of origin/main tip
 * (work already landed via a superseding tip without consuming this gate).
 */
export function isBoundHeadContainedInOriginMain(opts: {
  repoDir: string;
  boundHead: string;
  originMainSha?: string | null;
}): { contained: boolean; origin_main_sha: string | null } {
  const head = (opts.boundHead || "").trim().toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(head)) {
    return { contained: false, origin_main_sha: null };
  }
  const originMain =
    (opts.originMainSha || "").trim().toLowerCase() ||
    resolveOriginMainSha(opts.repoDir);
  if (!originMain || !/^[0-9a-f]{40}$/.test(originMain)) {
    return { contained: false, origin_main_sha: null };
  }
  if (head === originMain) {
    return { contained: true, origin_main_sha: originMain };
  }
  return {
    contained: isAncestor(opts.repoDir, head, originMain),
    origin_main_sha: originMain,
  };
}

export type SupersededWithoutExecutionResult = {
  ok: true;
  reason: typeof SUPERSEDED_WITHOUT_EXECUTION;
  old_gate_id: string;
  old_gate_status_after: "STALE";
  stale_reason: typeof SUPERSEDED_WITHOUT_EXECUTION;
  /** Bound head from the historical APPROVED gate (never consumed). */
  old_head: string;
  /** Bound COMPLETE from the historical APPROVED gate. */
  old_complete: string;
  old_base: string;
  /** Parser-repair (or other superseding) tip that landed; must be ⊂ origin/main. */
  superseding_repair_head: string;
  /** Observed origin/main tip that contains the superseding repair. */
  observed_origin_main_sha: string;
  bound_head_contained_in_origin_main: true;
  superseding_repair_head_contained_in_origin_main: true;
  /** Must remain null — authorized action never executed. */
  consumed_at: null;
  gate_never_consumed: true;
  receipt_path: string;
  merge_attempted: false;
  reconcile_branch_prepared: false;
  new_human_gate_created: false;
  gate_file_preserved: true;
  remint_old_gate: "NO";
  reapprove_old_gate: "NO";
  next_action: "NO_OP";
};

function resolveSupersedingRepairHead(opts: {
  repoDir: string;
  originMainSha: string;
  supersedingRepairHead?: string | null;
}): string | null {
  const candidates = [
    opts.supersedingRepairHead,
    process.env.RICK_SUPERSEDING_REPAIR_HEAD,
    process.env.RICK_CANONICAL_COMMIT,
    process.env.RICK_INSTALLED_COMMIT,
  ];
  for (const c of candidates) {
    const h = String(c || "")
      .trim()
      .toLowerCase();
    if (/^[0-9a-f]{40}$/.test(h)) return h;
  }
  // Fallback: observed origin/main tip is the containing install tip.
  return opts.originMainSha.toLowerCase();
}

/**
 * Mark APPROVED gate SUPERSEDED_WITHOUT_EXECUTION + durable receipt.
 * Only valid when bound_head AND superseding repair HEAD are contained in
 * observed origin/main. Never sets consumed_at (action never executed).
 * Does not merge, remint, re-approve, or prepare reconcile/new gate.
 */
export async function markSupersededWithoutExecution(opts: {
  repoDir: string;
  gate: DiscordHumanGate;
  originMainSha: string;
  /** Exact superseding repair tip (e.g. parser-repair HEAD). */
  supersedingRepairHead?: string | null;
}): Promise<SupersededWithoutExecutionResult> {
  const gate = opts.gate;
  const originMain = opts.originMainSha.toLowerCase();
  const oldHead = (gate.bound_head || "").toLowerCase();
  const oldComplete = (gate.bound_diff_sha256 || "").toLowerCase();
  const oldBase = (gate.bound_base_sha || "").toLowerCase();

  if (!/^[0-9a-f]{40}$/.test(oldHead) || !/^[0-9a-f]{64}$/.test(oldComplete)) {
    throw new Error("SWE_GATE_BIND_INCOMPLETE");
  }
  if (!/^[0-9a-f]{40}$/.test(originMain)) {
    throw new Error("SWE_ORIGIN_MAIN_INVALID");
  }

  // Invariant: supersession only after historical head is on main.
  const headOnMain = isBoundHeadContainedInOriginMain({
    repoDir: opts.repoDir,
    boundHead: oldHead,
    originMainSha: originMain,
  });
  if (!headOnMain.contained) {
    throw new Error("SWE_OLD_HEAD_NOT_ON_ORIGIN_MAIN");
  }

  const superseding = resolveSupersedingRepairHead({
    repoDir: opts.repoDir,
    originMainSha: originMain,
    supersedingRepairHead: opts.supersedingRepairHead,
  });
  if (!superseding || !/^[0-9a-f]{40}$/.test(superseding)) {
    throw new Error("SWE_SUPERSEDING_REPAIR_HEAD_UNRESOLVED");
  }
  const repairOnMain = isBoundHeadContainedInOriginMain({
    repoDir: opts.repoDir,
    boundHead: superseding,
    originMainSha: originMain,
  });
  if (!repairOnMain.contained) {
    throw new Error("SWE_SUPERSEDING_REPAIR_HEAD_NOT_ON_ORIGIN_MAIN");
  }

  // Never consume — authorized action never executed.
  if (gate.consumed_at || gate.execution_receipt_id) {
    throw new Error("SWE_REFUSED_ALREADY_CONSUMED_OR_RECEIPTED");
  }

  const stale = await markGateStale(gate.gate_id, SUPERSEDED_WITHOUT_EXECUTION);
  if (stale.consumed_at) {
    throw new Error("SWE_REFUSED_CONSUMED_AT_SET");
  }
  if (stale.status !== "STALE") {
    throw new Error("SWE_STATUS_NOT_STALE");
  }

  const receiptDir = path.join(
    DEV_ROOT,
    "superseded-without-execution-receipts",
  );
  fs.mkdirSync(receiptDir, { recursive: true });
  const receiptId = `swe_${createHash("sha256")
    .update(
      `${gate.gate_id}|${oldHead}|${oldComplete}|${superseding}|${originMain}|${SUPERSEDED_WITHOUT_EXECUTION}`,
    )
    .digest("hex")
    .slice(0, 16)}`;
  const receiptPath = path.join(receiptDir, `${receiptId}.json`);

  const body: SupersededWithoutExecutionResult = {
    ok: true,
    reason: SUPERSEDED_WITHOUT_EXECUTION,
    old_gate_id: gate.gate_id,
    old_gate_status_after: "STALE",
    stale_reason: SUPERSEDED_WITHOUT_EXECUTION,
    old_head: oldHead,
    old_complete: oldComplete,
    old_base: oldBase,
    superseding_repair_head: superseding,
    observed_origin_main_sha: originMain,
    bound_head_contained_in_origin_main: true,
    superseding_repair_head_contained_in_origin_main: true,
    consumed_at: null,
    gate_never_consumed: true,
    receipt_path: receiptPath,
    merge_attempted: false,
    reconcile_branch_prepared: false,
    new_human_gate_created: false,
    gate_file_preserved: true,
    remint_old_gate: "NO",
    reapprove_old_gate: "NO",
    next_action: "NO_OP",
  };

  await writeAtomicJson(receiptPath, {
    schemaVersion: 1,
    kind: "superseded_without_execution_receipt_v1",
    execution_status: SUPERSEDED_WITHOUT_EXECUTION,
    ...body,
    // Explicit required binds (also present above) for audit greps
    old_gate_id_bind: gate.gate_id,
    old_head_bind: oldHead,
    old_complete_bind: oldComplete,
    superseding_repair_head_bind: superseding,
    observed_origin_main_containing_superseding_repair: originMain,
    created_at: new Date().toISOString(),
    walls: {
      oldApprovalAuthorityWidened: "NO",
      remintOldGate: "NO",
      reapproveOldGate: "NO",
      mergeUnderOldBind: "NO",
      prepareReconcileBranch: "NO",
      newHumanGate: "NO",
      markConsumed: "NO",
      hourlyUnattendedPolling: "OFF",
    },
  });

  return body;
}

/**
 * Classify whether the durable APPROVED bind is still exact vs base-advanced.
 * Uses origin/main + optional live PR baseSha from origin pr view.
 */
export function classifyApprovedGateBaseBind(opts: {
  repoDir: string;
  gate: DiscordHumanGate;
  livePrBaseSha?: string | null;
}): StaleBaseClassifyResult {
  const bound = (opts.gate.bound_base_sha || "").trim().toLowerCase();
  sh("git", ["fetch", "origin", "main"], opts.repoDir);
  const mainR = sh(
    "git",
    ["rev-parse", "refs/remotes/origin/main"],
    opts.repoDir,
  );
  const originMain = mainR.stdout.toLowerCase();
  if (mainR.code !== 0 || !/^[0-9a-f]{40}$/.test(originMain)) {
    return {
      kind: "BASE_DIVERGED_OR_UNRESOLVED",
      bound_base_sha: bound,
      live_base_sha: opts.livePrBaseSha || null,
      origin_main_sha: null,
      detail: "ORIGIN_MAIN_UNRESOLVED",
    };
  }

  const liveReported = (opts.livePrBaseSha || "").trim().toLowerCase();
  const live = liveReported || originMain;
  if (!/^[0-9a-f]{40}$/.test(bound)) {
    return {
      kind: "BASE_DIVERGED_OR_UNRESOLVED",
      bound_base_sha: bound,
      live_base_sha: liveReported || null,
      origin_main_sha: originMain,
      detail: "BOUND_BASE_MALFORMED",
    };
  }

  // Exact authority: bound base must still equal current origin/main tip.
  // Provider baseSha alone is insufficient if main advanced underneath.
  if (bound === originMain) {
    return {
      kind: "EXACT_BIND_STILL_VALID",
      bound_base_sha: bound,
      live_base_sha: live,
      origin_main_sha: originMain,
    };
  }

  // Bound base behind current main → stale advance (fail closed; no widen).
  if (isAncestor(opts.repoDir, bound, originMain)) {
    return {
      kind: "STALE_BASE_ADVANCED",
      bound_base_sha: bound,
      live_base_sha: live,
      origin_main_sha: originMain,
      pinned_is_ancestor_of_main: true,
    };
  }

  return {
    kind: "BASE_DIVERGED_OR_UNRESOLVED",
    bound_base_sha: bound,
    live_base_sha: liveReported || null,
    origin_main_sha: originMain,
    detail: `bound=${bound} live=${live} main=${originMain}`,
  };
}

/**
 * Mark old APPROVED gate STALE_BASE_ADVANCED and prepare a reconciled branch
 * against current origin/main. New HEAD/COMPLETE require new Supervisor + gate.
 */
export async function markStaleAndPrepareBaseReconciliation(opts: {
  repoDir: string;
  gate: DiscordHumanGate;
  originMainSha: string;
}): Promise<StaleBasePrepareResult> {
  const gate = opts.gate;
  const walls = {
    oldApprovalAuthorityWidened: "NO" as const,
    remintOldGate: "NO" as const,
    reapproveOldGate: "NO" as const,
    mergeUnderOldBind: "NO" as const,
  };

  const stale = await markGateStale(gate.gate_id, STALE_BASE_ADVANCED);
  const oldHead = (gate.bound_head || "").toLowerCase();
  const oldComplete = (gate.bound_diff_sha256 || "").toLowerCase();
  const oldBase = (gate.bound_base_sha || "").toLowerCase();
  const pr = gate.pr_number;
  const sourceBranch = gate.branch || `cursor/reconcile-pr${pr}-4b54`;
  const reconcileBranch = sourceBranch.endsWith("-reconcile-4b54")
    ? sourceBranch
    : sourceBranch.replace(/-4b54$/, "") + "-reconcile-4b54";

  const receiptDir = path.join(DEV_ROOT, "stale-base-reconciliation-receipts");
  fs.mkdirSync(receiptDir, { recursive: true });

  const fail = async (
    reason: string,
    extra: Partial<StaleBasePrepareResult> = {},
  ): Promise<StaleBasePrepareResult> => {
    const receiptId = `sbr_${createHash("sha256")
      .update(`${gate.gate_id}|${opts.originMainSha}|fail|${Date.now()}`)
      .digest("hex")
      .slice(0, 16)}`;
    const receiptPath = path.join(receiptDir, `${receiptId}.json`);
    const body: StaleBasePrepareResult = {
      ok: false,
      reason,
      old_gate_id: gate.gate_id,
      old_gate_status_after: stale.status,
      old_head: oldHead,
      old_complete: oldComplete,
      old_base: oldBase,
      origin_main_sha: opts.originMainSha,
      reconcile_branch: null,
      new_head: null,
      new_complete: null,
      new_base: null,
      receipt_path: receiptPath,
      next_action: "PREPARE_FAILED",
      walls,
      ...extra,
    };
    await writeAtomicJson(receiptPath, {
      schemaVersion: 1,
      kind: "stale_base_reconciliation_receipt_v1",
      ...body,
      created_at: new Date().toISOString(),
    });
    return body;
  };

  if (!pr || !oldHead || !/^[0-9a-f]{40}$/.test(oldHead)) {
    return fail("GATE_MISSING_PR_OR_HEAD");
  }

  // Prepare on a NEW branch tip — never force-push the originally approved tip.
  const wt = path.join(
    "/tmp",
    `rick-stale-base-${pr}-${oldHead.slice(0, 8)}-${Date.now().toString(36)}`,
  );
  sh("rm", ["-rf", wt], opts.repoDir);
  const add = sh(
    "git",
    ["worktree", "add", "--detach", wt, oldHead],
    opts.repoDir,
  );
  if (add.code !== 0) {
    return fail(`WORKTREE_ADD_FAILED ${add.stderr || add.stdout}`);
  }

  try {
    // Prefer rebase onto origin/main for linear reconciliation.
    const rebase = sh(
      "git",
      ["-C", wt, "rebase", opts.originMainSha],
      opts.repoDir,
    );
    if (rebase.code !== 0) {
      sh("git", ["-C", wt, "rebase", "--abort"], opts.repoDir);
      // Fallback: merge origin/main (no force rewrite of history on source tip)
      const merge = sh(
        "git",
        [
          "-C",
          wt,
          "merge",
          "--no-ff",
          opts.originMainSha,
          "-m",
          `Reconcile PR #${pr} onto advanced main after ${STALE_BASE_ADVANCED}`,
        ],
        opts.repoDir,
      );
      if (merge.code !== 0) {
        return fail(
          `REBASE_AND_MERGE_FAILED rebase=${rebase.stderr || rebase.stdout} merge=${merge.stderr || merge.stdout}`,
        );
      }
    }

    const newHead = sh("git", ["-C", wt, "rev-parse", "HEAD"], opts.repoDir)
      .stdout.toLowerCase();
    if (!/^[0-9a-f]{40}$/.test(newHead)) {
      return fail("NEW_HEAD_UNRESOLVED");
    }

    // Push NEW reconcile branch (no force on original approved tip)
    const push = sh(
      "git",
      ["-C", wt, "push", "-u", "origin", `HEAD:refs/heads/${reconcileBranch}`],
      opts.repoDir,
    );
    if (push.code !== 0) {
      return fail(`PUSH_RECONCILE_BRANCH_FAILED ${push.stderr || push.stdout}`);
    }

    let newComplete: string;
    try {
      newComplete = recomputeCompleteDiffSha256({
        repoDir: opts.repoDir,
        baseCommit: opts.originMainSha,
        remoteHead: newHead,
      });
    } catch (e) {
      return fail(
        `NEW_COMPLETE_FAILED ${e instanceof Error ? e.message : String(e)}`,
      );
    }

    const headChanged = newHead !== oldHead;
    const completeChanged = newComplete !== oldComplete;
    // Any head/complete change invalidates old Supervisor + human approval.
    const receiptId = `sbr_${createHash("sha256")
      .update(`${gate.gate_id}|${newHead}|${newComplete}`)
      .digest("hex")
      .slice(0, 16)}`;
    const receiptPath = path.join(receiptDir, `${receiptId}.json`);

    await persistWaitingTask({
      task_id: `stale_base_reconcile_pr${pr}_${receiptId}`,
      stage_id: gate.stage_id || "stale-base-reconciliation",
      run_id: gate.run_id || receiptId,
      kind: "WAITING_HUMAN",
      // Old gate must not authorize. Placeholder until NEW gate after Supervisor.
      reason: `${STALE_BASE_ADVANCED}|OLD_GATE=${gate.gate_id}|NEW_BRANCH=${reconcileBranch}|SUPERVISOR_THEN_NEW_GATE|OLD_GATE_MUST_NOT_AUTHORIZE`,
      gate_id: `pending_new_gate_after_supervisor_${receiptId}`,
    });

    const body: StaleBasePrepareResult = {
      ok: true,
      reason: STALE_BASE_ADVANCED,
      old_gate_id: gate.gate_id,
      old_gate_status_after: stale.status,
      old_head: oldHead,
      old_complete: oldComplete,
      old_base: oldBase,
      origin_main_sha: opts.originMainSha,
      reconcile_branch: reconcileBranch,
      new_head: newHead,
      new_complete: newComplete,
      new_base: opts.originMainSha,
      receipt_path: receiptPath,
      next_action: "SUPERVISOR_REVIEW_REQUIRED_FOR_RECONCILED_ARTIFACT",
      walls,
    };

    await writeAtomicJson(receiptPath, {
      schemaVersion: 1,
      kind: "stale_base_reconciliation_receipt_v1",
      ...body,
      head_changed: headChanged,
      complete_changed: completeChanged,
      old_supervisor_invalid: headChanged || completeChanged || true,
      old_human_approval_invalid_for_changed_work: true,
      remint_old_gate: false,
      reapprove_old_gate: false,
      pr_number: pr,
      created_at: new Date().toISOString(),
      next_exact_action:
        "Freeze COMPLETE on reconciled branch → Supervisor → mint NEW human gate (do not remint old gate)",
    });

    return body;
  } finally {
    sh("git", ["worktree", "remove", "--force", wt], opts.repoDir);
  }
}

/** Fetch live PR baseSha when Origin CLI available. */
export function fetchLivePrBaseSha(
  repoDir: string,
  prNumber: number,
): string | null {
  const view = sh(
    "origin",
    ["pr", "view", String(prNumber), "--json", "baseSha,headSha,status"],
    repoDir,
  );
  if (view.code !== 0) return null;
  try {
    const j = JSON.parse(view.stdout) as { baseSha?: string };
    const b = (j.baseSha || "").toLowerCase();
    return /^[0-9a-f]{40}$/.test(b) ? b : null;
  } catch {
    return null;
  }
}

export async function loadGateOrThrow(gateId: string): Promise<DiscordHumanGate> {
  const g = await loadHumanGate(gateId);
  if (!g) throw new Error("GATE_NOT_FOUND");
  return g;
}
