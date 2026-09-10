/**
 * Canonical automation state — chat-independent continuation contract.
 * Source of truth for unattended Development Automation Stage 2.
 */
import path from "node:path";
import { writeAtomicJson } from "./atomic";
import { DEV_ROOT, readJson } from "./persistence";
import type { PersistedSourceBaseline } from "./source-baseline";

export const AUTOMATION_STATE_PATH = path.join(DEV_ROOT, "AUTOMATION_STATE.json");

export const AUTOMATION_SCHEMA_VERSION = 1 as const;

export type AutomationLifecycleState =
  | "IDLE"
  | "SYNCING"
  | "READY"
  | "RUNNING"
  | "VERIFYING"
  | "WAITING_REVIEW"
  | "WAITING_APPROVAL"
  | "WAITING_MERGE"
  | "PAUSED_RECOVERABLE"
  | "BLOCKED"
  | "FAILED"
  | "COMPLETE"
  | "HUMAN_REVIEW_REQUIRED";

export type AutomationState = {
  schemaVersion: typeof AUTOMATION_SCHEMA_VERSION;
  runId: string | null;
  state: AutomationLifecycleState;
  currentStageId: string | null;
  currentStageStatus: string | null;
  resumePoint: string | null;
  lastCompletedAction: string | null;
  nextRequiredAction: string | null;
  pendingReviewId: string | null;
  pendingApprovalId: string | null;
  pausedReason: string | null;
  recoverable: boolean;
  attemptCount: number;
  updatedAt: string;
  sourceCommit: string | null;
  sourceBranch: string | null;
  workingTreeExpectedClean: boolean;
  lastSuccessfulRunId: string | null;
  /** Completion markers: idempotencyKey → completedAt */
  completionMarkers: Record<string, string>;
  freshness?: {
    startingHead: string | null;
    originMainHead: string | null;
    updateRequired: boolean;
    finalBaseCommit: string | null;
    staleDetected: boolean;
    dirtyWorktree: boolean;
  };
  /** Per-run source-output baseline — never inherit merged prior PR diffs. */
  sourceBaseline?: PersistedSourceBaseline | null;
};

export function emptyAutomationState(
  partial?: Partial<AutomationState>,
): AutomationState {
  return {
    schemaVersion: AUTOMATION_SCHEMA_VERSION,
    runId: null,
    state: "IDLE",
    currentStageId: null,
    currentStageStatus: null,
    resumePoint: null,
    lastCompletedAction: null,
    nextRequiredAction: "DETECT_WORK",
    pendingReviewId: null,
    pendingApprovalId: null,
    pausedReason: null,
    recoverable: false,
    attemptCount: 0,
    updatedAt: new Date().toISOString(),
    sourceCommit: null,
    sourceBranch: null,
    workingTreeExpectedClean: true,
    lastSuccessfulRunId: null,
    completionMarkers: {},
    sourceBaseline: null,
    ...partial,
  };
}

export async function loadAutomationState(): Promise<AutomationState> {
  const existing = await readJson<AutomationState>(AUTOMATION_STATE_PATH);
  if (!existing || existing.schemaVersion !== AUTOMATION_SCHEMA_VERSION) {
    return emptyAutomationState();
  }
  return {
    ...emptyAutomationState(),
    ...existing,
    completionMarkers: existing.completionMarkers || {},
  };
}

export async function saveAutomationState(
  state: AutomationState,
): Promise<void> {
  const next: AutomationState = {
    ...state,
    schemaVersion: AUTOMATION_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
  };
  await writeAtomicJson(AUTOMATION_STATE_PATH, next);
}

export function markCompletion(
  state: AutomationState,
  idempotencyKey: string,
): AutomationState {
  return {
    ...state,
    completionMarkers: {
      ...state.completionMarkers,
      [idempotencyKey]: new Date().toISOString(),
    },
    lastCompletedAction: idempotencyKey,
  };
}

export function isCompleted(
  state: AutomationState,
  idempotencyKey: string,
): boolean {
  return Boolean(state.completionMarkers[idempotencyKey]);
}

export function buildIdempotencyKey(parts: {
  runId: string;
  stageId: string;
  operation: string;
  artifactVersion?: string;
}): string {
  return [
    parts.runId,
    parts.stageId,
    parts.operation,
    parts.artifactVersion || "v1",
  ].join(":");
}
