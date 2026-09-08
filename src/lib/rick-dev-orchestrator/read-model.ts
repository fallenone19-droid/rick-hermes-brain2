/**
 * Control Deck / Command Center read model for development orchestrator.
 */
import { loadCheckpoint, loadRoadmap, loadRuns, loadScorecard } from "./persistence";
import { ensureCanonicalRoadmap } from "./roadmap";
import { ensureScorecard } from "./scorecard";

export async function getDevelopmentDashboard() {
  const roadmap = (await loadRoadmap()) || (await ensureCanonicalRoadmap());
  const scorecard = (await loadScorecard()) || (await ensureScorecard());
  const checkpoint = await loadCheckpoint();
  const runs = await loadRuns();
  const last = runs[0] || null;
  const approved = roadmap.stages.filter((s) => s.status === "APPROVED");
  const deferred = roadmap.stages.filter((s) => s.status === "DEFERRED");
  const blocked = runs.filter((r) => r.status === "BLOCKED").slice(0, 10);
  const needsReview = runs.filter((r) => r.status === "REVIEW_REQUIRED").slice(0, 10);
  const lastPass = runs.find((r) => r.stageResult === "PASS") || null;

  return {
    currentStageId: roadmap.currentStageId,
    currentStage: roadmap.stages.find((s) => s.id === roadmap.currentStageId) || null,
    lastPass: lastPass
      ? { stageId: lastPass.stageId, runId: lastPass.runId, at: lastPass.completedAt }
      : null,
    needsReview: needsReview.map((r) => ({
      stageId: r.stageId,
      runId: r.runId,
      stopReason: r.stopReason,
    })),
    blocked: blocked.map((r) => ({
      stageId: r.stageId,
      runId: r.runId,
      stopReason: r.stopReason,
    })),
    deferred: deferred.map((d) => ({
      id: d.id,
      reason: d.deferredReason,
      priority: d.deferredPriority,
    })),
    nextProposed: approved[0]
      ? { id: approved[0].id, name: approved[0].name }
      : null,
    lastRun: last
      ? {
          runId: last.runId,
          stageId: last.stageId,
          status: last.status,
          stopReason: last.stopReason,
        }
      : null,
    checkpoint,
    scores: scorecard.scores.map((s) => ({
      capability: s.capability,
      score: s.score,
      stage: s.lastVerifiedStage,
    })),
    safety: {
      platformWrites: "DISABLED",
      autonomousSpending: "DISABLED",
      autonomousPublishing: "DISABLED",
      productionDeployment: "DISABLED",
      hardwareConfirmed: roadmap.hardwareConfirmed,
      moneyGateCleared: roadmap.infrastructureMoneyGateCleared,
    },
    note: "Read-only development status. No production-control actions.",
    autoReview: await (async () => {
      try {
        const { getReviewAutomationDashboard } = await import(
          "@/lib/rick-dev-review/read-model"
        );
        const d = await getReviewAutomationDashboard();
        return {
          lastDecision: d.lastReview?.decision ?? null,
          lastStageId: d.lastReview?.stageId ?? null,
          provider: d.provider,
          booksStage5Blocked: d.automationStatus.booksStage5Blocked,
        };
      } catch {
        return null;
      }
    })(),
  };
}
