#!/usr/bin/env npx tsx
/**
 * Register autonomous-roadmap-execution-mvp-discord-human-gate into canonical roadmap.
 * Does NOT erase Night Shift history. Does NOT open BOG / Decision D.
 * Writes OWNER_PRIORITY.json durable projection (not blind ACTIVE-PHASE rewrite).
 */
import fs from "node:fs";
import path from "node:path";
import {
  ensureCanonicalRoadmap,
  getStage,
} from "../src/lib/rick-dev-orchestrator/roadmap";
import {
  loadCheckpoint,
  saveCheckpoint,
  saveRoadmap,
  saveStageSpec,
  DEV_ROOT,
} from "../src/lib/rick-dev-orchestrator/persistence";
import { writeAtomicJson } from "../src/lib/rick-dev-orchestrator/atomic";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import type { RoadmapStage, StageSpec } from "../src/lib/rick-dev-orchestrator/contracts";

const STAGE_ID = "autonomous-roadmap-execution-mvp-discord-human-gate";

async function main(): Promise<void> {
  if (BUSINESS_OPERATIONS_GATE !== true) {
    throw new Error("BOG_MUST_REMAIN_CLOSED");
  }

  const roadmap = await ensureCanonicalRoadmap(false);
  const specPath = path.join(
    process.cwd(),
    ".hermes/development/stages",
    `${STAGE_ID}.json`,
  );
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8")) as StageSpec;
  await saveStageSpec(spec);

  const stage: RoadmapStage = {
    id: STAGE_ID,
    name: spec.name,
    lane: "development",
    status: "APPROVED",
    sequence: 9000,
    dependsOn: ["rick-control-center-stage1"],
    reviewAfter: true,
    allowedAutoContinue: true,
    hardwareGate: false,
    externalSetupGate: true,
    moneyGate: false,
    autoApprovalEligible: false,
    autoMergeEligible: false,
    humanGate: true,
    requiresHumanReview: true,
    automatedReviewAllowed: true,
    smokeCommands: spec.smokeCommands,
    auditCommands: spec.auditCommands,
    regressionCommands: spec.regressionCommands,
    stopConditions: [],
    stageSpecRef: `stages/${STAGE_ID}.json`,
    notes:
      "Owner priority MVP. Discord CURRENT. Live #ricks-approvals dispatch WAITING_EXTERNAL_DEPENDENCY until channel ID verified. Do not start Slice 2 / Roadmap #11 first.",
  };

  const existing = getStage(roadmap, STAGE_ID);
  if (existing) {
    roadmap.stages = roadmap.stages.map((s) =>
      s.id === STAGE_ID ? { ...existing, ...stage } : s,
    );
  } else {
    roadmap.stages.push(stage);
  }
  roadmap.currentStageId = STAGE_ID;
  roadmap.updatedAt = new Date().toISOString();
  await saveRoadmap(roadmap);

  const ownerPriority = {
    schemaVersion: 1,
    kind: "owner_priority_v1",
    current_priority: "AUTONOMOUS_ROADMAP_EXECUTION_MVP_PLUS_DISCORD_HUMAN_GATE",
    stage_id: STAGE_ID,
    status: "IN_PROGRESS_SLICE_A",
    night_shift_history: "PRESERVED",
    active_phase_blind_overwrite: "NO",
    discord_current: true,
    human_gate_channel_name: "#ricks-approvals",
    human_gate_channel_id: null,
    human_gate_channel_verified: false,
    live_gate_dispatch: "WAITING_EXTERNAL_DEPENDENCY",
    business_operations_gate: "CLOSED",
    live_authority_decision_d: "NOT_AUTHORIZED",
    hourly_unattended_polling: "OFF",
    slice_2_started: false,
    roadmap_11_started: false,
    updated_at: new Date().toISOString(),
  };
  await writeAtomicJson(
    path.join(DEV_ROOT, "OWNER_PRIORITY.json"),
    ownerPriority,
  );

  const cp = await loadCheckpoint();
  if (cp) {
    cp.notes = [
      ...(cp.notes || []).filter(
        (n) => !String(n).startsWith("OWNER_PRIORITY="),
      ),
      `OWNER_PRIORITY=${STAGE_ID}`,
    ];
    await saveCheckpoint(cp);
  }

  console.log(`MVP_STAGE_REGISTERED=${STAGE_ID}`);
  console.log("OWNER_PRIORITY_WRITTEN=YES");
  console.log("NIGHT_SHIFT_HISTORY=PRESERVED");
  console.log("BUSINESS_OPERATIONS_GATE=CLOSED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
