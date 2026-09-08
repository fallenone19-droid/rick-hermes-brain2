#!/usr/bin/env npx tsx
/**
 * Cursor Automation entrypoint.
 * Policy authority remains Development Orchestrator + Auto-Review Bridge.
 *
 *   npm run dev-orchestrator:automation
 *   npm run dev-orchestrator:automation -- --max-stages=1 --fixture
 */
import { createHash } from "node:crypto";
import {
  ensureCanonicalRoadmap,
  getStage,
  nextApprovedStage,
  runOrchestrator,
} from "../src/lib/rick-dev-orchestrator";
import { formatStopPacket, persistStopPacket } from "../src/lib/rick-dev-orchestrator/audit-packet";
import type { StopPacket } from "../src/lib/rick-dev-orchestrator/contracts";
import { loadRuns } from "../src/lib/rick-dev-orchestrator/persistence";

const DEFAULT_MAX = 1;
const HARD_CAP = 3;

function parseMax(argv: string[]): number {
  const raw = argv.find((a) => a.startsWith("--max-stages="))?.slice(13);
  const n = raw ? Number(raw) : DEFAULT_MAX;
  if (!Number.isFinite(n) || n < 1) return DEFAULT_MAX;
  return Math.min(Math.floor(n), HARD_CAP);
}

async function tryAutoReview(opts: {
  stageId: string;
  runId: string;
  packet: StopPacket;
}): Promise<{ decision: string; humanActionRequired: boolean; detail: string }> {
  try {
    const review = await import("../src/lib/rick-dev-review");
    if (typeof review.runAutoReview !== "function") {
      return {
        decision: "HUMAN_REVIEW_REQUIRED",
        humanActionRequired: true,
        detail: "REVIEW_MODULE_INCOMPLETE",
      };
    }
    const r = await review.runAutoReview({
      stageId: opts.stageId,
      runId: opts.runId,
      stopPacket: opts.packet,
      fixtureProvider: true,
    });
    return {
      decision: r.decision?.decision || "HUMAN_REVIEW_REQUIRED",
      humanActionRequired: Boolean(r.decision?.humanActionRequired ?? true),
      detail: r.decision?.reason || r.text || "",
    };
  } catch (e) {
    return {
      decision: "HUMAN_REVIEW_REQUIRED",
      humanActionRequired: true,
      detail: `REVIEW_FAILED: ${(e as Error).message}`,
    };
  }
}

async function tryNotify(opts: {
  stageId: string;
  runId: string;
  packet: StopPacket;
  reviewDecision?: string;
}): Promise<void> {
  try {
    const n = await import("../src/lib/rick-dev-orchestrator/notifications");
    if (typeof n.notifyFromStopPacket === "function") {
      await n.notifyFromStopPacket({
        stageId: opts.stageId,
        runId: opts.runId,
        packet: opts.packet,
        automatedReviewResult: opts.reviewDecision,
      });
    }
  } catch {
    // Notifications optional until Stage 1 port lands
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const maxStages = parseMax(argv);
  const fixtureMode = argv.includes("--fixture");

  console.log("=== Rick Development Orchestrator — Automation ===");
  console.log(`maxStagesPerAutomationRun=${maxStages} (hardCap=${HARD_CAP})`);
  console.log("policy: orchestrator remains canonical authority");

  let roadmap = await ensureCanonicalRoadmap();
  const next = nextApprovedStage(roadmap);
  if (!next) {
    console.log("No APPROVED stage to run. Exiting successfully.");
    process.exit(0);
  }

  if (next.id === "books-stage5") {
    console.log("REFUSING: books-stage5 is not to be started by this bridge.");
    process.exit(0);
  }

  console.log(`Next approved: ${next.id} (${next.name})`);

  let stagesRun = 0;
  let currentId: string | undefined = next.id;

  while (currentId && stagesRun < maxStages) {
    const stage = getStage(roadmap, currentId);
    if (!stage || stage.status !== "APPROVED") {
      console.log(`Stop: ${currentId} not APPROVED`);
      break;
    }
    if (stage.moneyGate || stage.requiresHumanReview) {
      console.log(`Stop: ${currentId} requires human / money gate — not auto-run`);
      break;
    }

    const result = await runOrchestrator({
      stageId: currentId,
      maxStagesPerRun: 1,
      fixtureMode,
    });
    stagesRun += 1;
    console.log(result.text);

    const runs = await loadRuns();
    const last = runs[0];
    if (!last) break;

    // Rebuild packet from last run for review/notify
    const packet: StopPacket = {
      stage: `${last.stageId} — ${stage.name}`,
      lane: stage.lane,
      runId: last.runId,
      status: last.status,
      stageResult: last.stageResult,
      stopReason: String(last.stopReason || ""),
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

    await persistStopPacket(last.runId, packet);

    const review = await tryAutoReview({
      stageId: last.stageId,
      runId: last.runId,
      packet,
    });
    console.log(`Auto-review: ${review.decision} — ${review.detail}`);

    await tryNotify({
      stageId: last.stageId,
      runId: last.runId,
      packet,
      reviewDecision: review.decision,
    });

    if (
      last.status === "FAIL" ||
      last.status === "BLOCKED" ||
      review.humanActionRequired ||
      review.decision === "HUMAN_REVIEW_REQUIRED" ||
      review.decision === "REJECT" ||
      review.decision === "NEEDS_REPAIR"
    ) {
      console.log("STOP — human involvement or failure.");
      break;
    }

    roadmap = await ensureCanonicalRoadmap();
    const cont = nextApprovedStage(roadmap, last.stageId);
    if (
      !cont ||
      !cont.allowedAutoContinue ||
      cont.status !== "APPROVED" ||
      cont.requiresHumanReview ||
      cont.moneyGate
    ) {
      console.log("STOP — no preauthorized auto-continue.");
      break;
    }
    currentId = cont.id;
  }

  console.log(`Automation complete. stagesRun=${stagesRun}`);
  // fingerprint for idempotency diagnostics (no secrets)
  console.log(
    `session=${createHash("sha256").update(String(Date.now())).digest("hex").slice(0, 12)}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
