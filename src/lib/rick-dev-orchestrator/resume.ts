/**
 * Resume + approve/defer/skip controls after human review.
 * Stage 2.1: approve/retry write STAGE_RUNTIME / PENDING_APPROVAL — not static roadmap.
 * defer/skip remain durable land helpers (explicit human canon edits).
 */
import type { BuildRoadmap, StageStatus } from "./contracts";
import { loadRoadmap, saveRoadmap } from "./persistence";
import { ensureCanonicalRoadmap, setStageStatus } from "./roadmap";
import { approveStageForAutomation } from "./pending-approval";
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
      const rt = await setStageRuntimeEntry(id, {
        status: "APPROVED",
        source: "resume",
      });
      roadmap = applyStageRuntimeOverlay(roadmap, rt);
      return {
        ok: true,
        text: `Retry → STAGE_RUNTIME APPROVED for ${id} (static roadmap untouched)`,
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
