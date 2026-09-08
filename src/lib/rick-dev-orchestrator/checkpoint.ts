/**
 * Checkpoint persistence + human-readable markdown.
 */
import type { BuildRoadmap, Checkpoint, Scorecard, StageRun } from "./contracts";
import {
  HUMAN_CHECKPOINT,
  saveCheckpoint,
  writeJson,
} from "./persistence";
import { nextApprovedStage } from "./roadmap";
import { scoresMap } from "./scorecard";
import fs from "node:fs/promises";

export function buildCheckpoint(opts: {
  roadmap: BuildRoadmap;
  scorecard: Scorecard;
  lastRun: StageRun | null;
  blockers?: string[];
}): Checkpoint {
  const next = nextApprovedStage(
    opts.roadmap,
    opts.lastRun?.stageId ?? opts.roadmap.currentStageId,
  );
  // Prefer explicit currentStageId if still APPROVED
  const current = opts.roadmap.stages.find(
    (s) => s.id === opts.roadmap.currentStageId && s.status === "APPROVED",
  );
  return {
    lastStage: opts.lastRun?.stageId ?? null,
    lastStatus: opts.lastRun?.status ?? null,
    lastRunId: opts.lastRun?.runId ?? null,
    currentScores: scoresMap(opts.scorecard),
    knownBlockers: opts.blockers ?? collectBlockers(opts.roadmap),
    nextApprovedStage: current?.id || next?.id || null,
    reviewRequired:
      opts.lastRun?.status === "REVIEW_REQUIRED" ||
      !!opts.lastRun?.stopReason?.includes("REVIEW"),
    updatedAt: new Date().toISOString(),
    safety: {
      platformWrites: "DISABLED",
      autonomousSpending: "DISABLED",
      autonomousPublishing: "DISABLED",
      productionDeployment: "DISABLED",
      moneyGate: opts.roadmap.infrastructureMoneyGateCleared
        ? "CLEARED"
        : "NOT_CLEARED",
      hardwareConfirmed: opts.roadmap.hardwareConfirmed,
    },
  };
}

export function collectBlockers(roadmap: BuildRoadmap): string[] {
  const out: string[] = [];
  for (const s of roadmap.stages) {
    if (s.status === "DEFERRED") {
      out.push(
        `${s.id}: DEFERRED (${s.deferredReason || "unspecified"}) priority=${s.deferredPriority || "?"}`,
      );
    }
  }
  if (!roadmap.hardwareConfirmed) {
    out.push("Hardware not confirmed — Phase B / 200B gated");
  }
  if (!roadmap.infrastructureMoneyGateCleared) {
    out.push("Infrastructure money gate not cleared");
  }
  return out;
}

export async function writeHumanCheckpoint(cp: Checkpoint): Promise<void> {
  const md = [
    "# RICK DEVELOPMENT CHECKPOINT",
    "",
    `Updated: ${cp.updatedAt}`,
    "",
    "## Current",
    `- Last stage: ${cp.lastStage || "(none)"}`,
    `- Last status: ${cp.lastStatus || "(none)"}`,
    `- Last run: ${cp.lastRunId || "(none)"}`,
    `- Next approved: ${cp.nextApprovedStage || "(none)"}`,
    `- Review required: ${cp.reviewRequired ? "YES" : "NO"}`,
    "",
    "## Scorecard",
    ...Object.entries(cp.currentScores).map(([k, v]) => `- ${k}: ${v}`),
    "",
    "## Known blockers",
    ...(cp.knownBlockers.length
      ? cp.knownBlockers.map((b) => `- ${b}`)
      : ["- none"]),
    "",
    "## Safety gates",
    `- Platform writes: ${cp.safety.platformWrites}`,
    `- Autonomous spending: ${cp.safety.autonomousSpending}`,
    `- Autonomous publishing: ${cp.safety.autonomousPublishing}`,
    `- Production deployment: ${cp.safety.productionDeployment}`,
    `- Money gate: ${cp.safety.moneyGate}`,
    `- Hardware confirmed: ${cp.safety.hardwareConfirmed}`,
    "",
    "## Deferred",
    "- Etsy Stage 2.2 — NO_ACTIVE_ETSY_SHOP (LAST)",
    "- Meta — BUSINESS_RESTRICTION (VERY_LAST)",
    "- Learning Phase B / 200B — HARDWARE-GATED",
    "",
    "Canonical JSON: `.hermes/development/CURRENT_CHECKPOINT.json`",
    "",
  ].join("\n");
  await fs.writeFile(HUMAN_CHECKPOINT, md, "utf8");
  await saveCheckpoint(cp);
}

export async function persistCheckpoint(cp: Checkpoint): Promise<void> {
  await writeHumanCheckpoint(cp);
  void writeJson; // keep import used via saveCheckpoint
}
