/**
 * STAGE_RUNTIME.json — transient + session-durable stage lifecycle overlay.
 *
 * Static RICK_BUILD_ROADMAP.json stays canon for definitions.
 * Runtime status (APPROVED/RUNNING/PASS/review flags/…) lives here so automation
 * wakes do not dirty the tracked roadmap between processes.
 */
import path from "node:path";
import { writeAtomicJson } from "./atomic";
import type { BuildRoadmap, RoadmapStage, StageStatus } from "./contracts";
import { DEV_ROOT, readJson } from "./persistence";

export const STAGE_RUNTIME_PATH = path.join(DEV_ROOT, "STAGE_RUNTIME.json");
export const STAGE_RUNTIME_SCHEMA_VERSION = 1 as const;

export type StageRuntimeEntry = {
  status: StageStatus;
  notes?: string;
  reviewCompleted?: boolean;
  reviewApproved?: boolean;
  lastRunId?: string | null;
  completedAt?: string | null;
  updatedAt: string;
  source:
    | "approval"
    | "runner"
    | "review"
    | "quota"
    | "resume"
    | "manual";
};

export type StageRuntimeState = {
  schemaVersion: typeof STAGE_RUNTIME_SCHEMA_VERSION;
  updatedAt: string;
  /** Active stage pointer for this automation session (not static roadmap). */
  currentStageId: string | null;
  stages: Record<string, StageRuntimeEntry>;
};

export function emptyStageRuntime(
  partial?: Partial<StageRuntimeState>,
): StageRuntimeState {
  return {
    schemaVersion: STAGE_RUNTIME_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    currentStageId: null,
    stages: {},
    ...partial,
  };
}

export async function loadStageRuntime(): Promise<StageRuntimeState> {
  const existing = await readJson<StageRuntimeState>(STAGE_RUNTIME_PATH);
  if (!existing) return emptyStageRuntime();
  return emptyStageRuntime({
    ...existing,
    stages: existing.stages || {},
  });
}

export async function saveStageRuntime(state: StageRuntimeState): Promise<void> {
  await writeAtomicJson(STAGE_RUNTIME_PATH, {
    ...state,
    updatedAt: new Date().toISOString(),
  });
}

export async function setStageRuntimeEntry(
  stageId: string,
  patch: Partial<StageRuntimeEntry> & Pick<StageRuntimeEntry, "status" | "source">,
  opts?: { currentStageId?: string | null },
): Promise<StageRuntimeState> {
  const rt = await loadStageRuntime();
  const prev = rt.stages[stageId];
  const next: StageRuntimeEntry = {
    notes: prev?.notes,
    reviewCompleted: prev?.reviewCompleted,
    reviewApproved: prev?.reviewApproved,
    lastRunId: prev?.lastRunId ?? null,
    completedAt: prev?.completedAt ?? null,
    ...prev,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  if (
    (patch.status === "PASS" ||
      patch.status === "COMPLETE" ||
      patch.status === "FAIL") &&
    !next.completedAt
  ) {
    next.completedAt = next.updatedAt;
  }
  const stages = { ...rt.stages, [stageId]: next };
  const state = emptyStageRuntime({
    ...rt,
    currentStageId:
      opts && "currentStageId" in opts
        ? opts.currentStageId ?? null
        : rt.currentStageId,
    stages,
  });
  await saveStageRuntime(state);
  return state;
}

/**
 * Merge static roadmap definitions with runtime overlay.
 * Runtime status wins when present; definition fields always come from roadmap.
 */
export function applyStageRuntimeOverlay(
  roadmap: BuildRoadmap,
  runtime: StageRuntimeState,
): BuildRoadmap {
  const stages = roadmap.stages.map((s) => {
    const o = runtime.stages[s.id];
    if (!o) return s;
    const merged: RoadmapStage = {
      ...s,
      status: o.status,
      notes: o.notes !== undefined ? o.notes : s.notes,
      reviewCompleted:
        o.reviewCompleted !== undefined ? o.reviewCompleted : s.reviewCompleted,
      reviewApproved:
        o.reviewApproved !== undefined ? o.reviewApproved : s.reviewApproved,
    };
    return merged;
  });
  return {
    ...roadmap,
    currentStageId: runtime.currentStageId ?? roadmap.currentStageId,
    // Do NOT bump updatedAt — this is a virtual view, not a roadmap write.
    stages,
  };
}

export async function loadEffectiveRoadmap(
  roadmap: BuildRoadmap,
): Promise<BuildRoadmap> {
  const runtime = await loadStageRuntime();
  return applyStageRuntimeOverlay(roadmap, runtime);
}

/** True when runtime records a terminal completion for the stage. */
export function runtimeStageCompleted(
  runtime: StageRuntimeState,
  stageId: string,
): boolean {
  const s = runtime.stages[stageId]?.status;
  return s === "PASS" || s === "COMPLETE" || s === "SKIPPED";
}
