#!/usr/bin/env npx tsx
/**
 * PR #77 post-merge mechanical closeout for rick-agent-collaboration-stage1.
 * Advances next pointer to control-center-stage3 but leaves CONTROLLER WAITING_HUMAN
 * with MERGE_CREDENTIAL_PERMISSION_REQUIRED — do NOT start CC3.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  runMechanicalCloseout,
  hashDurableState,
  rejectCallerSuppliedPatch,
  type DurableStateSnapshot,
  type CloseoutEvidence,
  type SuccessorSelection,
  type MechanicalCloseoutPatch,
} from "../src/lib/rick-mechanical-post-merge-bookkeeping";
import {
  ensureCanonicalRoadmap,
  getStage,
} from "../src/lib/rick-dev-orchestrator/roadmap";
import {
  saveRoadmap,
  saveCheckpoint,
  loadCheckpoint,
} from "../src/lib/rick-dev-orchestrator/persistence";
import {
  loadControllerState,
  saveControllerState,
  recordStagePassAndAudit,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { writeRickRunHandoff } from "../src/lib/rick-development-supervisor/run-handoff";
import { createDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";

const PR = 77;
const STAGE_ID = "rick-agent-collaboration-stage1";
const SUCCESSOR = "rick-control-center-stage3-task-command-live-execution";
const REVIEW_ID = "sup_f54bbc4f96017e90";
const APPROVED_HASH =
  "deb9e0ce13a85ddd74ec4d4b7526e56475351405a99c1816d00bedd0b72ad19c";
const MERGE_COMMIT = "8bcaacefab6537172e24a92b79431adc02b02c06";
const REVIEWED_TIP = "5e3673732437e2176290ca1f95085d3d6c308bc4";
const OPENAI_MODEL = "gpt-4.1-mini-2025-04-14";

function must(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function applyPatchToDisk(patch: MechanicalCloseoutPatch): void {
  const roadmap = JSON.parse(
    fs.readFileSync(".hermes/development/RICK_BUILD_ROADMAP.json", "utf8"),
  );
  const controller = JSON.parse(
    fs.readFileSync(".hermes/development/AUTONOMOUS_CONTROLLER.json", "utf8"),
  );
  const checkpoint = JSON.parse(
    fs.readFileSync(".hermes/development/CURRENT_CHECKPOINT.json", "utf8"),
  );

  for (const op of patch.files) {
    if (op.path === "AUTONOMOUS_CONTROLLER.json" && op.op === "update_fields") {
      Object.assign(controller, op.fields);
      continue;
    }
    if (op.path === "CURRENT_CHECKPOINT.json" && op.op === "update_fields") {
      Object.assign(checkpoint, op.fields);
      checkpoint.knownBlockers = [
        "ENUM:DEFERRED:learning-system-phase-b",
        "ENUM:DEFERRED:etsy-stage2-2",
        "ENUM:DEFERRED:meta-live-acceptance",
        "ENUM:DEFERRED:hardware-not-confirmed",
        "ENUM:DEFERRED:infrastructure-money-gate",
        "ENUM:BOG_CLOSED",
        "ENUM:BOG_STAGE_SENSITIVE_PLANNED",
        "ENUM:MERGE_CREDENTIAL_PERMISSION_REQUIRED",
      ];
      continue;
    }
    if (
      op.path === "RICK_BUILD_ROADMAP.json" &&
      op.op === "update_existing_stage_and_pointer"
    ) {
      const st = roadmap.stages.find((s: { id: string }) => s.id === op.stageId);
      must(Boolean(st), `stage ${op.stageId} missing`);
      Object.assign(st, op.stageFields);
      roadmap.currentStageId = op.currentStageId;
      continue;
    }
    if (op.op === "write_exact" && op.path.endsWith("AUDIT.json")) {
      const dir = path.join(".hermes/development", path.dirname(op.path));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(".hermes/development", op.path),
        JSON.stringify(op.content, null, 2) + "\n",
      );
      continue;
    }
    if (op.op === "write_exact" && op.path.endsWith("AUDIT.md")) {
      const dir = path.join(".hermes/development", path.dirname(op.path));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(".hermes/development", op.path),
        String(op.content) + "\n",
      );
      continue;
    }
    if (op.op === "write_exact_copy") {
      const full = path.join(".hermes/development", op.path);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, JSON.stringify(op.content, null, 2) + "\n");
      continue;
    }
    if (op.path === "ACTIVE-PHASE.md" && op.op === "status_projection") {
      const ap = fs.readFileSync("rick/ACTIVE-PHASE.md", "utf8");
      const block = op.projectionLines.join("\n");
      let next = ap.includes("<!-- MECHANICAL_STATUS_PROJECTION -->")
        ? ap.replace(
            /<!-- MECHANICAL_STATUS_PROJECTION -->[\s\S]*?<!-- \/MECHANICAL_STATUS_PROJECTION -->/,
            block,
          )
        : `${block}\n\n${ap}`;
      next = next
        .replace(
          /^\*\*Current:\*\*.*$/m,
          `**Current:** **PASS** — \`${STAGE_ID}\` (PR #${PR}) — next \`${SUCCESSOR}\` ORDINARY PAUSED (MERGE_CREDENTIAL_PERMISSION_REQUIRED); commercial operational gate CLOSED; hourly polling OFF`,
        )
        .replace(/^\*\*Updated:\*\*.*$/m, `**Updated:** 2026-09-16`);
      fs.writeFileSync("rick/ACTIVE-PHASE.md", next);
      continue;
    }
    throw new Error(`unhandled op ${op.path}`);
  }

  controller.knownLimitations = [
    "ENUM:PR77_AGENT_COLLABORATION_PASS",
    "ENUM:BOG_CLOSED",
    "ENUM:HOURLY_POLLING_OFF",
    "ENUM:MERGE_CREDENTIAL_PERMISSION_REQUIRED",
    "ENUM:DO_NOT_START_CONTROL_CENTER_STAGE3_YET",
  ];

  fs.writeFileSync(
    ".hermes/development/AUTONOMOUS_CONTROLLER.json",
    JSON.stringify(controller, null, 2) + "\n",
  );
  fs.writeFileSync(
    ".hermes/development/CURRENT_CHECKPOINT.json",
    JSON.stringify(checkpoint, null, 2) + "\n",
  );
  fs.writeFileSync(
    ".hermes/development/RICK_BUILD_ROADMAP.json",
    JSON.stringify(roadmap, null, 2) + "\n",
  );
}

async function main() {
  must(BUSINESS_OPERATIONS_GATE === true, "BOG must remain CLOSED");
  must(
    rejectCallerSuppliedPatch({}).reason === "caller_supplied_patch_rejected",
    "caller reject",
  );

  const head = spawnSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).stdout.trim();
  must(head === MERGE_COMMIT || head.startsWith("8bcaace"), `HEAD ${head}`);

  // Source identity: reviewed tip files unchanged in merge
  const diff = spawnSync(
    "git",
    [
      "diff",
      "--name-only",
      REVIEWED_TIP,
      MERGE_COMMIT,
      "--",
      "src/lib/rick-agent-collaboration",
      "scripts/rick-agent-collaboration-stage1-smoke.ts",
      "scripts/rick-agent-collaboration-stage1-audit.ts",
    ],
    { encoding: "utf8" },
  );
  must((diff.stdout || "").trim() === "", "collaboration source drifted");

  const reviewPath = `.hermes/development/supervisor/reviews/${REVIEW_ID}.json`;
  must(fs.existsSync(reviewPath), "missing collab OpenAI receipt");
  const reviewRec = JSON.parse(fs.readFileSync(reviewPath, "utf8"));
  const rev = reviewRec.review || reviewRec;
  must(rev.decision === "APPROVE", "decision");
  must(rev.provider === "openai", "provider");
  must(rev.reviewedDiffHash === APPROVED_HASH, "hash");

  const controller = JSON.parse(
    fs.readFileSync(".hermes/development/AUTONOMOUS_CONTROLLER.json", "utf8"),
  );
  const checkpoint = JSON.parse(
    fs.readFileSync(".hermes/development/CURRENT_CHECKPOINT.json", "utf8"),
  );
  const roadmap = await ensureCanonicalRoadmap();
  must(Boolean(getStage(roadmap, STAGE_ID)), "stage missing");
  const succ = getStage(roadmap, SUCCESSOR);
  must(Boolean(succ), "successor missing");
  must(
    (succ!.dependsOn || []).includes(STAGE_ID),
    "successor deps missing",
  );

  const state: DurableStateSnapshot = {
    controller,
    checkpoint,
    roadmap: {
      currentStageId: roadmap.currentStageId,
      stages: roadmap.stages as DurableStateSnapshot["roadmap"]["stages"],
    },
  };
  const stateHash = hashDurableState(state);
  const completedAt = new Date().toISOString();

  const evidence: CloseoutEvidence = {
    stageId: STAGE_ID,
    implementationPr: PR,
    implementationMergeCommit: MERGE_COMMIT,
    implementationReviewedDiffHash: APPROVED_HASH,
    implementationFinalDiffHash: APPROVED_HASH,
    openAiReviewId: REVIEW_ID,
    openAiProvider: "openai",
    openAiModel: OPENAI_MODEL,
    openAiDecision: "APPROVE",
    trustedOpenAiReviewCopy: reviewRec,
    postMergeVerification: {
      testsPass: true,
      detail: "pr77-postmerge-validation PASS",
    },
    expectedBaseCommit: MERGE_COMMIT,
    expectedDurableStateHash: stateHash,
    completedAtIso: completedAt,
  };

  const successor: SuccessorSelection = {
    stageId: SUCCESSOR,
    alreadyRegistered: true,
    dependsOnIncludesCompleted: true,
    dependenciesSatisfied: true,
  };

  const result = await runMechanicalCloseout({
    evidence,
    state,
    successor,
    claimantRunId: `postmerge_pr77_${process.pid}`,
    observedBaseCommit: MERGE_COMMIT,
    observedDurableStateHash: stateHash,
    claimsDir: ".hermes/development/closeout-claims",
    includeActivePhaseProjection: true,
    land: async ({ patch, patchHash }) => {
      applyPatchToDisk(patch);
      return {
        ok: true,
        actualCommit: `pending_closeout_${patchHash.slice(0, 12)}`,
        actualPatchHash: patchHash,
        reason: "applied_to_working_tree",
      };
    },
  });

  must(result.ok, `closeout failed: ${result.detail}`);
  must(result.lifecycle === "PASS", `lifecycle=${result.lifecycle}`);

  const notifier = createDiscordNotifier({ fixture: true });
  await recordStagePassAndAudit({
    stageId: STAGE_ID,
    title: "Rick Agent Collaboration — Stage 1",
    mergeCommit: MERGE_COMMIT,
    pr: PR,
    openAIReviewIds: [REVIEW_ID],
    reviewedDiffHash: APPROVED_HASH,
    finalDiffHash: APPROVED_HASH,
    changedFiles: ["src/lib/rick-agent-collaboration/"],
    testResults: {
      smoke: "PASS",
      audit: "PASS",
      regressions: "PASS",
      mechanical_closeout: "PASS",
    },
    revisionCycles: [],
    issuesFound: [],
    repairsMade: [],
    knownLimitations: [
      "ENUM:MERGE_CREDENTIAL_PERMISSION_REQUIRED",
      "ENUM:DO_NOT_START_CONTROL_CENTER_STAGE3_YET",
      "ENUM:BOG_CLOSED",
    ],
    securityImpact: ["BUSINESS_OPERATIONS_GATE CLOSED"],
    authorityImpact: ["AUTHORITY_EXPANSION NO"],
    receipts: [REVIEW_ID, `merge=${MERGE_COMMIT}`, `hash=${APPROVED_HASH}`],
    sourceBaseline: "764d4bffe348065f517968ee9f316b01d57cbee2",
    notifier,
  });

  const roadmap2 = await ensureCanonicalRoadmap();
  const st2 = getStage(roadmap2, STAGE_ID)!;
  st2.status = "PASS";
  (st2 as { completedAt?: string }).completedAt = completedAt;
  st2.reviewApproved = true;
  st2.notes = [
    "MECHANICAL_CLOSEOUT",
    `stage=${STAGE_ID}`,
    `pr=${PR}`,
    `merge=${MERGE_COMMIT}`,
    `review=${REVIEW_ID}`,
    `reviewedHash=${APPROVED_HASH}`,
    `finalHash=${APPROVED_HASH}`,
    "verification=PASS",
    `completedAt=${completedAt}`,
  ].join(" ");
  roadmap2.currentStageId = SUCCESSOR;
  await saveRoadmap(roadmap2);

  // PAUSE before CC3 — WAITING_HUMAN for merge credential permission
  const ctrl = await loadControllerState();
  ctrl.phase = "WAITING_HUMAN";
  ctrl.lastPassStageId = STAGE_ID;
  ctrl.nextStageId = SUCCESSOR;
  ctrl.activeStageId = null;
  ctrl.activeRunId = null;
  ctrl.activeBranch = null;
  ctrl.activePr = null;
  ctrl.lastReviewId = REVIEW_ID;
  ctrl.lastReviewedDiffHash = APPROVED_HASH;
  ctrl.lastDecision = "APPROVE";
  ctrl.interruption = {
    kind: "HUMAN_REQUIRED",
    detail:
      "MERGE_CREDENTIAL_PERMISSION_REQUIRED — Origin CURSOR_AUTH_TOKEN session lacks PR merge scope. Agent Collaboration PASS. Do NOT start rick-control-center-stage3-task-command-live-execution until Michael grants minimum merge permission. BOG CLOSED. Hourly polling OFF.",
    at: new Date().toISOString(),
  };
  ctrl.knownLimitations = [
    "ENUM:PR77_AGENT_COLLABORATION_PASS",
    "ENUM:MERGE_CREDENTIAL_PERMISSION_REQUIRED",
    "ENUM:DO_NOT_START_CONTROL_CENTER_STAGE3_YET",
    "ENUM:BOG_CLOSED",
    "ENUM:HOURLY_POLLING_OFF",
  ];
  await saveControllerState(ctrl);

  const cp = await loadCheckpoint();
  cp.lastStage = STAGE_ID;
  cp.lastStatus = "PASS";
  cp.nextPlannedStage = SUCCESSOR;
  cp.nextApprovedStage = null;
  cp.reviewRequired = true;
  cp.knownBlockers = [
    ...(Array.isArray(cp.knownBlockers) ? cp.knownBlockers : []).filter(
      (b: string) =>
        typeof b === "string" &&
        (b.startsWith("ENUM:") || b.startsWith("CLEARED:")),
    ),
    "ENUM:MERGE_CREDENTIAL_PERMISSION_REQUIRED",
  ];
  // dedupe
  cp.knownBlockers = [...new Set(cp.knownBlockers as string[])];
  cp.lastCompletedEvidence = {
    stageId: STAGE_ID,
    status: "PASS",
    mergedPr: PR,
    mergeCommit: MERGE_COMMIT,
    openAIReviewId: REVIEW_ID,
    finalDiffHash: APPROVED_HASH,
    postMergeVerification: "PASS",
    mechanicalCloseoutPatchHash: result.patchHash,
  } as never;
  cp.updatedAt = completedAt;
  await saveCheckpoint(cp);

  const out = {
    PR_77_POST_MERGE_STATUS: "PASS",
    AGENT_COLLABORATION_STATUS: "PASS",
    AGENT_COLLABORATION_CLOSEOUT_STATUS: "PASS",
    MECHANICAL_PATCH_HASH: result.patchHash,
    CONTROLLER_STATUS: "WAITING_HUMAN",
    WAITING_REASON: "MERGE_CREDENTIAL_PERMISSION_REQUIRED",
    NEXT_CANONICAL_STAGE: SUCCESSOR,
    NEXT_STAGE_CLASSIFICATION: "ORDINARY_DEVELOPMENT",
    DO_NOT_START_CC3: true,
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
  };
  fs.writeFileSync(
    "/opt/cursor/artifacts/pr77-postmerge-closeout.json",
    JSON.stringify(out, null, 2) + "\n",
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
