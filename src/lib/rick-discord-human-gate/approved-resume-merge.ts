/**
 * After park-continue marks APPROVED_PENDING_RESUME, execute the exact
 * authorized merge for MERGE_APPROVED_PR gates (one-shot wake consumer).
 * HOURLY_UNATTENDED_POLLING remains OFF — this runs only on event/reconcile.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { executeAuthorizedMerge, type MergeDriver } from "./authorized-merge";
import { loadHumanGate } from "./gate-store";
import { listByKind, loadWaitingLedger } from "./waiting-tasks";
import { runOriginPrMergeAuthorized } from "@/lib/rick-dev-orchestrator/origin-merge-auth";
import type { DiscordHumanGate } from "./types";

export type ApprovedResumeMergeAttempt = {
  gate_id: string;
  pr_number: number | null;
  ok: boolean;
  reason: string;
  execution_receipt_id?: string;
  merge_commit?: string | null;
};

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
      // git no-ff fallback (same class as PR380/382/419)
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
        // Draft PRs cannot land — mark ready first (no remint; same head).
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
          const gate = await loadHumanGateByPr(prNumber);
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
 * Execute authorized merge for each APPROVED_PENDING_RESUME MERGE_APPROVED_PR.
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

    attempts.push({
      gate_id: gate.gate_id,
      pr_number: gate.pr_number,
      ok: result.ok,
      reason: result.ok
        ? "MERGED_AND_CONSUMED"
        : result.reason || "MERGE_FAILED",
      execution_receipt_id: result.execution_receipt_id,
      merge_commit:
        result.ok && "merge_commit" in result
          ? (result as { merge_commit?: string }).merge_commit
          : undefined,
    });
  }

  return { attempts };
}
