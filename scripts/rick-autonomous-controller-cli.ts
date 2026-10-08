#!/usr/bin/env npx tsx
/**
 * CLI for continuous autonomous controller.
 * Event-driven wake consumer entrypoints: park-continue | reconcile
 * HOURLY_UNATTENDED_POLLING remains OFF — this is on-demand / event-driven only.
 */
import {
  loadControllerState,
  advanceAfterPass,
  tickHumanGateParkContinue,
  resolveControllerStatePath,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import { createDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";
import { selectNextCanonicalStage } from "../src/lib/rick-development-supervisor/next-stage";
import { reconcileAutonomousControllerState } from "../src/lib/rick-discord-human-gate/controller-reconcile";
import { snapshotHumanGateScheduler } from "../src/lib/rick-discord-human-gate/park-continue-scheduler";
import { listPendingWakeEvents } from "../src/lib/rick-discord-human-gate/wake-inbox";
import { fireOverdueDeadlineArms } from "../src/lib/rick-discord-human-gate/deadline-arm";
import { buildHumanGateObservability } from "../src/lib/rick-discord-human-gate/observability";
import { enqueueOfflineApprovedRecoveries } from "../src/lib/rick-discord-human-gate/offline-approved-recovery";
import { executeApprovedResumeMerges } from "../src/lib/rick-discord-human-gate/approved-resume-merge";
import { buildParkContinueCandidates } from "../src/lib/rick-discord-human-gate/park-continue-candidates";
import { clearStaleApprovedPendingResume } from "../src/lib/rick-discord-human-gate/clear-stale-approved-resume";
import { processCloudLandAutoSyncAfterApprove } from "../src/lib/rick-discord-human-gate/cloud-land-auto-sync-wait";
import {
  assertWakeRoadmapConfigOrThrow,
  FAC_WAKE_ENV_CONTRACT,
} from "../src/lib/rick-worker-orchestrator/hermes-fac-paths";
import { loadTaskLedger } from "../src/lib/rick-worker-orchestrator/task-state";

const WAKE_CONSUMER_MODEL =
  "EVENT_DRIVEN_FILE_WAKE_PLUS_ONESHOT_DEADLINE" as const;

async function runParkContinue(opts: {
  reason?: string;
  gateId?: string;
  reconcileFirst?: boolean;
  executeMerges?: boolean;
}): Promise<Record<string, unknown>> {
  process.env.RICK_CONTROLLER_WAKE_CONSUMER_ACTIVE = "1";
  process.env.RICK_CONTROLLER_WAKE_CONSUMER_INSTALLED = "1";
  const started = new Date().toISOString();

  // Fail closed: Hermes-armed wake must pin durable roadmap path (no silent empty ledger).
  try {
    assertWakeRoadmapConfigOrThrow();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const failure = {
      ok: false,
      mode: "park-continue",
      FAILURE_CLASS: "MISSING_ROADMAP_CONFIG",
      MISSING_ROADMAP_CONFIG_CANNOT_FALSE_PASS: "YES",
      detail: msg,
      HOURLY_UNATTENDED_POLLING: FAC_WAKE_ENV_CONTRACT.HOURLY_UNATTENDED_POLLING,
      AUTHORITY_EXPANSION: FAC_WAKE_ENV_CONTRACT.AUTHORITY_EXPANSION,
      CONTROLLER_WAKE_CONSUMER_MODEL: WAKE_CONSUMER_MODEL,
      started_at: started,
      finished_at: new Date().toISOString(),
    };
    console.log(JSON.stringify(failure, null, 2));
    console.error("FAILURE_CLASS=MISSING_ROADMAP_CONFIG");
    process.exit(4);
  }

  if (opts.reconcileFirst !== false) {
    await reconcileAutonomousControllerState();
  }
  await fireOverdueDeadlineArms();

  // PR417-class: drop dead APPROVED_PENDING_RESUME so park-continue only sees live work.
  const staleClear = await clearStaleApprovedPendingResume();
  console.log(
    `STALE_APPROVED_PENDING_RESUME_CLEARED=${staleClear.cleared_waiting.length} WAITING_MERGE_CLEARED=${staleClear.cleared_waiting_merge.length} ESCALATED_ROADMAP=${staleClear.escalated_roadmap.length} KEPT_LIVE=${staleClear.kept_live.length}`,
  );

  const state = await loadControllerState();
  const snap = await snapshotHumanGateScheduler();
  const pendingBefore = await listPendingWakeEvents();

  // Waiting ledger + durable ROADMAP READY (independent work while gated tasks wait).
  const built = await buildParkContinueCandidates({
    waitingTasks: snap.ledger.tasks,
  });
  const roadmapLedger = await loadTaskLedger();
  const completedIds = roadmapLedger.tasks
    .filter((t) => t.state === "DONE")
    .map((t) => t.task_id);

  const tick = await tickHumanGateParkContinue({
    candidates: built.candidates,
    completedIds,
    boundedUnitCompleted: true,
  });

  let mergeAttempts: Array<{
    gate_id?: string;
    reason?: string;
    superseded_without_execution?: boolean;
    ok?: boolean;
  }> = [];
  // Live merge only when wake-once / reconcile explicitly arms it.
  // Smoke and ad-hoc CLI must not mutate remotes.
  const mergesArmed =
    opts.executeMerges === true &&
    process.env.RICK_EXECUTE_APPROVED_MERGES === "1";
  if (mergesArmed) {
    const merges = await executeApprovedResumeMerges({
      repoDir: process.cwd(),
    });
    mergeAttempts = merges.attempts;
  }

  // Cloud-land path: on HUMAN_GATE_APPROVED for PR_MERGE (or local merge deferred
  // to cloud), wait (≤60m, event-driven backoff) until origin/main contains
  // bound_head, then queue auto-sync. Local wake must not merge when land is
  // cloud-owned — skip leaves gate APPROVED so this wait can run.
  let cloudLandAutoSync: unknown[] = [];
  if (
    mergesArmed &&
    (opts.reason === "HUMAN_GATE_APPROVED" ||
      mergeAttempts.some(
        (a) =>
          a.superseded_without_execution ||
          a.reason === "SUPERSEDED_WITHOUT_EXECUTION" ||
          a.reason === "MERGED_AND_CONSUMED" ||
          a.reason === "CLOUD_LAND_HOST_SKIP_LOCAL_MERGE" ||
          a.reason === "LOCAL_MERGE_CREDS_UNAVAILABLE" ||
          (a as { cloud_land_deferred?: boolean }).cloud_land_deferred === true,
      ))
  ) {
    cloudLandAutoSync = await processCloudLandAutoSyncAfterApprove({
      repoDir: process.cwd(),
      wakeReason: opts.reason || null,
      mergeAttempts,
    });
  }

  const pendingAfter = await listPendingWakeEvents();
  const obs = await buildHumanGateObservability({
    lastWakeProcessed: tick.wakes_processed[0] || null,
    nextEligibleHint:
      tick.selection && tick.selection.ok
        ? tick.selection.selected.task_id
        : null,
    noEligibleReason:
      tick.next_action === "NO_ELIGIBLE_INDEPENDENT_WORK" ? tick.detail : null,
  });

  const result = {
    ok: tick.ok,
    mode: "park-continue",
    CONTROLLER_WAKE_CONSUMER_ACTIVE: "YES",
    CONTROLLER_WAKE_CONSUMER_MODEL: WAKE_CONSUMER_MODEL,
    CONTROLLER_PROCESS_ACTIVE: "YES",
    HOURLY_UNATTENDED_POLLING: "OFF",
    WAKE_TRIGGER_IS_NOT_AUTHORITY: "YES",
    AUTHORITY_EXPANSION: "NO",
    FAC_WAKE_ENV_CONTRACT: "PINNED",
    RICK_ROADMAP_TASKS_PATH: built.roadmap_tasks_path,
    ROADMAP_READY_CANDIDATE_COUNT: built.roadmap_ready_count,
    WAITING_TASK_COUNT: built.waiting_count,
    wake_reason: opts.reason || null,
    gate_id: opts.gateId || null,
    started_at: started,
    finished_at: new Date().toISOString(),
    controller_state_path: resolveControllerStatePath(),
    prior_phase: state.phase,
    tick,
    merge_attempts: mergeAttempts,
    stale_approved_pending_resume_clear: staleClear,
    cloud_land_auto_sync: cloudLandAutoSync,
    pending_wakes_before: pendingBefore.map((p) => p.event.event_id),
    pending_wakes_after: pendingAfter.map((p) => p.event.event_id),
    observability: obs,
  };
  console.log(JSON.stringify(result, null, 2));
  return result;
}

async function runReconcile(): Promise<void> {
  // 1) Recover offline APPROVED gates (no remint) → enqueue notification wakes
  const offline = await enqueueOfflineApprovedRecoveries();
  // 2) Fire overdue deadline arms
  const deadline = await fireOverdueDeadlineArms();
  // 3) Reconcile controller phase vs task-local ledger
  const reconcile = await reconcileAutonomousControllerState();
  // 3b) FAC worker-job startup reconcile (no duplicate launch)
  const { reconcileFacWorkerOrchestratorOnStartup } = await import(
    "../src/lib/rick-development-supervisor/continuous-controller"
  );
  const fac = await reconcileFacWorkerOrchestratorOnStartup();
  // 4) Drain wakes → APPROVED_PENDING_RESUME → authorized merge (one-shot)
  const park = await runParkContinue({
    reason: "STARTUP_RECONCILE",
    reconcileFirst: false,
    executeMerges: true,
  });
  const attempts = (park.merge_attempts || []) as Array<{
    gate_id?: string;
    reason?: string;
    stale_base?: boolean;
  }>;
  console.error(
    JSON.stringify({
      offline_approved_recovery: offline,
      reconcile_changed: reconcile.changed,
      reconcile_reason: reconcile.reason,
      fac_worker_orchestrator: fac,
      deadline_fired: deadline.fired.map((a) => a.arm_id),
      merge_attempts: park.merge_attempts,
      CONTROLLER_WAKE_CONSUMER_MODEL: WAKE_CONSUMER_MODEL,
      PR417_APPROVED_GATE_VISIBLE_TO_RECONCILE: offline.gate_sources.some(
        (g) => g.gate_id === "dhg_c67d54fce75528b9",
      )
        ? "YES"
        : "NO",
      PR417_BASE_ADVANCE_BEHAVIOR:
        "discover APPROVED → fresh revalidate → if base advanced: STALE_BASE_ADVANCED (no merge) + prepare reconcile branch → Supervisor → NEW human gate; if exact bind still valid: authorized merge",
      STALE_BASE_ADVANCE_FAILS_CLOSED: "YES",
      OLD_APPROVAL_AUTHORITY_WIDENED: "NO",
      stale_base_attempts: attempts.filter((a) => a.stale_base),
    }),
  );
}

async function main() {
  const cmd = process.argv[2] || "status";
  if (cmd === "status") {
    const state = await loadControllerState();
    const selection = await selectNextCanonicalStage({});
    const pending = await listPendingWakeEvents();
    const snap = await snapshotHumanGateScheduler();
    console.log(
      JSON.stringify(
        {
          controller: state,
          selection,
          CONTROLLER_WAKE_CONSUMER_MODEL: WAKE_CONSUMER_MODEL,
          CONTROLLER_WAKE_CONSUMER_ACTIVE: "YES",
          HOURLY_UNATTENDED_POLLING: "OFF",
          pending_wake_count: pending.length,
          approved_pending_resume: snap.approved_pending_resume.length,
          parked_awaiting_human: snap.parked_awaiting_human.length,
          waiting_human_foreground: snap.waiting_human_foreground.length,
          controller_state_path: resolveControllerStatePath(),
        },
        null,
        2,
      ),
    );
    return;
  }
  if (cmd === "advance") {
    const state = await loadControllerState();
    const last = process.argv[3] || state.lastPassStageId;
    if (!last) {
      console.error("usage: autonomous-controller:tick advance <lastPassStageId>");
      process.exit(1);
    }
    const result = await advanceAfterPass({
      lastPassStageId: last,
      notifier: createDiscordNotifier(),
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  if (cmd === "park-continue") {
    const reasonIdx = process.argv.indexOf("--reason");
    const gateIdx = process.argv.indexOf("--gate-id");
    await runParkContinue({
      reason:
        reasonIdx >= 0 ? process.argv[reasonIdx + 1] : "CONTROLLER_WAKE_REQUESTED",
      gateId: gateIdx >= 0 ? process.argv[gateIdx + 1] : undefined,
      reconcileFirst: true,
      // Approval-event wakes also execute merge once (event-driven, not polling)
      executeMerges: true,
    });
    return;
  }
  if (cmd === "reconcile") {
    await runReconcile();
    return;
  }
  console.error(
    "usage: status | advance [stageId] | park-continue [--reason R] [--gate-id G] | reconcile",
  );
  process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
