/**
 * Linear APPROVED → validate → persist once → wake orchestrator.
 * Duplicate APPROVED is safe (no second wake / run).
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  loadLinearStageIssue,
  markLinearIssueApproved,
} from "./linear-handoff";
import {
  loadSupervisorState,
  saveSupervisorState,
} from "./persistence";
import { persistSupervisorReceipt } from "./receipts";
import type { SupervisorPersistedState } from "./types";
import { hookControlCenterOrLinearApprove } from "@/lib/rick-approval-gate-ordering/hooks";

export type WakeResult = {
  ok: boolean;
  detail: string;
  fixture: boolean;
  command: string;
};

export type ApprovalIngestResult = {
  ok: boolean;
  duplicate: boolean;
  woke: boolean;
  approvalId: string | null;
  stageId: string;
  state: SupervisorPersistedState;
  detail: string;
  wake?: WakeResult;
};

/** Invoke `npm run dev-orchestrator:wake` (fixture-safe). */
export function wakeDevOrchestrator(opts?: {
  fixture?: boolean;
}): WakeResult {
  const command = "npm run dev-orchestrator:wake";
  const forceFixture =
    opts?.fixture === true ||
    process.env.RICK_SUPERVISOR_WAKE_FIXTURE === "1" ||
    process.env.RICK_SUPERVISOR_FIXTURE === "1";

  if (forceFixture) {
    return {
      ok: true,
      detail: "Fixture wake recorded (did not spawn orchestrator)",
      fixture: true,
      command,
    };
  }

  const r = spawnSync("npm", ["run", "dev-orchestrator:wake"], {
    encoding: "utf8",
    shell: false,
    timeout: 120_000,
  });
  const ok = (r.status ?? 1) === 0;
  return {
    ok,
    detail: ok
      ? "Wake command exited 0"
      : `Wake failed: ${(r.stderr || r.stdout || "").slice(0, 500)}`,
    fixture: false,
    command,
  };
}

/**
 * Ingest a Linear APPROVED event for a stage.
 * Persists approval once, wakes once; duplicates are no-ops.
 */
export async function ingestLinearApproval(opts: {
  stageId: string;
  approvalId?: string | null;
  /** When true, mark Linear issue APPROVED first (fixture / CLI). */
  markApproved?: boolean;
  fixtureWake?: boolean;
}): Promise<ApprovalIngestResult> {
  const stageId = opts.stageId;
  let issue = await loadLinearStageIssue(stageId);

  if (!issue) {
    const state = await loadSupervisorState();
    return {
      ok: false,
      duplicate: false,
      woke: false,
      approvalId: null,
      stageId,
      state,
      detail: `No Linear issue for ${stageId}`,
    };
  }

  if (opts.markApproved && issue.status !== "APPROVED") {
    issue = await markLinearIssueApproved({
      stageId,
      approvalId: opts.approvalId || undefined,
    });
  }

  if (issue.status !== "APPROVED" && issue.status !== "Done") {
    const state = await loadSupervisorState();
    return {
      ok: false,
      duplicate: false,
      woke: false,
      approvalId: null,
      stageId,
      state,
      detail: `Linear issue status is ${issue.status}, expected APPROVED`,
    };
  }

  const approvalId =
    opts.approvalId ||
    String(
      (issue.completionEvidence as { approvalId?: string } | undefined)
        ?.approvalId || "",
    ) ||
    `appr_${randomUUID().slice(0, 12)}`;

  const ordered = hookControlCenterOrLinearApprove({
    stageId,
    openBusinessOperations: false,
    bypassAttempt: false,
    moneyGate: false,
  });
  if (!ordered.allow) {
    const stateBlocked = await loadSupervisorState();
    return {
      ok: false,
      duplicate: false,
      woke: false,
      approvalId,
      stageId,
      state: stateBlocked,
      detail: `ORDERED_PIPELINE_${ordered.outcome}: ${ordered.reason}`,
    };
  }

  let state = await loadSupervisorState();

  // Duplicate / already consumed — no second wake
  if (
    state.approvalState.status === "CONSUMED" &&
    state.approvalState.stageId === stageId &&
    (state.approvalState.approvalId === approvalId ||
      state.approvalState.approvalId != null)
  ) {
    return {
      ok: true,
      duplicate: true,
      woke: false,
      approvalId: state.approvalState.approvalId,
      stageId,
      state,
      detail: "Duplicate APPROVED — approval already consumed; no wake",
    };
  }

  if (
    state.approvalState.status === "APPROVED" &&
    state.approvalState.stageId === stageId &&
    state.approvalState.approvalId === approvalId
  ) {
    return {
      ok: true,
      duplicate: true,
      woke: false,
      approvalId,
      stageId,
      state,
      detail: "Duplicate APPROVED — already persisted; no second wake",
    };
  }

  const now = new Date().toISOString();
  state = {
    ...state,
    currentStageId: stageId,
    linearIssueId: issue.issueId,
    approvalState: {
      status: "APPROVED",
      stageId,
      approvalId,
      approvedAt: now,
      consumedAt: null,
    },
    externalStageStatus: "WAITING_HUMAN",
  };
  await saveSupervisorState(state);

  const wake = wakeDevOrchestrator({ fixture: opts.fixtureWake });

  state = {
    ...state,
    approvalState: {
      ...state.approvalState,
      status: "CONSUMED",
      consumedAt: new Date().toISOString(),
    },
  };
  await saveSupervisorState(state);
  await persistSupervisorReceipt({
    stageId,
    executionStatus: "COMPLETE",
    supervisorStatus: state.supervisorStatus,
    externalStageStatus: "WAITING_HUMAN",
    reviewId: state.latestReviewId,
    reviewedDiffHash: state.latestReviewedDiffHash,
    decision: state.latestDecision,
    nextStageId: stageId,
    linearIssueId: issue.issueId,
    evidence: [
      `Linear APPROVED ingested (${approvalId})`,
      wake.fixture ? "fixture wake" : wake.detail,
    ],
  });

  return {
    ok: wake.ok,
    duplicate: false,
    woke: true,
    approvalId,
    stageId,
    state,
    detail: wake.ok
      ? "APPROVED persisted once + wake invoked"
      : `APPROVED persisted but wake failed: ${wake.detail}`,
    wake,
  };
}
