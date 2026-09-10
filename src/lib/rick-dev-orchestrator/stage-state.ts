/**
 * Stage run state helpers — idempotent run ids.
 */
import type { StageRun, StageStatus } from "./contracts";
import { loadRuns, saveRuns } from "./persistence";

export function newRunId(stageId: string): string {
  return `run_${stageId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function emptyRun(partial: {
  runId: string;
  stageId: string;
  branch?: string | null;
  gitCommitBefore?: string | null;
}): StageRun {
  return {
    runId: partial.runId,
    stageId: partial.stageId,
    startedAt: new Date().toISOString(),
    completedAt: null,
    gitCommitBefore: partial.gitCommitBefore ?? null,
    gitCommitAfter: null,
    sourceBaseCommit: partial.gitCommitBefore ?? null,
    sourceBaseTreeHash: null,
    sourceFinalCommit: null,
    sourceDiffHash: null,
    branch: partial.branch ?? null,
    filesChanged: [],
    commandsRun: [],
    exitCodes: [],
    smokeResults: [],
    auditResults: [],
    regressionResults: [],
    status: "RUNNING",
    stageResult: null,
    stopReason: null,
    evidence: [],
    scoreChanges: [],
    nextStageProposal: null,
    repairAttempts: 0,
    scopeCreepFlags: [],
    michaelActionRequired: [],
  };
}

export async function upsertRun(run: StageRun): Promise<void> {
  const runs = await loadRuns();
  const idx = runs.findIndex((r) => r.runId === run.runId);
  if (idx >= 0) runs[idx] = run;
  else runs.unshift(run);
  await saveRuns(runs);
}

export async function findActiveRun(stageId: string): Promise<StageRun | null> {
  const runs = await loadRuns();
  return (
    runs.find(
      (r) =>
        r.stageId === stageId &&
        (r.status === "RUNNING" || r.status === "VERIFYING"),
    ) ?? null
  );
}

export async function ensureNoDuplicateActive(
  stageId: string,
): Promise<StageRun | null> {
  return findActiveRun(stageId);
}

export function finalizeStatus(
  run: StageRun,
  status: StageStatus,
): StageRun {
  return {
    ...run,
    status,
    completedAt: new Date().toISOString(),
  };
}
