/**
 * Apply review decisions to STAGE_RUNTIME overlay — never invent future approvals.
 * Stage 2.1 final: does NOT mutate static RICK_BUILD_ROADMAP.json mid-wake.
 *
 * MODE A: APPROVE completed stage → reviewCompleted/reviewApproved
 * MODE B: continue only if next already APPROVED + allowedAutoContinue +
 *         automatedReviewAllowed + no human gate
 */
import type { BuildRoadmap, RoadmapStage } from "@/lib/rick-dev-orchestrator/contracts";
import { getStage } from "@/lib/rick-dev-orchestrator/roadmap";
import {
  applyStageRuntimeOverlay,
  loadStageRuntime,
  setStageRuntimeEntry,
} from "@/lib/rick-dev-orchestrator/stage-runtime";
import type { ReviewDecision } from "./contracts";
import { automatedReviewAllowed, forceHumanReview } from "./review-policy";

export type ApplyReviewResult = {
  roadmap: BuildRoadmap;
  applied: boolean;
  mode: "A" | "B" | "NONE";
  detail: string;
  nextStageContinued: string | null;
};

function touch(roadmap: BuildRoadmap): BuildRoadmap {
  return { ...roadmap, updatedAt: new Date().toISOString() };
}

function updateStage(
  roadmap: BuildRoadmap,
  id: string,
  patch: Partial<RoadmapStage>,
): BuildRoadmap {
  return touch({
    ...roadmap,
    stages: roadmap.stages.map((s) => (s.id === id ? { ...s, ...patch } : s)),
  });
}

/**
 * Apply a validated ReviewDecision.
 * REJECT / NEEDS_REPAIR / HUMAN_REVIEW_REQUIRED → record state, do not approve.
 * Never promotes PLANNED → APPROVED for arbitrary future stages.
 */
export async function applyReviewDecision(opts: {
  roadmap: BuildRoadmap;
  decision: ReviewDecision;
  persist?: boolean;
}): Promise<ApplyReviewResult> {
  let roadmap = opts.roadmap;
  const d = opts.decision;
  const stage = getStage(roadmap, d.stageId);
  if (!stage) {
    return {
      roadmap,
      applied: false,
      mode: "NONE",
      detail: `Stage not found: ${d.stageId}`,
      nextStageContinued: null,
    };
  }

  if (d.decision === "APPROVE" && d.stageAccepted) {
    // MODE A — mark completed stage reviewed/approved (does not approve N+1)
    roadmap = updateStage(roadmap, stage.id, {
      reviewCompleted: true,
      reviewApproved: true,
      notes: `${stage.notes || ""} | auto-review APPROVE ${d.reviewId}`.trim(),
    });

    // MODE B — only if next already APPROVED + allowedAutoContinue + auto review ok
    const sorted = [...roadmap.stages].sort((a, b) => a.sequence - b.sequence);
    const next = sorted.find((s) => s.sequence > stage.sequence) || null;
    let nextStageContinued: string | null = null;
    let mode: "A" | "B" = "A";
    let detail = `MODE A: marked ${stage.id} reviewCompleted+reviewApproved`;

    if (
      d.mayAutoApproveNextStage &&
      next &&
      next.status === "APPROVED" &&
      next.allowedAutoContinue &&
      automatedReviewAllowed(next) &&
      !forceHumanReview(next)
    ) {
      // Do NOT invent approval — next is already APPROVED; record continue eligibility only
      mode = "B";
      nextStageContinued = next.id;
      roadmap = {
        ...roadmap,
        currentStageId: next.id,
      };
      detail = `${detail}; MODE B: next ${next.id} already APPROVED+allowedAutoContinue`;
    } else if (next && next.status !== "APPROVED") {
      detail = `${detail}; next ${next.id} stays ${next.status} (not invented)`;
    }

    if (opts.persist !== false) {
      const existingRt = await loadStageRuntime();
      const prior = existingRt.stages[stage.id];
      const merged = getStage(roadmap, stage.id)!;
      // Never downgrade a terminal/runtime status back to static PLANNED.
      const keepStatus =
        prior?.status === "PASS" ||
        prior?.status === "COMPLETE" ||
        prior?.status === "FAIL" ||
        prior?.status === "RUNNING" ||
        prior?.status === "VERIFYING" ||
        merged.status === "PASS" ||
        merged.status === "COMPLETE" ||
        merged.status === "FAIL"
          ? prior?.status &&
            ["PASS", "COMPLETE", "FAIL", "RUNNING", "VERIFYING"].includes(
              prior.status,
            )
            ? prior.status
            : merged.status
          : merged.status;
      await setStageRuntimeEntry(
        stage.id,
        {
          status: keepStatus,
          source: "review",
          notes: merged.notes,
          reviewCompleted: true,
          reviewApproved: true,
          lastRunId: prior?.lastRunId,
          completedAt: prior?.completedAt,
        },
        { currentStageId: roadmap.currentStageId },
      );
      const rt = await loadStageRuntime();
      roadmap = applyStageRuntimeOverlay(opts.roadmap, rt);
      if (nextStageContinued) {
        roadmap = { ...roadmap, currentStageId: nextStageContinued };
      }
    }
    return {
      roadmap,
      applied: true,
      mode,
      detail: `${detail} (STAGE_RUNTIME; static roadmap untouched)`,
      nextStageContinued,
    };
  }

  // REJECT / NEEDS_REPAIR / HUMAN_REVIEW_REQUIRED — do not approve; record state
  const flag =
    d.decision === "REJECT"
      ? "auto-review REJECT"
      : d.decision === "NEEDS_REPAIR"
        ? "auto-review NEEDS_REPAIR"
        : "auto-review HUMAN_REVIEW_REQUIRED";

  const notes = `${stage.notes || ""} | ${flag} ${d.reviewId}: ${d.reason}`.trim();
  roadmap = updateStage(roadmap, stage.id, {
    reviewCompleted: true,
    reviewApproved: false,
    notes,
  });

  if (opts.persist !== false) {
    const existingRt = await loadStageRuntime();
    const prior = existingRt.stages[stage.id];
    const keepStatus =
      prior?.status &&
      ["PASS", "COMPLETE", "FAIL", "RUNNING", "VERIFYING", "APPROVED"].includes(
        prior.status,
      )
        ? prior.status
        : stage.status;
    await setStageRuntimeEntry(stage.id, {
      status: keepStatus,
      source: "review",
      notes,
      reviewCompleted: true,
      reviewApproved: false,
      lastRunId: prior?.lastRunId,
      completedAt: prior?.completedAt,
    });
    const rt = await loadStageRuntime();
    roadmap = applyStageRuntimeOverlay(opts.roadmap, rt);
  }
  return {
    roadmap,
    applied: true,
    mode: "NONE",
    detail: `Recorded ${d.decision} without approving (STAGE_RUNTIME)`,
    nextStageContinued: null,
  };
}
