/**
 * Startup reconcile recovery for APPROVED gates that lack a pending wake.
 * Wake is notification-only; durable APPROVED gate remains authority.
 * Does NOT remint. Does NOT re-approve. Does NOT manually merge.
 *
 * If bound_head is already contained in origin/main (superseding tip landed),
 * mark SUPERSEDED_WITHOUT_EXECUTION and do NOT enqueue a recovery wake
 * (prevents duplicate merge/reconcile/new-gate work for historical gates).
 *
 * Already-executed exact binds whose Windows mirror still shows APPROVED
 * (e.g. PR423 landed via owner bootstrap with local STATUS=APPROVED,
 * CONSUMED_AT=null) are reconciled by the same head-on-main path:
 * SUPERSEDED_WITHOUT_EXECUTION / never consumed / no second merge.
 * Do not invent a separate consume-from-remote-receipt authority.
 */
import { listApprovedUnconsumedGates } from "./gate-store";
import {
  enqueueControllerWake,
  listPendingWakeEvents,
} from "./wake-inbox";
import {
  isBoundHeadContainedInOriginMain,
  markSupersededWithoutExecution,
  SUPERSEDED_WITHOUT_EXECUTION,
} from "./stale-base-reconciliation";
import type { DiscordHumanGate } from "./types";
import { rickRepoRoot } from "../rick-repo-root";

export type OfflineApprovedRecoveryResult = {
  ok: true;
  scanned: number;
  enqueued: string[];
  already_pending: string[];
  skipped: Array<{ gate_id: string; reason: string }>;
  superseded_without_execution: string[];
  gate_sources: Array<{ gate_id: string; path: string; sourceDir: string }>;
};

/**
 * For each APPROVED+unconsumed gate with no pending HUMAN_GATE_APPROVED wake,
 * enqueue a recovery wake so park-continue can create APPROVED_PENDING_RESUME.
 * Exception: head already on origin/main → SUPERSEDED_WITHOUT_EXECUTION (no wake).
 */
export async function enqueueOfflineApprovedRecoveries(opts?: {
  repoDir?: string;
}): Promise<OfflineApprovedRecoveryResult> {
  const repoDir = opts?.repoDir || rickRepoRoot();
  const approved = await listApprovedUnconsumedGates();
  const pending = await listPendingWakeEvents();
  const pendingApprovedGateIds = new Set(
    pending
      .filter((p) => p.event.wake_reason === "HUMAN_GATE_APPROVED" && p.event.gate_id)
      .map((p) => p.event.gate_id as string),
  );

  const enqueued: string[] = [];
  const already_pending: string[] = [];
  const skipped: Array<{ gate_id: string; reason: string }> = [];
  const superseded_without_execution: string[] = [];
  const gate_sources: Array<{ gate_id: string; path: string; sourceDir: string }> =
    [];

  for (const row of approved) {
    const g = row.gate;
    gate_sources.push({
      gate_id: g.gate_id,
      path: row.path,
      sourceDir: row.sourceDir,
    });
    if (g.requested_action !== "MERGE_APPROVED_PR") {
      skipped.push({
        gate_id: g.gate_id,
        reason: "REQUESTED_ACTION_NOT_MERGE",
      });
      continue;
    }

    // Historical gate whose tip already landed via superseding merge/install.
    const headOnMain = isBoundHeadContainedInOriginMain({
      repoDir,
      boundHead: g.bound_head || "",
    });
    if (headOnMain.contained && headOnMain.origin_main_sha) {
      await markSupersededWithoutExecution({
        repoDir,
        gate: g,
        originMainSha: headOnMain.origin_main_sha,
        supersedingRepairHead:
          process.env.RICK_SUPERSEDING_REPAIR_HEAD ||
          process.env.RICK_CANONICAL_COMMIT ||
          process.env.RICK_INSTALLED_COMMIT ||
          headOnMain.origin_main_sha,
      });
      superseded_without_execution.push(g.gate_id);
      skipped.push({
        gate_id: g.gate_id,
        reason: SUPERSEDED_WITHOUT_EXECUTION,
      });
      continue;
    }

    if (pendingApprovedGateIds.has(g.gate_id)) {
      already_pending.push(g.gate_id);
      continue;
    }
    const r = await enqueueControllerWake({
      wake_reason: "HUMAN_GATE_APPROVED",
      gate_id: g.gate_id,
      task_id: g.task_id || `resume_${g.gate_id}`,
      source: "offline_approved_startup_reconcile",
    });
    if (r.ok) {
      enqueued.push(g.gate_id);
      pendingApprovedGateIds.add(g.gate_id);
    } else {
      skipped.push({ gate_id: g.gate_id, reason: r.reason || "ENQUEUE_FAILED" });
    }
  }

  return {
    ok: true,
    scanned: approved.length,
    enqueued,
    already_pending,
    skipped,
    superseded_without_execution,
    gate_sources,
  };
}

export type OfflineApprovedGateRow = {
  gate: DiscordHumanGate;
  path: string;
  sourceDir: string;
};
