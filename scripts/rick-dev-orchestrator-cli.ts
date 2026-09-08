#!/usr/bin/env npx tsx
/**
 * CLI entry for development orchestrator.
 * Usage: npx tsx scripts/rick-dev-orchestrator-cli.ts <status|next|run|resume|approve|defer|stop-packet>
 */
import {
  applyResumeAction,
  ensureCanonicalRoadmap,
  getStage,
  loadRuns,
  orchestratorNext,
  orchestratorStatus,
  runOrchestrator,
  __resetDevOrchestratorStore,
} from "../src/lib/rick-dev-orchestrator";
import { formatStopPacket } from "../src/lib/rick-dev-orchestrator/audit-packet";
import { persistStopPacket } from "../src/lib/rick-dev-orchestrator/audit-packet";
import type { StopPacket } from "../src/lib/rick-dev-orchestrator/contracts";

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  switch (cmd) {
    case "status":
      console.log(await orchestratorStatus());
      break;
    case "next":
      console.log(await orchestratorNext());
      break;
    case "run": {
      const stageId = rest.find((a) => a.startsWith("--stage="))?.slice(8);
      const max = Number(
        rest.find((a) => a.startsWith("--max-stages="))?.slice(13) || "1",
      );
      const r = await runOrchestrator({
        stageId,
        maxStagesPerRun: max,
        fixtureMode: rest.includes("--fixture"),
      });
      console.log(r.text);
      break;
    }
    case "approve": {
      const id = rest[0];
      if (!id) throw new Error("approve requires stageId");
      const r = await applyResumeAction({ action: "approve", stageId: id });
      console.log(r.text);
      break;
    }
    case "defer": {
      const id = rest[0];
      const reason = rest.slice(1).join(" ") || "deferred by Michael";
      if (!id) throw new Error("defer requires stageId");
      const r = await applyResumeAction({ action: "defer", stageId: id, reason });
      console.log(r.text);
      break;
    }
    case "resume": {
      console.log(await orchestratorStatus());
      console.log("\n" + (await orchestratorNext()));
      break;
    }
    case "stop-packet": {
      const runs = await loadRuns();
      const last = runs[0];
      if (!last) {
        console.log("No runs yet.");
        break;
      }
      // Re-print last report path content if present
      const roadmap = await ensureCanonicalRoadmap();
      const stage = getStage(roadmap, last.stageId);
      const packet: StopPacket = {
        stage: `${last.stageId} — ${stage?.name || ""}`,
        lane: stage?.lane || "",
        runId: last.runId,
        status: last.status,
        stageResult: last.stageResult,
        stopReason: last.stopReason || "",
        whatChanged: last.evidence.slice(0, 8),
        filesChanged: last.filesChanged,
        smokeResults: last.smokeResults.map((r) => ({
          command: r.command,
          result: r.ok ? "PASS" : "FAIL",
        })),
        auditResults: last.auditResults.map((r) => ({
          command: r.command,
          result: r.ok ? "PASS" : "FAIL",
        })),
        regressionResults: {
          security: "see run",
          autonomy: "see run",
          relevantPriorStages: "see run",
        },
        safetyState: {
          platformWrites: "DISABLED",
          autonomousSpending: "DISABLED",
          autonomousPublishing: "DISABLED",
          productionDeployment: "DISABLED",
          moneyGate: "NOT_CLEARED",
          hardwareConfirmed: false,
        },
        externalLiveAcceptance: [],
        scoresBefore: {},
        scoresAfter: {},
        scoreChanges: [],
        biggestRemainingGap: "See roadmap",
        knownBlockers: [],
        michaelActionRequired: last.michaelActionRequired,
        chatgptReviewNeeded: last.status === "REVIEW_REQUIRED" ? "YES" : "NO",
        nextStageProposed: last.nextStageProposal,
        autoContinueEligible: "NO",
        evidenceSummary: last.evidence.slice(0, 8),
      };
      const text = formatStopPacket(packet);
      console.log(text);
      await persistStopPacket(last.runId, packet);
      break;
    }
    case "init":
      await ensureCanonicalRoadmap(true);
      console.log("Canonical roadmap initialized.");
      break;
    case "reset-test":
      await __resetDevOrchestratorStore();
      console.log("Dev orchestrator store reset.");
      break;
    default:
      console.log(
        "Usage: status|next|run|approve|defer|resume|stop-packet|init [--fixture] [--stage=id] [--max-stages=N]",
      );
      process.exit(cmd ? 1 : 0);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
