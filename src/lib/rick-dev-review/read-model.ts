/**
 * Control Deck read model — last review + OpenAI reviewer + automation status.
 */
import { loadRoadmap } from "@/lib/rick-dev-orchestrator/persistence";
import { ensureCanonicalRoadmap, nextApprovedStage } from "@/lib/rick-dev-orchestrator/roadmap";
import { REVIEW_POLICY_VERSION } from "./contracts";
import { listRecentReviews, loadLatestReview } from "./persistence";
import { openaiReviewerConnectionStatus } from "./providers/openai-review-provider";
import { getReviewBudgetSnapshot } from "./review-budget";
import { createReviewProvider } from "./review-provider";

export async function getReviewAutomationDashboard() {
  const roadmap = (await loadRoadmap()) || (await ensureCanonicalRoadmap());
  const latest = await loadLatestReview();
  const recent = await listRecentReviews(10);
  const provider = createReviewProvider();
  const openai = openaiReviewerConnectionStatus();
  const budget = await getReviewBudgetSnapshot();
  const nextApproved = nextApprovedStage(roadmap);

  const bridge = roadmap.stages.find((s) => s.id === "dev-automation-bridge-stage1");
  const books4 = roadmap.stages.find((s) => s.id === "books-stage4");
  const books5 = roadmap.stages.find((s) => s.id === "books-stage5");
  const books6 = roadmap.stages.find((s) => s.id === "books-stage6");
  const safe = roadmap.stages.find((s) => s.id === "automation-test-safe-stage");
  const money = roadmap.stages.find((s) => s.id === "automation-test-money-stage");

  const automationFlag =
    process.env.RICK_DEV_AUTOMATION === "1" ||
    process.env.RICK_DEV_AUTOMATION === "ENABLED";

  let automation: "RUNNING" | "IDLE" | "PAUSED" | "DISABLED" = "DISABLED";
  if (automationFlag) {
    if (latest?.decision?.reason?.includes("PAUSED_RECOVERABLE")) {
      automation = "PAUSED";
    } else {
      automation = "IDLE";
    }
  }

  const validationResult =
    latest?.validationResult ||
    (latest?.decision?.decision === "APPROVE" ? "PASS" : latest ? "BLOCKED" : null);

  return {
    policyVersion: REVIEW_POLICY_VERSION,
    provider: provider.name,
    providerConfigured: provider.name !== "unconfigured",
    openaiReviewer: {
      status: openai.status,
      detail: openai.detail,
      model: openai.model,
      secret: openai.secret,
    },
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
          provider: latest.provider || latest.decision.provider,
          model: latest.model || latest.decision.model || null,
          validationResult,
        }
      : null,
    deterministicValidation: validationResult,
    humanReviewRequired: latest
      ? latest.decision.humanActionRequired
        ? "YES"
        : "NO"
      : null,
    nextApprovedStage: nextApproved
      ? { id: nextApproved.id, name: nextApproved.name, status: nextApproved.status }
      : null,
    automation,
    budget,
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
      booksStage6: books6
        ? { status: books6.status, planned: books6.status === "PLANNED" }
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
      booksStage5Blocked: books5?.status !== "APPROVED" && books5?.status !== "PASS" && books5?.status !== "COMPLETE",
      booksStage6Blocked: books6?.status !== "APPROVED",
      moneyGateCleared: roadmap.infrastructureMoneyGateCleared,
      hardwareConfirmed: roadmap.hardwareConfirmed,
    },
    note: "Auto-review read-only. Fail closed. No spend/publish/deploy. Books Stage 6 PLANNED.",
  };
}
