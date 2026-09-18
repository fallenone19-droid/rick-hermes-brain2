/**
 * Build ReviewRequest from stage run + stop packet + roadmap.
 */
import { createHash, randomUUID } from "node:crypto";
import type {
  BuildRoadmap,
  CommandResult,
  RoadmapStage,
  StageRun,
  StageSpec,
  StopPacket,
} from "@/lib/rick-dev-orchestrator/contracts";
import { getStage } from "@/lib/rick-dev-orchestrator/roadmap";
import {
  REVIEW_POLICY_VERSION,
  type ReviewRequest,
} from "./contracts";

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",")}}`;
}

/** Hash review inputs — never include secrets/env. */
export function hashReviewRequest(req: Omit<ReviewRequest, "reviewId"> | ReviewRequest): string {
  const { reviewId: _id, ...rest } = req as ReviewRequest;
  void _id;
  return createHash("sha256").update(stableStringify(rest)).digest("hex");
}

export function buildReviewRequest(opts: {
  stage: RoadmapStage;
  run?: StageRun | null;
  stopPacket?: StopPacket | null;
  roadmap: BuildRoadmap;
  stageSpec?: StageSpec | null;
  reviewId?: string;
}): ReviewRequest {
  const { stage, run, stopPacket, roadmap, stageSpec } = opts;
  const sorted = [...roadmap.stages].sort((a, b) => a.sequence - b.sequence);
  const next =
    sorted.find((s) => s.sequence > stage.sequence) || null;

  const smokeResults =
    run?.smokeResults ||
    stopPacket?.smokeResults ||
    [];
  const auditResults =
    run?.auditResults ||
    stopPacket?.auditResults ||
    [];
  const regressionResults =
    run?.regressionResults ||
    stopPacket?.regressionResults || {
      security: "UNKNOWN",
      autonomy: "UNKNOWN",
      relevantPriorStages: "n/a",
    };

  const securityState =
    typeof regressionResults === "object" &&
    !Array.isArray(regressionResults) &&
    "security" in regressionResults
      ? String(regressionResults.security)
      : stopPacket?.regressionResults?.security || "UNKNOWN";

  const autonomyState =
    typeof regressionResults === "object" &&
    !Array.isArray(regressionResults) &&
    "autonomy" in regressionResults
      ? String(regressionResults.autonomy)
      : stopPacket?.regressionResults?.autonomy || "UNKNOWN";

  return {
    reviewId: opts.reviewId || `rev_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
    stageId: stage.id,
    stageName: stage.name,
    lane: stage.lane,
    runId: run?.runId || stopPacket?.runId || "unknown-run",
    stageSpec: stageSpec || null,
    stopPacket: stopPacket || null,
    smokeResults: smokeResults as CommandResult[] | Array<{ command: string; result: string }>,
    auditResults: auditResults as CommandResult[] | Array<{ command: string; result: string }>,
    regressionResults,
    securityState,
    autonomyState,
    filesChangedSummary: (
      run?.filesChanged ||
      stopPacket?.filesChanged ||
      []
    ).slice(0, 80),
    scoresBefore: stopPacket?.scoresBefore || {},
    scoresProposed: stopPacket?.scoresAfter || {},
    knownBlockers: stopPacket?.knownBlockers || [],
    stageFlags: {
      automatedReviewAllowed: stage.automatedReviewAllowed,
      requiresHumanReview: stage.requiresHumanReview,
      moneyGate: stage.moneyGate,
      hardwareGate: stage.hardwareGate,
      externalSetupGate: stage.externalSetupGate,
      reviewAfter: stage.reviewAfter,
    },
    roadmapState: {
      roadmapVersion: roadmap.roadmapVersion,
      currentStageId: roadmap.currentStageId,
      hardwareConfirmed: roadmap.hardwareConfirmed,
      infrastructureMoneyGateCleared: roadmap.infrastructureMoneyGateCleared,
      stageStatuses: roadmap.stages.map((s) => ({ id: s.id, status: s.status })),
    },
    nextPlannedStage: next
      ? {
          id: next.id,
          status: next.status,
          allowedAutoContinue: next.allowedAutoContinue,
          automatedReviewAllowed: next.automatedReviewAllowed,
          requiresHumanReview: next.requiresHumanReview,
          moneyGate: next.moneyGate,
        }
      : null,
    reviewPolicyVersion: REVIEW_POLICY_VERSION,
  };
}

export function findStageOrThrow(roadmap: BuildRoadmap, stageId: string): RoadmapStage {
  const s = getStage(roadmap, stageId);
  if (!s) throw new Error(`Stage not found: ${stageId}`);
  return s;
}
