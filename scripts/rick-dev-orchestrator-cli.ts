#!/usr/bin/env npx tsx
/**
 * CLI entry for development orchestrator.
 * Usage:
 *   status|next|run|resume|approve|reject|defer|stop-packet
 *   approve --approval-id=<id>   (pending approval queue)
 *   approve <stageId>            (legacy direct stage approve)
 *   reject --approval-id=<id>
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
import {
  approvePendingApproval,
  consumeApprovedApproval,
  rejectPendingApproval,
  loadPendingApproval,
} from "../src/lib/rick-dev-orchestrator/pending-approval";
import { formatAutomationStatus } from "../src/lib/rick-dev-orchestrator/automation-status";

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  switch (cmd) {
    case "status":
      console.log(await formatAutomationStatus());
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
      const approvalId = rest
        .find((a) => a.startsWith("--approval-id="))
        ?.slice("--approval-id=".length);
      if (approvalId) {
        const marked = await approvePendingApproval({
          approvalId,
          approvedBy: "michael-cli",
        });
        console.log(marked.detail);
        if (!marked.ok) process.exit(1);
        // Optionally consume immediately into roadmap APPROVED
        if (!rest.includes("--mark-only")) {
          const roadmap = await ensureCanonicalRoadmap();
          const consumed = await consumeApprovedApproval({
            approvalId,
            roadmap,
          });
          console.log(consumed.detail);
          if (!consumed.ok) process.exit(1);
        }
        break;
      }
      const id = rest[0];
      if (!id) throw new Error("approve requires stageId or --approval-id=");
      const r = await applyResumeAction({ action: "approve", stageId: id });
      console.log(r.text);
      break;
    }
    case "reject": {
      const approvalId = rest
        .find((a) => a.startsWith("--approval-id="))
        ?.slice("--approval-id=".length);
      if (!approvalId) throw new Error("reject requires --approval-id=");
      const r = await rejectPendingApproval({
        approvalId,
        rejectedBy: "michael-cli",
        reason: rest.filter((a) => !a.startsWith("--")).join(" ") || undefined,
      });
      console.log(r.detail);
      if (!r.ok) process.exit(1);
      break;
    }
    case "pending-approval": {
      console.log(JSON.stringify(await loadPendingApproval(), null, 2));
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
      console.log(await formatAutomationStatus());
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
        "Usage: status|next|run|approve|reject|defer|resume|stop-packet|pending-approval|init [--fixture] [--stage=id] [--max-stages=N] [--approval-id=id]",
      );
      process.exit(cmd ? 1 : 0);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
