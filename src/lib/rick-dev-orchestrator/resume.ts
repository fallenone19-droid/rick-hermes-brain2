/**
 * Resume + approve/defer/skip controls after human review.
 */
import type { BuildRoadmap, StageStatus } from "./contracts";
import { loadRoadmap, saveRoadmap } from "./persistence";
import { ensureCanonicalRoadmap, setStageStatus } from "./roadmap";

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
  const id =
    "stageId" in act
      ? act.stageId
      : "";
  const stage = roadmap.stages.find((s) => s.id === id);
  if (!stage) {
    return { ok: false, text: `Stage not found: ${id}`, roadmap };
  }

  switch (act.action) {
    case "approve":
    case "approve_next":
      // Explicit Michael/ChatGPT approval — allowed transition
      roadmap = setStageStatus(roadmap, id, "APPROVED");
      roadmap = {
        ...roadmap,
        currentStageId: id,
        stages: roadmap.stages.map((s) =>
          s.id === id
            ? { ...s, status: "APPROVED" as const, notes: (s.notes || "") + " | approved via resume" }
            : s,
        ),
      };
      break;
    case "retry":
      roadmap = setStageStatus(roadmap, id, "APPROVED");
      break;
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
      break;
    case "skip":
      roadmap = setStageStatus(roadmap, id, "SKIPPED");
      break;
    case "set_status":
      roadmap = setStageStatus(roadmap, id, act.status);
      break;
  }

  await saveRoadmap(roadmap);
  return {
    ok: true,
    text: `Resume action ${act.action} applied to ${id} → check roadmap`,
    roadmap,
  };
}

export async function resumeState() {
  const roadmap = (await loadRoadmap()) || (await ensureCanonicalRoadmap());
  return roadmap;
}
