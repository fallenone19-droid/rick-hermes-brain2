/**
 * Thin end-to-end workflow helpers for Autonomous Roadmap MVP Slice B.
 * Reuses continuous-controller / supervisor / gate libs — NOT a second framework.
 */
import type { DiscordHumanGateAdapter } from "./discord-adapter";
import {
  freezeAndSubmitComplete,
  createHumanGateAfterSupervisorApprove,
  beginRequestChangesRepairCycle,
  type CompleteAutoSubmitInput,
} from "./complete-auto-submit";
import {
  executeAuthorizedMerge,
  type AuthorizedMergeInput,
  type MergeDriver,
} from "./authorized-merge";
import { mapLiveDiscordInteraction } from "./interaction-mapping";
import { reconcileGateAfterRestart } from "./restart-recovery";
import {
  selectNextEligibleSafeTask,
  type SelectableTask,
} from "./task-selector";
import { persistWaitingTask, clearWaitingTask } from "./waiting-tasks";
import { ALLOWED_GATED_ACTION_MERGE } from "./types";
import type { ExactRevalidateInput } from "./types";
import type { TestOnlyAuthorityInjection } from "./authority-source";

export const SLICE_B_MAX_AUTONOMOUS_REPAIR_CYCLES = 3;

export type WorkflowContext = {
  adapter: DiscordHumanGateAdapter;
  mergeDriver: MergeDriver;
  stageId: string;
  runId: string;
  scope: string;
};

/**
 * Supervisor APPROVE → durable human gate → Discord dispatch.
 * Fresh authoritative PR/base/head/baseSha + recomputed COMPLETE required before mint.
 */
export async function supervisorApproveToHumanGate(opts: {
  adapter: DiscordHumanGateAdapter;
  run_id: string;
  stage_id: string;
  task_id?: string | null;
  roadmap_item?: string | null;
  pr_number: number;
  branch: string;
  bound_head: string;
  bound_diff_sha256: string;
  bound_base_sha: string;
  bound_base_ref?: string;
  supervisor_review_id: string;
  scope: string;
  repoDir: string;
  pinnedAuthoritativeBaseSha: string;
  callerClaimedPrBaseRef?: string | null;
  /**
   * @deprecated Caller claim only. Prefer callerClaimedPrBaseRef.
   * Hard-coded "main" is NOT authoritative proof.
   */
  prBaseRef?: string;
  executionMode?: "live" | "test";
  testOnly?: TestOnlyAuthorityInjection;
  /** Plain-English card from the Supervisor, stored on the gate. */
  plain_summary?: import("./plain-card").PlainCard | null;
  changed_files?: string[] | null;
  supervisor_outcome?: string | null;
}): Promise<Awaited<ReturnType<DiscordHumanGateAdapter["createAndNotify"]>>> {
  const executionMode = opts.executionMode ?? "live";
  const { dispatch } = await createHumanGateAfterSupervisorApprove({
    adapter: opts.adapter,
    repoDir: opts.repoDir,
    pinnedAuthoritativeBaseSha: opts.pinnedAuthoritativeBaseSha,
    callerClaimedPrBaseRef: opts.callerClaimedPrBaseRef ?? opts.prBaseRef,
    executionMode,
    testOnly: opts.testOnly,
    gateInput: {
      run_id: opts.run_id,
      stage_id: opts.stage_id,
      task_id: opts.task_id ?? null,
      roadmap_item: opts.roadmap_item ?? null,
      pr_number: opts.pr_number,
      branch: opts.branch,
      bound_head: opts.bound_head,
      bound_diff_sha256: opts.bound_diff_sha256,
      bound_base_sha: opts.bound_base_sha,
      bound_base_ref: opts.bound_base_ref || "main",
      supervisor_review_id: opts.supervisor_review_id,
      supervisor_verdict: "APPROVE",
      requested_action: ALLOWED_GATED_ACTION_MERGE,
      scope: opts.scope,
      plain_summary: opts.plain_summary ?? null,
      risk_color: opts.plain_summary?.risk ?? null,
      changed_files: opts.changed_files ?? null,
      supervisor_outcome: opts.supervisor_outcome ?? null,
    },
  });
  if (dispatch.ok || dispatch.gate) {
    await persistWaitingTask({
      task_id: opts.task_id || `task_${opts.run_id}`,
      stage_id: opts.stage_id,
      run_id: opts.run_id,
      kind: "WAITING_HUMAN",
      reason: dispatch.ok
        ? "HUMAN_GATE_DISPATCHED"
        : `HUMAN_GATE_CREATED_DISPATCH_${dispatch.mode}`,
      gate_id: dispatch.gate.gate_id,
    });
  }
  return dispatch;
}

/**
 * Full freeze → supervisor → route to repair or human gate.
 */
export async function runCompleteToSupervisorPath(
  input: CompleteAutoSubmitInput & {
    adapter: DiscordHumanGateAdapter;
    scope: string;
    task_id?: string | null;
    roadmap_item?: string | null;
    repairCycle?: number;
    /** The PR gate is the Inspector (2026-12-22): a Supervisor answer other than APPROVE does not stop the gate. */
    inspectorDecides?: boolean;
  },
): Promise<{
  submit: Awaited<ReturnType<typeof freezeAndSubmitComplete>>;
  dispatch?: Awaited<ReturnType<DiscordHumanGateAdapter["createAndNotify"]>>;
  repair?: Awaited<ReturnType<typeof beginRequestChangesRepairCycle>>;
}> {
  const submit = await freezeAndSubmitComplete(input);

  if (submit.next.kind === "CREATE_HUMAN_GATE") {
    if (input.prNumber == null) {
      throw new Error("PR_NUMBER_REQUIRED_FOR_HUMAN_GATE");
    }
    const dispatch = await supervisorApproveToHumanGate({
      adapter: input.adapter,
      run_id: input.runId,
      stage_id: input.stageId,
      task_id: input.task_id,
      roadmap_item: input.roadmap_item,
      pr_number: input.prNumber,
      branch: input.branch,
      bound_head: input.headCommit,
      bound_diff_sha256: submit.artifact.completeDiffSha256,
      bound_base_sha: submit.authoritativePrBaseSha,
      bound_base_ref: submit.authoritativePrBaseRef,
      supervisor_review_id: submit.next.review_id,
      scope: input.scope,
      repoDir: input.repoDir,
      pinnedAuthoritativeBaseSha: submit.authoritativePrBaseSha,
      callerClaimedPrBaseRef: input.callerClaimedPrBaseRef ?? input.prBaseRef,
      executionMode: input.executionMode ?? "live",
      testOnly: input.testOnly,
      plain_summary: submit.plain_card ?? null,
      changed_files: submit.changed_files ?? null,
    });
    return { submit, dispatch };
  }

  // The PR gate is the Inspector (Michael, 2026-12-22): once it has passed, the Supervisor's answer is kept on the gate as a note
  // but no longer decides. The gate is created the same way and the doctor approves it as the Inspector.
  if (input.inspectorDecides && input.prNumber != null) {
    const next = submit.next as { kind: string; review_id?: string; what?: string; problems?: string[] };
    const outcome = [next.kind, next.what, next.problems?.join("; ")].filter(Boolean).join(": ").slice(0, 300);
    const dispatch = await supervisorApproveToHumanGate({
      adapter: input.adapter,
      run_id: input.runId,
      stage_id: input.stageId,
      task_id: input.task_id,
      roadmap_item: input.roadmap_item,
      pr_number: input.prNumber,
      branch: input.branch,
      bound_head: input.headCommit,
      bound_diff_sha256: submit.artifact.completeDiffSha256,
      bound_base_sha: submit.authoritativePrBaseSha,
      bound_base_ref: submit.authoritativePrBaseRef,
      supervisor_review_id: next.review_id || submit.review?.reviewId || `inspector-${input.runId}`,
      scope: input.scope,
      repoDir: input.repoDir,
      pinnedAuthoritativeBaseSha: submit.authoritativePrBaseSha,
      callerClaimedPrBaseRef: input.callerClaimedPrBaseRef ?? input.prBaseRef,
      executionMode: input.executionMode ?? "live",
      testOnly: input.testOnly,
      plain_summary: submit.plain_card ?? null,
      changed_files: submit.changed_files ?? null,
      supervisor_outcome: outcome,
    });
    return { submit, dispatch };
  }

  if (submit.next.kind === "REQUEST_CHANGES_REPAIR") {
    const repair = await beginRequestChangesRepairCycle({
      stage_id: input.stageId,
      run_id: input.runId,
      source_review_id: submit.next.review_id,
      findings: submit.next.findings,
      cycle: input.repairCycle ?? 0,
    });
    return { submit, repair };
  }

  return { submit };
}

export async function handleHumanGateInteraction(opts: {
  gate_id: string;
  interaction: "APPROVE" | "ALLOW" | "DENY" | "DETAILS";
  channel_id: string;
  message_id: string;
  approver_identity: string;
  claimed?: Parameters<typeof mapLiveDiscordInteraction>[0]["claimed"];
}) {
  return mapLiveDiscordInteraction(opts);
}

export async function runAuthorizedMergePath(
  opts: AuthorizedMergeInput,
) {
  return executeAuthorizedMerge(opts);
}

export async function continueAfterWaiting(
  candidates: SelectableTask[],
  completedIds?: string[],
) {
  return selectNextEligibleSafeTask({
    candidates,
    completed_ids: completedIds,
  });
}

export async function recoverGate(opts: {
  gate_id: string;
  origin_main_sha: string | null;
  approved_head_contained_in_origin_main: boolean | null;
  pr_merged: boolean | null;
  merge_network_result?: "SUCCESS" | "FAILED" | "UNKNOWN" | "RESPONSE_LOST";
}) {
  return reconcileGateAfterRestart(opts);
}

// silence unused clearWaitingTask if tree-shaken elsewhere
void clearWaitingTask;

export type { ExactRevalidateInput, SelectableTask };
