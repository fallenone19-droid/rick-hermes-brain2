/**
 * After park-continue marks APPROVED_PENDING_RESUME, process each gate:
 * - bound_head already on origin/main → SUPERSEDED_WITHOUT_EXECUTION (no merge/reconcile/new gate)
 * - cloud land host / missing local merge creds → skip local merge; leave APPROVED for cloud-land wait
 * - exact bind still valid + local land allowed → authorized merge (one-shot wake consumer)
 * - base advanced → STALE_BASE_ADVANCED (fail closed) + prepare reconciliation
 * - other bind failure → do not merge; do not widen authority
 *
 * HOURLY_UNATTENDED_POLLING remains OFF — event/reconcile only.
 * Lands are cloud-owned by default (RICK_CLOUD_LAND_AUTO_SYNC_WAIT ≠ 0).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { executeAuthorizedMerge, type MergeDriver } from "./authorized-merge";
import { loadHumanGate } from "./gate-store";
import {
  clearWaitingTask,
  listByKind,
  loadWaitingLedger,
} from "./waiting-tasks";
import { runOriginPrMergeAuthorized } from "@/lib/rick-dev-orchestrator/origin-merge-auth";
import {
  classifyApprovedGateBaseBind,
  fetchLivePrBaseSha,
  isBoundHeadContainedInOriginMain,
  markStaleAndPrepareBaseReconciliation,
  markSupersededWithoutExecution,
  STALE_BASE_ADVANCED,
  SUPERSEDED_WITHOUT_EXECUTION,
} from "./stale-base-reconciliation";
import type { DiscordHumanGate } from "./types";

/** Local wake deferred merge to cloud land host. */
export const CLOUD_LAND_HOST_SKIP_LOCAL_MERGE =
  "CLOUD_LAND_HOST_SKIP_LOCAL_MERGE" as const;
/** Local merge creds (CURSOR_API_KEY) unavailable — do not attempt. */
export const LOCAL_MERGE_CREDS_UNAVAILABLE =
  "LOCAL_MERGE_CREDS_UNAVAILABLE" as const;

export type ApprovedResumeMergeAttempt = {
  gate_id: string;
  pr_number: number | null;
  ok: boolean;
  reason: string;
  execution_receipt_id?: string;
  merge_commit?: string | null;
  stale_base?: boolean;
  superseded_without_execution?: boolean;
  /** Local merge skipped; gate left APPROVED for cloud-land wait. */
  cloud_land_deferred?: boolean;
  reconcile_branch?: string | null;
  new_head?: string | null;
  new_complete?: string | null;
  receipt_path?: string | null;
};

/**
 * Decide whether Windows/local wake must skip executeAuthorizedMerge.
 * Cloud-owned land (default) or missing CURSOR_API_KEY → skip; leave APPROVED.
 */
export function shouldSkipLocalApprovedResumeMerge(
  env: NodeJS.ProcessEnv = process.env,
): { skip: boolean; reason: string } {
  const host = String(env.RICK_LAND_HOST || "").trim().toLowerCase();
  if (host === "cloud") {
    return { skip: true, reason: CLOUD_LAND_HOST_SKIP_LOCAL_MERGE };
  }
  // Default land path: cloud-land auto-sync wait (enabled unless explicitly "0").
  if (host !== "local" && env.RICK_CLOUD_LAND_AUTO_SYNC_WAIT !== "0") {
    return { skip: true, reason: CLOUD_LAND_HOST_SKIP_LOCAL_MERGE };
  }
  if (!String(env.CURSOR_API_KEY || "").trim()) {
    return { skip: true, reason: LOCAL_MERGE_CREDS_UNAVAILABLE };
  }
  return { skip: false, reason: "LOCAL_MERGE_ALLOWED" };
}

function sh(
  cmd: string,
  args: string[],
  cwd: string,
): { code: number; stdout: string; stderr: string } {
  const r = spawnSync(cmd, args, { encoding: "utf8", cwd });
  return {
    code: r.status == null ? -1 : r.status,
    stdout: r.stdout || "",
    stderr: r.stderr || "",
  };
}

/** Origin CLI first; on hosted-VM / unscoped token → git merge --no-ff + push. */
export function createWakeConsumerMergeDriver(repoDir: string): MergeDriver {
  return {
    async mergePr({ prNumber, expectedHead }) {
      const cli = runOriginPrMergeAuthorized({ prId: String(prNumber) });
      if (cli.ok && cli.merged) {
        return {
          result: "SUCCESS",
          mergeCommit: cli.mergeCommit,
          detail: `${cli.reasonCode}: ${cli.detail}`,
        };
      }
      try {
        sh("git", ["fetch", "origin", "main"], repoDir);
        const view = sh(
          "origin",
          ["pr", "view", String(prNumber), "--json", "headSha,status,baseSha"],
          repoDir,
        );
        if (view.code !== 0) {
          return {
            result: "FAILED",
            detail: `PR_VIEW_FAILED ${view.stderr || view.stdout}`,
          };
        }
        const j = JSON.parse(view.stdout) as {
          headSha?: string;
          status?: string;
          baseSha?: string;
        };
        if ((j.headSha || "").toLowerCase() !== expectedHead.toLowerCase()) {
          return {
            result: "FAILED",
            detail: `HEAD_MISMATCH remote=${j.headSha} expected=${expectedHead}`,
          };
        }
        if (j.status === "merged") {
          return {
            result: "SUCCESS",
            mergeCommit: null,
            detail: "ALREADY_MERGED",
          };
        }
        if (j.status === "draft" || String(j.status).toLowerCase() === "draft") {
          const ready = sh(
            "origin",
            ["pr", "ready", String(prNumber)],
            repoDir,
          );
          if (ready.code !== 0) {
            return {
              result: "FAILED",
              detail: `PR_READY_FAILED ${ready.stderr || ready.stdout}`,
            };
          }
        }
        const gate = await loadHumanGateByPr(prNumber);
        // Exact base still required — driver must not land if caller skipped classify.
        if (
          gate?.bound_base_sha &&
          j.baseSha &&
          gate.bound_base_sha.toLowerCase() !== j.baseSha.toLowerCase()
        ) {
          return {
            result: "FAILED",
            detail: `${STALE_BASE_ADVANCED}:bound=${gate.bound_base_sha} live=${j.baseSha}`,
          };
        }
        const wt = `/tmp/rick-wake-merge-${prNumber}-${expectedHead.slice(0, 8)}`;
        sh("rm", ["-rf", wt], repoDir);
        const add = sh(
          "git",
          ["worktree", "add", "--detach", wt, "origin/main"],
          repoDir,
        );
        if (add.code !== 0) {
          return {
            result: "FAILED",
            detail: `WORKTREE_ADD_FAILED ${add.stderr}`,
          };
        }
        try {
          const complete = gate?.bound_diff_sha256 || "unknown";
          const msg = `Merge pull request #${prNumber} exact bind ${expectedHead} ${complete}`;
          const merge = sh(
            "git",
            ["-C", wt, "merge", "--no-ff", expectedHead, "-m", msg],
            repoDir,
          );
          if (merge.code !== 0) {
            return {
              result: "FAILED",
              detail: `GIT_MERGE_FAILED ${merge.stderr || merge.stdout}`,
            };
          }
          const mergeCommit = sh(
            "git",
            ["-C", wt, "rev-parse", "HEAD"],
            repoDir,
          ).stdout.trim();
          const push = sh(
            "git",
            ["-C", wt, "push", "origin", "HEAD:refs/heads/main"],
            repoDir,
          );
          if (push.code !== 0) {
            return {
              result: "FAILED",
              detail: `GIT_PUSH_FAILED ${push.stderr || push.stdout}`,
            };
          }
          sh("git", ["fetch", "origin", "main"], repoDir);
          return {
            result: "SUCCESS",
            mergeCommit,
            detail: `GIT_NOFF_PUSH_FALLBACK mergeCommit=${mergeCommit}`,
          };
        } finally {
          sh("git", ["worktree", "remove", "--force", wt], repoDir);
        }
      } catch (e) {
        return {
          result: "FAILED",
          detail: e instanceof Error ? e.message : String(e),
        };
      }
    },
    async verifyOriginMainContains({ approvedHead }) {
      execFileSync("git", ["fetch", "origin", "main"], {
        cwd: repoDir,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      const originMainSha = execFileSync(
        "git",
        ["rev-parse", "refs/remotes/origin/main"],
        { cwd: repoDir, encoding: "utf8" },
      )
        .trim()
        .toLowerCase();
      let contained = false;
      try {
        execFileSync(
          "git",
          [
            "merge-base",
            "--is-ancestor",
            approvedHead,
            "refs/remotes/origin/main",
          ],
          { cwd: repoDir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
        );
        contained = true;
      } catch {
        contained = false;
      }
      return { originMainSha, contained, prMerged: null };
    },
  };
}

async function loadHumanGateByPr(
  prNumber: number,
): Promise<DiscordHumanGate | null> {
  const { listApprovedUnconsumedGates } = await import("./gate-store");
  const rows = await listApprovedUnconsumedGates();
  return rows.find((r) => r.gate.pr_number === prNumber)?.gate || null;
}

/**
 * Process APPROVED_PENDING_RESUME rows: exact-bind merge OR stale-base prepare.
 */
export async function executeApprovedResumeMerges(opts: {
  repoDir: string;
}): Promise<{ attempts: ApprovedResumeMergeAttempt[] }> {
  const ledger = await loadWaitingLedger();
  const resumes = listByKind(ledger, "APPROVED_PENDING_RESUME");
  const driver = createWakeConsumerMergeDriver(opts.repoDir);
  const attempts: ApprovedResumeMergeAttempt[] = [];

  for (const row of resumes) {
    if (!row.gate_id) {
      attempts.push({
        gate_id: "",
        pr_number: null,
        ok: false,
        reason: "MISSING_GATE_ID",
      });
      continue;
    }
    const gate = await loadHumanGate(row.gate_id);
    if (!gate) {
      attempts.push({
        gate_id: row.gate_id,
        pr_number: null,
        ok: false,
        reason: "GATE_NOT_FOUND",
      });
      continue;
    }
    if (gate.status !== "APPROVED") {
      // Stale/consumed/denied resume rows are cleared by clearStaleApprovedPendingResume;
      // still refuse merge here fail-closed.
      if (row.task_id) {
        try {
          await clearWaitingTask(row.task_id);
        } catch {
          /* non-fatal */
        }
      }
      attempts.push({
        gate_id: gate.gate_id,
        pr_number: gate.pr_number,
        ok: false,
        reason: `GATE_STATUS_${gate.status}`,
      });
      continue;
    }
    if (gate.requested_action !== "MERGE_APPROVED_PR") {
      attempts.push({
        gate_id: gate.gate_id,
        pr_number: gate.pr_number,
        ok: false,
        reason: "NOT_MERGE_ACTION",
      });
      continue;
    }
    if (!gate.bound_head || !gate.bound_diff_sha256 || !gate.bound_base_sha) {
      attempts.push({
        gate_id: gate.gate_id,
        pr_number: gate.pr_number,
        ok: false,
        reason: "GATE_BIND_INCOMPLETE",
      });
      continue;
    }

    // Superseding tip already contains bound_head → do NOT merge / reconcile / remint.
    const headOnMain = isBoundHeadContainedInOriginMain({
      repoDir: opts.repoDir,
      boundHead: gate.bound_head,
    });
    if (headOnMain.contained && headOnMain.origin_main_sha) {
      const swe = await markSupersededWithoutExecution({
        repoDir: opts.repoDir,
        gate,
        originMainSha: headOnMain.origin_main_sha,
        // Prefer explicit superseding repair tip when installed/wake stamped it.
        supersedingRepairHead:
          process.env.RICK_SUPERSEDING_REPAIR_HEAD ||
          process.env.RICK_CANONICAL_COMMIT ||
          process.env.RICK_INSTALLED_COMMIT ||
          headOnMain.origin_main_sha,
      });
      if (row.task_id) {
        await clearWaitingTask(row.task_id);
      }
      // Cloud already landed bound_head — queue Windows auto-sync (install only).
      try {
        const { enqueuePostApproveAutoSync } = await import(
          "./post-approve-auto-sync"
        );
        await enqueuePostApproveAutoSync({
          gate_id: gate.gate_id,
          pr_number: gate.pr_number,
          merge_commit: headOnMain.origin_main_sha,
          bound_head: gate.bound_head,
          execution_receipt_id: null,
        });
        console.log(
          `POST_APPROVE_AUTO_SYNC_QUEUED=YES gate_id=${gate.gate_id} merge_commit=${headOnMain.origin_main_sha} path=SUPERSEDED_WITHOUT_EXECUTION`,
        );
      } catch (e) {
        console.log(
          `POST_APPROVE_AUTO_SYNC_QUEUED=NO reason=${e instanceof Error ? e.message : String(e)}`,
        );
      }
      attempts.push({
        gate_id: gate.gate_id,
        pr_number: gate.pr_number,
        ok: false,
        reason: SUPERSEDED_WITHOUT_EXECUTION,
        superseded_without_execution: true,
        stale_base: false,
        reconcile_branch: null,
        new_head: null,
        new_complete: null,
        receipt_path: swe.receipt_path,
      });
      continue;
    }

    // Cloud-owned land (default) or missing local merge creds → do NOT attempt
    // local merge (and do not STALE-base-classify for a local land). Leave gate
    // APPROVED; park-continue continues to cloud-land wait → auto-sync.
    const localSkip = shouldSkipLocalApprovedResumeMerge();
    if (localSkip.skip) {
      console.log(
        `LOCAL_MERGE_SKIPPED=YES reason=${localSkip.reason} gate_id=${gate.gate_id} pr=${gate.pr_number} gate_status=APPROVED`,
      );
      attempts.push({
        gate_id: gate.gate_id,
        pr_number: gate.pr_number,
        ok: false,
        reason: localSkip.reason,
        cloud_land_deferred: true,
        stale_base: false,
      });
      continue;
    }

    const liveBase =
      gate.pr_number != null
        ? fetchLivePrBaseSha(opts.repoDir, gate.pr_number)
        : null;
    const cls = classifyApprovedGateBaseBind({
      repoDir: opts.repoDir,
      gate,
      livePrBaseSha: liveBase,
    });

    if (cls.kind === "STALE_BASE_ADVANCED") {
      const prep = await markStaleAndPrepareBaseReconciliation({
        repoDir: opts.repoDir,
        gate,
        originMainSha: cls.origin_main_sha,
      });
      attempts.push({
        gate_id: gate.gate_id,
        pr_number: gate.pr_number,
        ok: false,
        reason: STALE_BASE_ADVANCED,
        stale_base: true,
        reconcile_branch: prep.reconcile_branch,
        new_head: prep.new_head,
        new_complete: prep.new_complete,
        receipt_path: prep.receipt_path,
      });
      continue;
    }

    if (cls.kind !== "EXACT_BIND_STILL_VALID") {
      attempts.push({
        gate_id: gate.gate_id,
        pr_number: gate.pr_number,
        ok: false,
        reason: `BASE_BIND_${cls.kind}`,
        stale_base: false,
      });
      continue;
    }

    // Exact bind still valid under original authority contract → merge.
    const result = await executeAuthorizedMerge({
      gate_id: gate.gate_id,
      repoDir: opts.repoDir,
      pinnedAuthoritativeBaseSha: gate.bound_base_sha,
      current: {
        currentPr: gate.pr_number!,
        currentRemoteHead: gate.bound_head,
        currentDiffSha256: gate.bound_diff_sha256,
        supervisorApprovedHead: gate.bound_head,
        supervisorApprovedDiffSha256: gate.bound_diff_sha256,
        supervisorVerdict: "APPROVE",
        requiredTestsPass: true,
        branchChangedAfterApproval: false,
        currentPrBaseRef: gate.bound_base_ref || "main",
        pinnedPrBaseRef: gate.bound_base_ref || "main",
        currentPrBaseSha: gate.bound_base_sha,
        pinnedPrBaseSha: gate.bound_base_sha,
      },
      driver,
    });

    const mergeCommit =
      result.ok && "merge_commit" in result
        ? (result as { merge_commit?: string }).merge_commit
        : undefined;
    // MERGE_FAILED must never STALE — if a failed attempt left status STALE
    // (legacy path), that is a bug; surface reason but do not widen authority.
    attempts.push({
      gate_id: gate.gate_id,
      pr_number: gate.pr_number,
      ok: result.ok,
      reason: result.ok
        ? "MERGED_AND_CONSUMED"
        : result.reason || "MERGE_FAILED",
      execution_receipt_id: result.execution_receipt_id,
      merge_commit: mergeCommit,
    });

    // Queue Windows post-approve auto-sync so Michael never pastes a post-land block.
    // Wake-once (Windows) drains this receipt after MERGED_AND_CONSUMED.
    if (result.ok) {
      try {
        const { enqueuePostApproveAutoSync } = await import(
          "./post-approve-auto-sync"
        );
        await enqueuePostApproveAutoSync({
          gate_id: gate.gate_id,
          pr_number: gate.pr_number,
          merge_commit: mergeCommit ?? null,
          bound_head: gate.bound_head,
          execution_receipt_id: result.execution_receipt_id ?? null,
        });
        console.log(
          `POST_APPROVE_AUTO_SYNC_QUEUED=YES gate_id=${gate.gate_id} merge_commit=${mergeCommit || "null"}`,
        );
      } catch (e) {
        console.log(
          `POST_APPROVE_AUTO_SYNC_QUEUED=NO reason=${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
  }

  return { attempts };
}
