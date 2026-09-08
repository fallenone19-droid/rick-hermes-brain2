/**
 * Control Deck read model — last review + automation status.
 */
import { loadRoadmap } from "@/lib/rick-dev-orchestrator/persistence";
import { ensureCanonicalRoadmap } from "@/lib/rick-dev-orchestrator/roadmap";
import { REVIEW_POLICY_VERSION } from "./contracts";
import { listRecentReviews, loadLatestReview } from "./persistence";
import { createReviewProvider } from "./review-provider";

export async function getReviewAutomationDashboard() {
  const roadmap = (await loadRoadmap()) || (await ensureCanonicalRoadmap());
  const latest = await loadLatestReview();
  const recent = await listRecentReviews(10);
  const provider = createReviewProvider();

  const bridge = roadmap.stages.find((s) => s.id === "dev-automation-bridge-stage1");
  const books4 = roadmap.stages.find((s) => s.id === "books-stage4");
  const books5 = roadmap.stages.find((s) => s.id === "books-stage5");
  const safe = roadmap.stages.find((s) => s.id === "automation-test-safe-stage");
  const money = roadmap.stages.find((s) => s.id === "automation-test-money-stage");

  return {
    policyVersion: REVIEW_POLICY_VERSION,
    provider: provider.name,
    providerConfigured: provider.name !== "unconfigured",
    lastReview: latest
      ? {
          reviewId: latest.reviewId,
          stageId: latest.stageId,
          decision: latest.decision.decision,
          humanActionRequired: latest.decision.humanActionRequired,
          mayAutoApproveNextStage: latest.decision.mayAutoApproveNextStage,
          reason: latest.decision.reason,
          at: latest.updatedAt,
          inputHash: latest.inputHash.slice(0, 16),
        }
      : null,
    recent: recent.map((r) => ({
      reviewId: r.reviewId,
      stageId: r.stageId,
      decision: r.decision.decision,
      at: r.updatedAt,
    })),
    stages: {
      booksStage4: books4
        ? {
            status: books4.status,
            reviewCompleted: !!books4.reviewCompleted,
            reviewApproved: !!books4.reviewApproved,
          }
        : null,
      booksStage5: books5
        ? { status: books5.status, approved: books5.status === "APPROVED" }
        : null,
      bridge: bridge
        ? {
            status: bridge.status,
            automatedReviewAllowed: !!bridge.automatedReviewAllowed,
          }
        : null,
      automationTestSafe: safe
        ? {
            status: safe.status,
            automatedReviewAllowed: !!safe.automatedReviewAllowed,
          }
        : null,
      automationTestMoney: money
        ? {
            status: money.status,
            moneyGate: !!money.moneyGate,
            requiresHumanReview: !!money.requiresHumanReview,
          }
        : null,
    },
    automationStatus: {
      autoContinueDefault: false,
      inventApprovals: false,
      booksStage5Blocked: books5?.status !== "APPROVED",
      moneyGateCleared: roadmap.infrastructureMoneyGateCleared,
      hardwareConfirmed: roadmap.hardwareConfirmed,
    },
    note: "Auto-review read-only. Fail closed. No spend/publish/deploy.",
  };
}
