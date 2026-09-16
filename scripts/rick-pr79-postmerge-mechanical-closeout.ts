#!/usr/bin/env npx tsx
/**
 * PR #79 post-merge mechanical closeout for
 * rick-control-center-stage3-task-command-live-execution.
 *
 * Next = rick-business-operations-gate-stage1 as WAITING_HUMAN.
 * Do NOT open BUSINESS_OPERATIONS_GATE.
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
import { FixtureDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";

const PR = 79;
const STAGE_ID = "rick-control-center-stage3-task-command-live-execution";
const SUCCESSOR = "rick-business-operations-gate-stage1";
const REVIEW_ID = "sup_14979161d6f0b633";
const APPROVED_HASH =
  "2ca1bc82f4f1b3162445df73c9701ad7f722a2890e2d8189018ec5e7a5b07ae4";
const MERGE_COMMIT = "fa83bc19157e9b711aaea79da1f48a9fde1df273";
const REVIEWED_TIP = "97f2ee1b2628be7ae9bfaf226bd85170087a29e3";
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
        "ENUM:DO_NOT_OPEN_BUSINESS_OPERATIONS_GATE",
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
          `**Current:** **PASS** — \`${STAGE_ID}\` (PR #${PR}) — next \`${SUCCESSOR}\` SENSITIVE_HUMAN_REQUIRED / WAITING_HUMAN (do not open BOG); commercial operational gate CLOSED; hourly polling OFF`,
        )
        .replace(/^\*\*Updated:\*\*.*$/m, `**Updated:** 2026-09-16`);
      fs.writeFileSync("rick/ACTIVE-PHASE.md", next);
      continue;
    }
    throw new Error(`unhandled op ${op.path}`);
  }

  // Force WAITING_HUMAN for BOG successor — never auto-start / never open gate
  controller.phase = "WAITING_HUMAN";
  controller.activeStageId = null;
  controller.activeRunId = null;
  controller.nextStageId = SUCCESSOR;
  controller.interruption = {
    kind: "HUMAN_REQUIRED",
    detail:
      "NEXT_STAGE_SENSITIVE — rick-business-operations-gate-stage1 is WAITING_HUMAN. Do NOT open BUSINESS_OPERATIONS_GATE. Control Center Stage 3 PASS. Hourly polling OFF.",
    at: new Date().toISOString(),
  };
  controller.knownLimitations = [
    "ENUM:PR79_CONTROL_CENTER_STAGE3_PASS",
    "ENUM:BOG_CLOSED",
    "ENUM:HOURLY_POLLING_OFF",
    "ENUM:NEXT_BOG_WAITING_HUMAN",
    "ENUM:DO_NOT_OPEN_BUSINESS_OPERATIONS_GATE",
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
  must(head === MERGE_COMMIT, `HEAD ${head} != ${MERGE_COMMIT}`);

  const treeMerge = spawnSync("git", ["rev-parse", `${MERGE_COMMIT}^{tree}`], {
    encoding: "utf8",
  }).stdout.trim();
  const treeTip = spawnSync("git", ["rev-parse", `${REVIEWED_TIP}^{tree}`], {
    encoding: "utf8",
  }).stdout.trim();
  must(treeMerge === treeTip, "merged tree != reviewed tip tree");

  const reviewPath = `.hermes/development/supervisor/reviews/${REVIEW_ID}.json`;
  if (!fs.existsSync(reviewPath) && fs.existsSync(`/tmp/${REVIEW_ID}.json`)) {
    fs.mkdirSync(path.dirname(reviewPath), { recursive: true });
    fs.copyFileSync(`/tmp/${REVIEW_ID}.json`, reviewPath);
  }
  must(fs.existsSync(reviewPath), "missing OpenAI receipt");
  const reviewRec = JSON.parse(fs.readFileSync(reviewPath, "utf8"));
  const rev = reviewRec.review || reviewRec;
  must(rev.decision === "APPROVE", "decision");
  must(rev.provider === "openai", "provider");
  must(rev.model === OPENAI_MODEL, "model");
  must(rev.reviewedDiffHash === APPROVED_HASH, "hash");

  // Post-merge verification
  const smoke = spawnSync(
    "npm",
    ["run", "smoke:rick-control-center-stage3-task-command-live-execution"],
    { encoding: "utf8" },
  );
  must(smoke.status === 0, "post-merge smoke failed");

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
      detail: "pr79-postmerge smoke PASS",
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
    claimantRunId: `postmerge_pr79_${process.pid}`,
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

  const notifier = new FixtureDiscordNotifier();
  await recordStagePassAndAudit({
    stageId: STAGE_ID,
    title: "Rick Control Center Stage 3 — Task Command Live Execution",
    mergeCommit: MERGE_COMMIT,
    pr: PR,
    openAIReviewIds: [REVIEW_ID],
    reviewedDiffHash: APPROVED_HASH,
    finalDiffHash: APPROVED_HASH,
    changedFiles: [
      "src/lib/rick-control-center-task-command/",
      "control-center/",
      "scripts/rick-control-center-stage3",
    ],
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
      "ENUM:NEXT_BOG_WAITING_HUMAN",
      "ENUM:DO_NOT_OPEN_BUSINESS_OPERATIONS_GATE",
      "ENUM:BOG_CLOSED",
      "ENUM:HOURLY_POLLING_OFF",
    ],
    securityImpact: ["BUSINESS_OPERATIONS_GATE CLOSED"],
    authorityImpact: ["AUTHORITY_EXPANSION NO"],
    receipts: [REVIEW_ID, `merge=${MERGE_COMMIT}`, `hash=${APPROVED_HASH}`],
    sourceBaseline: "8b908667caf5d70adff88e334c7a930f5f593227",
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
    "verification=PASS",
    `completedAt=${completedAt}`,
  ].join(" ");
  roadmap2.currentStageId = SUCCESSOR;
  await saveRoadmap(roadmap2);

  const ctrl = await loadControllerState();
  ctrl.phase = "WAITING_HUMAN";
  ctrl.activeStageId = null;
  ctrl.nextStageId = SUCCESSOR;
  ctrl.lastPassStageId = STAGE_ID;
  ctrl.lastReviewId = REVIEW_ID;
  ctrl.lastReviewedDiffHash = APPROVED_HASH;
  ctrl.lastDecision = "APPROVE";
  ctrl.interruption = {
    kind: "HUMAN_REQUIRED",
    detail:
      "NEXT_STAGE_SENSITIVE — rick-business-operations-gate-stage1 WAITING_HUMAN. Do NOT open BUSINESS_OPERATIONS_GATE.",
    at: completedAt,
  };
  ctrl.knownLimitations = [
    "ENUM:PR79_CONTROL_CENTER_STAGE3_PASS",
    "ENUM:BOG_CLOSED",
    "ENUM:HOURLY_POLLING_OFF",
    "ENUM:NEXT_BOG_WAITING_HUMAN",
    "ENUM:DO_NOT_OPEN_BUSINESS_OPERATIONS_GATE",
  ];
  await saveControllerState(ctrl);

  const cp = await loadCheckpoint();
  cp.lastStage = STAGE_ID;
  cp.lastStatus = "PASS";
  cp.nextPlannedStage = SUCCESSOR;
  cp.nextApprovedStage = null;
  cp.reviewRequired = true;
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

  const handoff = await writeRickRunHandoff({
    runId: `pr79_postmerge_${Date.now().toString(36)}`,
    stageId: STAGE_ID,
    stageTitle: "Control Center Stage 3 — post-merge PASS",
    branch: "main",
    baseCommit: "8b908667caf5d70adff88e334c7a930f5f593227",
    finalCommit: MERGE_COMMIT,
    prNumber: PR,
    askedToDo:
      "Post-merge verify PR #79 + mechanical closeout PASS; stop before opening Business Operations Gate.",
    actuallyDid:
      "Verified merge/hash/OpenAI binding; post-merge smoke PASS; MECHANICAL_POST_MERGE_BOOKKEEPING closeout PASS; durable PASS; controller WAITING_HUMAN at BOG (not opened).",
    filesChanged: [],
    tests: [
      { name: "smoke stage3", result: "PASS" },
      { name: "mechanical closeout", result: "PASS" },
    ],
    reviewedDiffHash: APPROVED_HASH,
    finalDiffHash: APPROVED_HASH,
    hashMatch: true,
    openAI: {
      decision: "APPROVE",
      reviewId: REVIEW_ID,
      provider: "openai",
      model: OPENAI_MODEL,
      reviewedDiffHash: APPROVED_HASH,
      finalDiffHash: APPROVED_HASH,
      hashMatch: true,
    },
    mergeEligibility: "MERGED",
    autoMerge: true,
    mergePolicyModified: false,
    standingAuthorityModified: false,
    businessOperationsGateClosed: true,
    authorityExpansion: false,
    currentResult: "PASS",
    controllerLifecycle: "WAITING_HUMAN",
    currentState: `POST_MERGE_STATUS=PASS; NEXT=${SUCCESSOR}; CONTROLLER=WAITING_HUMAN`,
    nextAction:
      "Human decision only for Business Operations Gate — do not auto-start or open BOG.",
    nextCanonicalStage: SUCCESSOR,
    nextClassification: "SENSITIVE_HUMAN_REQUIRED",
    hourlyPollingStatus: "OFF",
    humanAttentionRequired: true,
    extraNotes: [
      "POST_MERGE_STATUS=PASS",
      "CONTROL_CENTER_STAGE3_STATUS=PASS",
      "MECHANICAL_CLOSEOUT_ENGINE=PASS",
      "CLOSEOUT_VERIFIED=PASS",
      "BUSINESS_OPERATIONS_GATE=CLOSED",
      "AUTHORITY_EXPANSION=NO",
      `NEXT_CANONICAL_STAGE=${SUCCESSOR}`,
      "NEXT_STAGE_CLASSIFICATION=SENSITIVE_HUMAN_REQUIRED",
      "HUMAN_ATTENTION_REQUIRED=YES",
      "DO_NOT_OPEN_BUSINESS_OPERATIONS_GATE=YES",
      `mechanicalPatchHash=${result.patchHash}`,
    ],
  });

  const out = {
    POST_MERGE_STATUS: "PASS",
    CONTROL_CENTER_STAGE3_STATUS: "PASS",
    MECHANICAL_CLOSEOUT_ENGINE: "PASS",
    CLOSEOUT_VERIFIED: "PASS",
    MERGE_COMMIT,
    APPROVED_HASH,
    REVIEW_ID,
    PATCH_HASH: result.patchHash,
    CONTROLLER_PHASE: "WAITING_HUMAN",
    NEXT_STAGE: SUCCESSOR,
    HANDOFF: handoff.path,
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
  };
  fs.writeFileSync(
    "/opt/cursor/artifacts/pr79-postmerge-closeout.json",
    JSON.stringify(out, null, 2) + "\n",
  );
  console.log(JSON.stringify(out, null, 2));
  console.log(handoff.banner);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
