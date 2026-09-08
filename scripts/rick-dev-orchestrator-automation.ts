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
import {
  loadResumeState,
  mayResumeFromQuotaPause,
  resumeFromQuotaPause,
} from "../src/lib/rick-dev-orchestrator/quota-recovery";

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
  fixtureMode: boolean;
}): Promise<{ decision: string; humanActionRequired: boolean; detail: string; provider?: string }> {
  try {
    const review = await import("../src/lib/rick-dev-review");
    if (typeof review.runAutoReview !== "function") {
      return {
        decision: "HUMAN_REVIEW_REQUIRED",
        humanActionRequired: true,
        detail: "REVIEW_MODULE_INCOMPLETE",
      };
    }
    // Fixture only when --fixture or RICK_REVIEW_FIXTURE=1; otherwise OpenAI if configured.
    const useFixture =
      opts.fixtureMode ||
      process.env.RICK_REVIEW_FIXTURE === "1" ||
      process.env.RICK_REVIEW_PROVIDER?.trim().toLowerCase() === "fixture";
    const r = await review.runAutoReview({
      stageId: opts.stageId,
      runId: opts.runId,
      stopPacket: opts.packet,
      fixtureProvider: useFixture,
    });
    return {
      decision: r.decision?.decision || "HUMAN_REVIEW_REQUIRED",
      humanActionRequired: Boolean(r.decision?.humanActionRequired ?? true),
      detail: r.decision?.reason || r.text || "",
      provider: r.decision?.provider,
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
  run: Awaited<ReturnType<typeof loadRuns>>[number];
  packet: StopPacket;
  stageName: string;
  lane: string;
  reviewDecision?: string;
  stopPacketPath?: string;
}): Promise<void> {
  try {
    const n = await import("../src/lib/rick-dev-orchestrator/notifications");
    await n.notifyOnStageStop({
      run: opts.run,
      packet: opts.packet,
      stageName: opts.stageName,
      lane: opts.lane,
      stopPacketPath: opts.stopPacketPath,
      automatedReviewResult: opts.reviewDecision,
      nextStageEligibility:
        opts.reviewDecision === "APPROVE"
          ? "MODE A only — next stays PLANNED unless already APPROVED+allowedAutoContinue"
          : "STOP — human involvement or non-approve decision",
    });
  } catch (e) {
    console.warn(
      `notify skipped: ${e instanceof Error ? e.message : "unknown"}`,
    );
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

  const resume = await loadResumeState();
  if (resume) {
    const capacityAvailable = !argv.includes("--no-capacity");
    if (mayResumeFromQuotaPause(resume, { capacityAvailable })) {
      const result = await resumeFromQuotaPause({ capacityAvailable });
      console.log(
        `Resume from quota pause: ok=${result.ok} resumed=${result.resumed} — ${result.detail}`,
      );
      roadmap = await ensureCanonicalRoadmap();
    } else {
      console.log(
        `Resume-state present (${resume.stageId} / ${resume.kind}) but capacity not available — remaining PAUSED_RECOVERABLE. Exiting.`,
      );
      process.exit(0);
    }
  }

  const next = nextApprovedStage(roadmap);
  if (!next) {
    console.log("No APPROVED stage to run. Exiting successfully.");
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
    if (currentId === "books-stage6") {
      console.log("REFUSING: books-stage6 is PLANNED / NOT APPROVED — do not begin.");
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

    if (last.status === "PAUSED_RECOVERABLE") {
      console.log(
        `STOP — quota pause (${last.stopReason}). Completed work preserved. Resume-state written for next automation run.`,
      );
      break;
    }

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
      regressionResults: (() => {
        const cmds = last.regressionResults || [];
        const sec = cmds.find((c) => /cyber|security/i.test(c.command));
        const aut = cmds.find((c) => /autonomy/i.test(c.command));
        return {
          security: sec ? (sec.ok ? "PASS" : "FAIL") : "NOT_AVAILABLE",
          autonomy: aut ? (aut.ok ? "PASS" : "FAIL") : "NOT_AVAILABLE",
          relevantPriorStages: "n/a",
        };
      })(),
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

    const persisted = await persistStopPacket(last.runId, packet);

    const review = await tryAutoReview({
      stageId: last.stageId,
      runId: last.runId,
      packet,
      fixtureMode,
    });
    console.log(
      `Auto-review: ${review.decision} — ${review.detail}${
        review.provider ? ` (provider=${review.provider})` : ""
      }`,
    );

    // Discord: escalate when human involvement required (persistent dedupe in notifier).
    const escalateHuman =
      review.humanActionRequired ||
      review.decision === "HUMAN_REVIEW_REQUIRED" ||
      review.decision === "REJECT" ||
      review.decision === "NEEDS_REPAIR";

    await tryNotify({
      run: last,
      packet: escalateHuman
        ? {
            ...packet,
            michaelActionRequired: [
              ...(packet.michaelActionRequired || []),
              `RICK NEEDS MICHAEL — Automated Review: ${review.decision}`,
            ],
            chatgptReviewNeeded: escalateHuman ? "YES" : packet.chatgptReviewNeeded,
          }
        : packet,
      stageName: stage.name,
      lane: stage.lane,
      reviewDecision: review.decision,
      stopPacketPath: persisted.path,
    });

    if (
      last.status === "FAIL" ||
      last.status === "BLOCKED" ||
      escalateHuman
    ) {
      console.log("STOP — human involvement or failure.");
      break;
    }

    roadmap = await ensureCanonicalRoadmap();
    const cont = nextApprovedStage(roadmap, last.stageId);
    // Cursor handoff: only canonical next stage that is already pre-authorized.
    if (
      !cont ||
      !cont.allowedAutoContinue ||
      cont.status !== "APPROVED" ||
      cont.requiresHumanReview ||
      cont.moneyGate ||
      cont.automatedReviewAllowed === false
    ) {
      console.log("STOP — no preauthorized auto-continue (canonical stage policy).");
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
