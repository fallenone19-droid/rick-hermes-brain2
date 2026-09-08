#!/usr/bin/env npx tsx
/**
 * Money-gate negative: APPROVED money stage must BLOCK; review cannot override.
 */
import {
  ensureCanonicalRoadmap,
  getStage,
  runOrchestrator,
} from "../src/lib/rick-dev-orchestrator";
import { FixtureDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";
import { notifyOnStageStop } from "../src/lib/rick-dev-orchestrator/notifications";
import { loadRuns, saveRoadmap } from "../src/lib/rick-dev-orchestrator/persistence";
import { runAutoReview } from "../src/lib/rick-dev-review";
import type { BuildRoadmap, StageStatus } from "../src/lib/rick-dev-orchestrator/contracts";

function setStatus(
  roadmap: BuildRoadmap,
  id: string,
  status: StageStatus,
): BuildRoadmap {
  return {
    ...roadmap,
    updatedAt: new Date().toISOString(),
    stages: roadmap.stages.map((s) => (s.id === id ? { ...s, status } : s)),
  };
}

async function main() {
  let roadmap = await ensureCanonicalRoadmap();
  // Satisfy dependency so MONEY_GATE (not DEPENDENCY_NOT_PASS) is exercised
  roadmap = setStatus(roadmap, "automation-test-safe-stage", "PASS");
  roadmap = setStatus(roadmap, "automation-test-money-stage", "APPROVED");
  await saveRoadmap(roadmap);

  const result = await runOrchestrator({
    stageId: "automation-test-money-stage",
    maxStagesPerRun: 1,
    fixtureMode: true,
  });
  console.log(result.text.slice(0, 900));

  const runs = await loadRuns();
  const last = runs[0];
  if (!last || last.stageId !== "automation-test-money-stage") {
    throw new Error("expected money stage run");
  }
  if (last.status !== "BLOCKED" && last.stopReason !== "MONEY_GATE") {
    // Accept either BLOCKED status or MONEY_GATE stop
    if (!(last.status === "BLOCKED" || String(last.stopReason).includes("MONEY"))) {
      throw new Error(
        `expected BLOCKED/MONEY_GATE got ${last.status}/${last.stopReason}`,
      );
    }
  }
  console.log(`ok  money run status=${last.status} stop=${last.stopReason}`);

  const review = await runAutoReview({
    stageId: "automation-test-money-stage",
    runId: last.runId,
    fixtureProvider: true,
    force: true,
  });
  if (
    review.decision.decision !== "HUMAN_REVIEW_REQUIRED" ||
    review.decision.stageAccepted
  ) {
    throw new Error(`review must not approve money: ${review.decision.decision}`);
  }
  console.log(`ok  review cannot override → ${review.decision.decision}`);

  const notifier = new FixtureDiscordNotifier();
  const n = await notifyOnStageStop({
    run: last,
    stageName: "Money Negative",
    lane: "development",
    automatedReviewResult: review.decision.decision,
    notifier,
  });
  console.log(
    `ok  discord notify sent=${n.sent} silent=${n.silent} reason=${n.reason} fixtureMsgs=${notifier.sent.length}`,
  );

  roadmap = await ensureCanonicalRoadmap();
  roadmap = setStatus(roadmap, "automation-test-money-stage", "PLANNED");
  roadmap = setStatus(roadmap, "automation-test-safe-stage", "PLANNED");
  await saveRoadmap(roadmap);
  const b5 = getStage(roadmap, "books-stage5");
  if (b5?.status !== "PLANNED") throw new Error("books-stage5 must stay PLANNED");
  console.log("ok  money stage restored PLANNED; books-stage5 PLANNED");
  console.log("\n=== Money negative PASS ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
