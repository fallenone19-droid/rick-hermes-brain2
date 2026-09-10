/**
 * Resume + approve/defer/skip controls after human review.
 * Stage 2.1: approve/retry write STAGE_RUNTIME / PENDING_APPROVAL — not static roadmap.
 * defer/skip remain durable land helpers (explicit human canon edits).
 */
import type { BuildRoadmap, StageStatus } from "./contracts";
import {
  emptyAutomationState,
  loadAutomationState,
  saveAutomationState,
} from "./automation-state";
import { loadRoadmap, saveRoadmap } from "./persistence";
import { ensureCanonicalRoadmap, setStageStatus } from "./roadmap";
import { approveStageForAutomation } from "./pending-approval";
import { clearPendingReview } from "./pending-review";
import {
  applyStageRuntimeOverlay,
  setStageRuntimeEntry,
} from "./stage-runtime";

export type ResumeAction =
  | { action: "approve"; stageId: string }
  | { action: "approve_next"; stageId: string }
  | { action: "retry"; stageId: string }
  | { action: "defer"; stageId: string; reason: string }
  | { action: "skip"; stageId: string }
  | { action: "set_status"; stageId: string; status: StageStatus };

export async function applyResumeAction(
  act: ResumeAction,
): Promise<{ ok: boolean; text: string; roadmap: BuildRoadmap }> {
  let roadmap = await ensureCanonicalRoadmap();
  const id = "stageId" in act ? act.stageId : "";
  const stage = roadmap.stages.find((s) => s.id === id);
  if (!stage) {
    return { ok: false, text: `Stage not found: ${id}`, roadmap };
  }

  switch (act.action) {
    case "approve":
    case "approve_next": {
      const r = await approveStageForAutomation({
        stageId: id,
        approvedBy: "resume-cli",
        reason: `approved via resume action ${act.action}`,
      });
      return {
        ok: r.ok,
        text: r.detail,
        roadmap,
      };
    }
    case "retry": {
      // Bounded repair resume: re-APPROVE in STAGE_RUNTIME only.
      // Clears HUMAN_REVIEW_REQUIRED / terminal NEEDS_REPAIR so automation
      // can start a NEW run. Does not erase historical FAIL runs / stop packets.
      // Does NOT mutate static roadmap status.
      const rt = await setStageRuntimeEntry(id, {
        status: "APPROVED",
        source: "resume",
        reviewCompleted: false,
        reviewApproved: false,
        completedAt: null,
        notes: `RETRY after repair — prior FAIL/NEEDS_REPAIR preserved in stage-runs; new bounded attempt authorized`,
      });
      roadmap = applyStageRuntimeOverlay(roadmap, rt);
      await clearPendingReview();
      const priorAuto = await loadAutomationState();
      await saveAutomationState(
        emptyAutomationState({
          state: "IDLE",
          currentStageId: id,
          currentStageStatus: "APPROVED",
          nextRequiredAction: "DETECT_WORK",
          // Preserve completion markers for prior wakes/runs (idempotency history).
          completionMarkers: priorAuto.completionMarkers,
          lastSuccessfulRunId: priorAuto.lastSuccessfulRunId,
          sourceCommit: priorAuto.sourceCommit,
          sourceBranch: priorAuto.sourceBranch,
        }),
      );
      return {
        ok: true,
        text: `Retry → STAGE_RUNTIME APPROVED for ${id}; automation IDLE; pending review cleared (static roadmap untouched; historical FAIL runs preserved)`,
        roadmap,
      };
    }
    case "defer":
      roadmap = {
        ...roadmap,
        stages: roadmap.stages.map((s) =>
          s.id === id
            ? {
                ...s,
                status: "DEFERRED" as const,
                deferredReason: act.reason,
              }
            : s,
        ),
      };
      await saveRoadmap(roadmap);
      break;
    case "skip":
      roadmap = setStageStatus(roadmap, id, "SKIPPED");
      await saveRoadmap(roadmap);
      break;
    case "set_status":
      roadmap = setStageStatus(roadmap, id, act.status);
      await saveRoadmap(roadmap);
      break;
  }

  return {
    ok: true,
    text: `Resume action ${act.action} applied to ${id}`,
    roadmap,
  };
}

export async function resumeState() {
  const roadmap = (await loadRoadmap()) || (await ensureCanonicalRoadmap());
  return roadmap;
}
