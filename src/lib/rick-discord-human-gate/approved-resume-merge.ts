/**
 * After park-continue marks APPROVED_PENDING_RESUME, process each gate:
 * - bound_head already on origin/main → SUPERSEDED_WITHOUT_EXECUTION (no merge/reconcile/new gate)
 * - hosted cloud agent → skip local merge (agent prepares PRs/gates only)
 * - opt-in RICK_CLOUD_LAND_AUTO_SYNC_WAIT=1 → skip; leave APPROVED for cloud-land wait
 * - PC land (default): fresh revalidate → `origin pr merge` via Michael's Origin login
 * - base advanced → STALE_BASE_ADVANCED (fail closed) + prepare reconciliation
 * - merge failure → leave APPROVED (never STALE) + Control Center report
 *
 * HOURLY_UNATTENDED_POLLING remains OFF — event/reconcile only.
 * Default land host = PC (`origin pr merge`). No git merge / no git push to main
 * unless RICK_ALLOW_OWNER_BOOTSTRAP_GIT_PUSH_MAIN=1 (break-glass only).
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { executeAuthorizedMerge, type MergeDriver } from "./authorized-merge";
import { mergeAuthorizedByMichael, carryApprovalAfterBaseMove } from "./carry-approval";
import { loadHumanGate } from "./gate-store";
import {
  clearWaitingTask,
  listByKind,
  loadWaitingLedger,
} from "./waiting-tasks";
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
import {
  DEFAULT_ORIGIN_BIN,
  ensurePrPublished,
  resolveOriginBin,
  runOrigin,
} from "./origin-bin";

/** Hosted cloud agent must not land — PC owns `origin pr merge`. */
export const CLOUD_LAND_HOST_SKIP_LOCAL_MERGE =
  "CLOUD_LAND_HOST_SKIP_LOCAL_MERGE" as const;
/** @deprecated Prefer PC Origin login; kept for smoke compatibility. */
export const LOCAL_MERGE_CREDS_UNAVAILABLE =
  "LOCAL_MERGE_CREDS_UNAVAILABLE" as const;
/** OWNER_BOOTSTRAP git push to main is disabled (fail-closed). */
export const OWNER_BOOTSTRAP_GIT_PUSH_FORBIDDEN =
  "OWNER_BOOTSTRAP_GIT_PUSH_FORBIDDEN" as const;

export const PC_MERGE_CC_REPORT_SCHEMA =
  "rick_pc_origin_pr_merge_cc_report_v1" as const;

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
 * Decide whether wake must skip executeAuthorizedMerge.
 * Default = PC land via `origin pr merge` (Michael's Origin login).
 * Skip only on hosted cloud agent or explicit cloud-land wait opt-in.
 */
export function shouldSkipLocalApprovedResumeMerge(
  env: NodeJS.ProcessEnv = process.env,
): { skip: boolean; reason: string } {
  const host = String(env.RICK_LAND_HOST || "").trim().toLowerCase();
  if (host === "cloud") {
    return { skip: true, reason: CLOUD_LAND_HOST_SKIP_LOCAL_MERGE };
  }
  if (String(env.CURSOR_AGENT || "").trim() === "1") {
    return { skip: true, reason: CLOUD_LAND_HOST_SKIP_LOCAL_MERGE };
  }
  // Opt-in cloud-land wait (legacy). Default unset/0 = PC merge.
  if (env.RICK_CLOUD_LAND_AUTO_SYNC_WAIT === "1") {
    return { skip: true, reason: CLOUD_LAND_HOST_SKIP_LOCAL_MERGE };
  }
  return { skip: false, reason: "PC_ORIGIN_PR_MERGE_ALLOWED" };
}

function ownerBootstrapGitPushAllowed(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env.RICK_ALLOW_OWNER_BOOTSTRAP_GIT_PUSH_MAIN === "1";
}

function pcMergeReportDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.RICK_PC_MERGE_CC_DIR) return path.resolve(env.RICK_PC_MERGE_CC_DIR);
  const hermes =
    env.HERMES_HOME ||
    (env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "hermes") : null);
  if (hermes) return path.join(hermes, "rick-pc-merge-reports");
  return path.join(process.cwd(), ".hermes", "development", "pc-merge-reports");
}

/** Durable Control Center report for PC merge / revalidation outcomes. */
export async function writePcMergeControlCenterReport(opts: {
  gate_id: string | null;
  pr_number: number | null;
  reason: string;
  detail?: string;
  origin_exit_code?: number | null;
  origin_stderr?: string | null;
  origin_stdout?: string | null;
  origin_bin?: string | null;
  origin_bin_method?: string | null;
  /** Actual gate status after the attempt (APPROVED | STALE | …). */
  gate_status?: string | null;
  /** True only when the gate was marked STALE. */
  gate_marked_stale?: boolean;
  merge_attempted?: boolean;
  revalidation?: "MATCH" | "MISMATCH" | "UNAVAILABLE" | null;
}): Promise<string> {
  const dir = pcMergeReportDir();
  await fs.mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const id = opts.gate_id || "no_gate";
  const file = path.join(dir, `pc_merge_report_${id}_${stamp}.json`);
  const latest = path.join(dir, "LATEST_REPORT.json");
  const status = String(opts.gate_status || "").toUpperCase();
  const markedStale =
    opts.gate_marked_stale === true || status === "STALE";
  let outcome:
    | "MERGE_FAILED_GATE_STAYS_APPROVED"
    | "REVALIDATION_UNAVAILABLE_GATE_STAYS_APPROVED"
    | "GATE_MARKED_STALE"
    | "PC_MERGE_REPORT";
  if (markedStale) {
    outcome = "GATE_MARKED_STALE";
  } else if (opts.revalidation === "UNAVAILABLE") {
    outcome = "REVALIDATION_UNAVAILABLE_GATE_STAYS_APPROVED";
  } else if (status === "APPROVED" || !status) {
    outcome = "MERGE_FAILED_GATE_STAYS_APPROVED";
  } else {
    outcome = "PC_MERGE_REPORT";
  }
  const body = {
    schemaVersion: 1,
    kind: PC_MERGE_CC_REPORT_SCHEMA,
    gate_id: opts.gate_id,
    pr_number: opts.pr_number,
    reason: opts.reason,
    detail: opts.detail || null,
    gate_status: status || null,
    merge_attempted: opts.merge_attempted ?? null,
    revalidation: opts.revalidation ?? null,
    origin_exit_code:
      opts.origin_exit_code === undefined ? null : opts.origin_exit_code,
    origin_stderr: (opts.origin_stderr || "").slice(0, 4000) || null,
    origin_stdout: (opts.origin_stdout || "").slice(0, 4000) || null,
    origin_bin: opts.origin_bin || null,
    origin_bin_method: opts.origin_bin_method || null,
    outcome,
    reported_at: new Date().toISOString(),
    walls: {
      mergeAuthorized: "NO" as const,
      gateMarkedStale: markedStale ? ("YES" as const) : ("NO" as const),
      ownerBootstrapGitPush: "FORBIDDEN" as const,
      hourlyUnattendedPolling: "OFF" as const,
    },
  };
  await writeAtomicJson(file, body);
  await writeAtomicJson(latest, body);
  console.log(
    `CONTROL_CENTER_REPORT=pc_origin_pr_merge_failed path=${file} origin_exit_code=${body.origin_exit_code}`,
  );
  return file;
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

/**
 * PC land driver: ambient `origin pr merge` (Michael's `origin auth login`).
 * Resolves origin via RICK_ORIGIN_BIN / default /home/omni/.local/bin/origin
 * (non-login bash PATH often lacks it). Publishes drafts before merge.
 * No plain git merge / no git push to main unless break-glass env is set.
 */
export function createWakeConsumerMergeDriver(repoDir: string): MergeDriver {
  return {
    async mergePr({ prNumber, expectedHead }) {
      try {
        const originRes = resolveOriginBin();
        console.log(
          `ORIGIN_BIN=${originRes.bin} method=${originRes.method} exists=${originRes.exists ? "YES" : "NO"}`,
        );
        if (!originRes.exists) {
          return {
            result: "FAILED",
            detail: `ORIGIN_BIN_MISSING bin=${originRes.bin} default=${DEFAULT_ORIGIN_BIN}`,
          };
        }
        sh("git", ["fetch", "origin", "main"], repoDir);
        // status only for draft detection — never request isDraft (PC Origin
        // CLI: "Unknown JSON field(s): isDraft"). Draft value is status="draft".
        const view = runOrigin(
          [
            "pr",
            "view",
            String(prNumber),
            "--json",
            "headSha,status,baseSha",
          ],
          { cwd: repoDir },
        );
        if (view.code !== 0) {
          return {
            result: "FAILED",
            detail: `PR_VIEW_FAILED exit=${view.code} stderr=${(view.stderr || "").slice(0, 400)} stdout=${(view.stdout || "").slice(0, 200)}`,
          };
        }
        const j = JSON.parse(view.stdout) as {
          headSha?: string;
          status?: string;
          baseSha?: string;
        };
        const gateForApproval = await loadHumanGateByPr(prNumber);
        const allowed = mergeAuthorizedByMichael(gateForApproval);
        if (!allowed.ok) {
          return { result: "FAILED", detail: allowed.reason };
        }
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
        // Draft: publish before merge (PC merge step publishes first).
        const pub = ensurePrPublished({
          repoDir,
          prNumber,
        });
        if (!pub.ok) {
          return {
            result: "FAILED",
            detail: `PR_DRAFT_PUBLISH_FAILED exit=${pub.origin_exit_code} stderr=${pub.origin_stderr.slice(0, 400)} detail=${pub.detail}`,
          };
        }
        if (pub.published) {
          console.log(`PR_PUBLISHED_BEFORE_MERGE=YES pr=${prNumber}`);
        }
        const gate = await loadHumanGateByPr(prNumber);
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
        if (
          gate &&
          (!gate.bound_diff_sha256 ||
            !gate.supervisor_review_id ||
            (gate.supervisor_verdict || "").toUpperCase() !== "APPROVE")
        ) {
          return {
            result: "FAILED",
            detail: "GATE_BIND_INCOMPLETE_BEFORE_ORIGIN_PR_MERGE",
          };
        }

        // Ambient Origin login on PC (stored by `origin auth login`). Do NOT
        // strip CURSOR_AUTH_TOKEN / force API-key — that path is for hosted VMs.
        console.log(
          `PC_ORIGIN_PR_MERGE=START pr=${prNumber} expectedHead=${expectedHead} origin_bin=${view.bin}`,
        );
        const mergeCli = runOrigin(["pr", "merge", String(prNumber)], {
          cwd: repoDir,
        });
        if (mergeCli.code === 0) {
          sh("git", ["fetch", "origin", "main"], repoDir);
          let mergeCommit: string | null = null;
          const after = runOrigin(
            [
              "pr",
              "view",
              String(prNumber),
              "--json",
              "status,mergeCommitSha",
            ],
            { cwd: repoDir },
          );
          if (after.code === 0) {
            try {
              const aj = JSON.parse(after.stdout) as {
                mergeCommitSha?: string;
              };
              if (aj.mergeCommitSha) mergeCommit = aj.mergeCommitSha;
            } catch {
              /* ignore */
            }
          }
          console.log(
            `PC_ORIGIN_PR_MERGE=PASS pr=${prNumber} mergeCommit=${mergeCommit || "null"}`,
          );
          return {
            result: "SUCCESS",
            mergeCommit,
            detail: `PC_ORIGIN_PR_MERGE mergeCommit=${mergeCommit || "null"}`,
          };
        }

        const mergeErr = (mergeCli.stderr || mergeCli.stdout || "").trim();
        // Stash origin CLI evidence on the failure detail for the CC report.
        const failDetail = `ORIGIN_EXIT=${mergeCli.code} ORIGIN_BIN=${mergeCli.bin} STDERR=${mergeErr.slice(0, 800)}`;
        if (!ownerBootstrapGitPushAllowed()) {
          console.log(
            `PC_ORIGIN_PR_MERGE=FAIL pr=${prNumber} exit=${mergeCli.code} ${OWNER_BOOTSTRAP_GIT_PUSH_FORBIDDEN}`,
          );
          return {
            result: "FAILED",
            detail: `${OWNER_BOOTSTRAP_GIT_PUSH_FORBIDDEN}: origin pr merge failed: ${failDetail}`,
          };
        }

        // Break-glass only (RICK_ALLOW_OWNER_BOOTSTRAP_GIT_PUSH_MAIN=1).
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
            detail: `GIT_NOFF_PUSH_BREAK_GLASS mergeCommit=${mergeCommit}`,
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

    // Hosted cloud agent / opt-in cloud-land wait → do NOT attempt PC merge.
    // Leave gate APPROVED (never STALE).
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
      const sameDiff =
        !!prep.new_complete &&
        prep.new_complete.toLowerCase() === (gate.bound_diff_sha256 || "").toLowerCase();
      if (
        sameDiff &&
        prep.new_head &&
        prep.new_base &&
        mergeAuthorizedByMichael({ status: "APPROVED", approved_by: gate.approved_by }).ok
      ) {
        const { createDurableHumanGate } = await import("./gate-store");
        const successor = await createDurableHumanGate({
          run_id: gate.run_id,
          pr_number: gate.pr_number || 0,
          branch: prep.reconcile_branch,
          bound_head: prep.new_head,
          bound_diff_sha256: prep.new_complete,
          bound_base_ref: "main",
          bound_base_sha: prep.new_base,
          supervisor_review_id: gate.supervisor_review_id || "",
          supervisor_verdict: "APPROVE",
          raw_external_verdict: gate.raw_external_verdict,
          roadmap_item: gate.roadmap_item,
          stage_id: gate.stage_id,
          scope: gate.scope,
        });
        if (mergeAuthorizedByMichael(successor).ok) {
          attempts.push({
            gate_id: successor.gate_id,
            pr_number: successor.pr_number,
            ok: false,
            reason: "CARRY_APPROVAL_WAITING_MERGE",
            stale_base: false,
          });
          continue;
        }
      }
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

    if (!result.ok) {
      // Report must reflect the real gate status (STALE vs APPROVED).
      try {
        const detail = String(result.reason || "MERGE_FAILED");
        const exitMatch = /ORIGIN_EXIT=(-?\d+)/.exec(detail);
        const binMatch = /ORIGIN_BIN=([^\s]+)/.exec(detail);
        const stderrMatch = /STDERR=(.*)$/s.exec(detail);
        const originRes = resolveOriginBin();
        const gateAfter =
          ("gate" in result && result.gate) ||
          (await loadHumanGate(gate.gate_id)) ||
          gate;
        const markedStale = Boolean(
          ("marked_stale" in result && result.marked_stale) ||
            gateAfter.status === "STALE",
        );
        const revalidation =
          "REVALIDATION" in result && result.REVALIDATION
            ? result.REVALIDATION
            : detail.includes("REMOTE_REVALIDATE") ||
                detail.includes("REVALIDATE_FETCH")
              ? markedStale
                ? ("MISMATCH" as const)
                : ("UNAVAILABLE" as const)
              : null;
        await writePcMergeControlCenterReport({
          gate_id: gate.gate_id,
          pr_number: gate.pr_number,
          reason: detail.startsWith("MERGE_FAILED")
            ? "MERGE_FAILED"
            : detail.slice(0, 200),
          detail: `gate_status=${gateAfter.status} marked_stale=${markedStale ? "YES" : "NO"} ${detail}`.slice(
            0,
            2000,
          ),
          gate_status: gateAfter.status,
          gate_marked_stale: markedStale,
          merge_attempted:
            "merge_attempted" in result
              ? Boolean(result.merge_attempted)
              : false,
          revalidation,
          origin_exit_code: exitMatch ? Number(exitMatch[1]) : null,
          origin_stderr: stderrMatch ? stderrMatch[1].slice(0, 4000) : detail,
          origin_stdout: null,
          origin_bin: binMatch ? binMatch[1] : originRes.bin,
          origin_bin_method: originRes.method,
        });
      } catch (e) {
        console.log(
          `CONTROL_CENTER_REPORT=FAIL reason=${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }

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
