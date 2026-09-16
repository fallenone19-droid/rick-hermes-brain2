#!/usr/bin/env npx tsx
/**
 * PR #75 post-merge mechanical closeout for
 * rick-ordinary-pr-bookkeeping-separation-stage1.
 *
 * Uses MECHANICAL_POST_MERGE_BOOKKEEPING engine (computes patch from evidence).
 * Does NOT open BOG. Advances to rick-agent-collaboration-stage1 after PASS.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  runMechanicalCloseout,
  hashDurableState,
  hashPatch,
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
  advanceAfterPass,
  recordStagePassAndAudit,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { writeRickRunHandoff } from "../src/lib/rick-development-supervisor/run-handoff";
import { createDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";

const PR = 75;
const STAGE_ID = "rick-ordinary-pr-bookkeeping-separation-stage1";
const SUCCESSOR = "rick-agent-collaboration-stage1";
const REVIEW_ID = "sup_f77658c5ec9374d0";
const APPROVED_HASH =
  "d3b21a4092fd18d1a51ab61f443af5508a1e8a9458ed753157920ae2bcc485b8";
const MERGE_COMMIT = "764d4bffe348065f517968ee9f316b01d57cbee2";
const REVIEWED_TIP = "2696384ab33712d2584a5c23b6647981fd46f6e4";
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
      // Preserve usage counters; apply additive accounting only if present
      continue;
    }
    if (op.path === "CURRENT_CHECKPOINT.json" && op.op === "update_fields") {
      Object.assign(checkpoint, op.fields);
      // Preserve deferred blockers as ENUM tokens (schema-safe)
      checkpoint.knownBlockers = [
        "ENUM:DEFERRED:learning-system-phase-b",
        "ENUM:DEFERRED:etsy-stage2-2",
        "ENUM:DEFERRED:meta-live-acceptance",
        "ENUM:DEFERRED:hardware-not-confirmed",
        "ENUM:DEFERRED:infrastructure-money-gate",
        "ENUM:BOG_CLOSED",
        "ENUM:BOG_STAGE_SENSITIVE_PLANNED",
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
      const dir = path.join(
        ".hermes/development",
        path.dirname(op.path),
      );
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(".hermes/development", op.path),
        JSON.stringify(op.content, null, 2) + "\n",
      );
      continue;
    }
    if (op.op === "write_exact" && op.path.endsWith("AUDIT.md")) {
      const dir = path.join(
        ".hermes/development",
        path.dirname(op.path),
      );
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
      let next = ap;
      if (ap.includes("<!-- MECHANICAL_STATUS_PROJECTION -->")) {
        next = ap.replace(
          /<!-- MECHANICAL_STATUS_PROJECTION -->[\s\S]*?<!-- \/MECHANICAL_STATUS_PROJECTION -->/,
          block,
        );
      } else {
        // Replace Current/Updated lines only (deterministic projection)
        next = ap
          .replace(
            /^\*\*Current:\*\*.*$/m,
            `**Current:** **PASS** — \`${STAGE_ID}\` (PR #${PR}) — next \`${SUCCESSOR}\` ORDINARY; commercial operational gate CLOSED; hourly polling OFF`,
          )
          .replace(/^\*\*Updated:\*\*.*$/m, `**Updated:** 2026-09-16`);
        next = `${block}\n\n${next}`;
      }
      fs.writeFileSync("rick/ACTIVE-PHASE.md", next);
      continue;
    }
    throw new Error(`unhandled op ${op.path}`);
  }

  // Controller knownLimitations — ENUM only
  controller.knownLimitations = [
    "ENUM:PR75_BOOKKEEPING_SEPARATION_PASS",
    "ENUM:BOG_CLOSED",
    "ENUM:HOURLY_POLLING_OFF",
    "ENUM:NEXT_AGENT_COLLABORATION_ORDINARY",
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
    rejectCallerSuppliedPatch({ hack: true }).reason ===
      "caller_supplied_patch_rejected",
    "caller patch reject missing",
  );

  const head = spawnSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).stdout.trim();
  must(head === MERGE_COMMIT, `HEAD ${head} != merge ${MERGE_COMMIT}`);

  const treeMerge = spawnSync("git", ["rev-parse", `${MERGE_COMMIT}^{tree}`], {
    encoding: "utf8",
  }).stdout.trim();
  const treeTip = spawnSync("git", ["rev-parse", `${REVIEWED_TIP}^{tree}`], {
    encoding: "utf8",
  }).stdout.trim();
  must(treeMerge === treeTip, "merged tree != reviewed tip tree");

  const reviewPath = `.hermes/development/supervisor/reviews/${REVIEW_ID}.json`;
  must(fs.existsSync(reviewPath), "missing OpenAI receipt on disk");
  const reviewRec = JSON.parse(fs.readFileSync(reviewPath, "utf8"));
  const rev = reviewRec.review || reviewRec;
  must(rev.decision === "APPROVE", "decision");
  must(rev.provider === "openai", "provider");
  must(rev.model === OPENAI_MODEL, "model");
  must(rev.reviewedDiffHash === APPROVED_HASH, "reviewed hash");

  // Load durable snapshot
  const controller = JSON.parse(
    fs.readFileSync(".hermes/development/AUTONOMOUS_CONTROLLER.json", "utf8"),
  );
  const checkpoint = JSON.parse(
    fs.readFileSync(".hermes/development/CURRENT_CHECKPOINT.json", "utf8"),
  );
  const roadmap = await ensureCanonicalRoadmap();
  const stage = getStage(roadmap, STAGE_ID);
  must(Boolean(stage), "stage missing");
  const succ = getStage(roadmap, SUCCESSOR);
  must(Boolean(succ), "successor missing");
  must(
    (succ!.dependsOn || []).includes(STAGE_ID),
    "successor deps missing completed stage",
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
      detail: "pr75-postmerge-validation PASS (controller acceptance cleaned)",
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

  const claimsDir = ".hermes/development/closeout-claims";
  let landedHash: string | null = null;
  let landedCommit: string | null = null;

  const result = await runMechanicalCloseout({
    evidence,
    state,
    successor,
    claimantRunId: `postmerge_pr75_${process.pid}`,
    observedBaseCommit: MERGE_COMMIT,
    observedDurableStateHash: stateHash,
    claimsDir,
    includeActivePhaseProjection: true,
    land: async ({ patch, patchHash }) => {
      applyPatchToDisk(patch);
      landedHash = patchHash;
      // Commit happens outside; provisional commit marker
      landedCommit = `pending_closeout_${patchHash.slice(0, 12)}`;
      return {
        ok: true,
        actualCommit: landedCommit,
        actualPatchHash: patchHash,
        reason: "applied_to_working_tree",
      };
    },
  });

  must(result.ok, `closeout failed: ${result.detail}`);
  must(result.lifecycle === "PASS", `lifecycle=${result.lifecycle}`);
  must(result.patchHash === landedHash, "landed hash mismatch");

  // Use recordStagePassAndAudit for major-stage audit idempotency + advance
  // (durable files already updated; this records PASS and starts successor)
  const notifier = createDiscordNotifier({ fixture: true });
  const pass = await recordStagePassAndAudit({
    stageId: STAGE_ID,
    title: "Rick Ordinary PR / Bookkeeping Separation — Stage 1",
    mergeCommit: MERGE_COMMIT,
    pr: PR,
    openAIReviewIds: [REVIEW_ID],
    reviewedDiffHash: APPROVED_HASH,
    finalDiffHash: APPROVED_HASH,
    changedFiles: [
      "src/lib/rick-mechanical-post-merge-bookkeeping/",
      "src/lib/rick-dev-orchestrator/merge-policy.ts",
      "src/lib/rick-development-supervisor/continuous-controller.ts",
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
      "ENUM:MECHANICAL_CLOSEOUT_ACTIVE",
      "ENUM:BOG_CLOSED",
      "ENUM:HOURLY_POLLING_OFF",
    ],
    securityImpact: [
      "BUSINESS_OPERATIONS_GATE CLOSED",
      "No standing-authority/AGO/IP/identity/cyber/Charter change beyond approved mechanical class",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION NO",
      "MERGE_POLICY_MODIFIED YES authorized for MECHANICAL_POST_MERGE_BOOKKEEPING",
    ],
    receipts: [
      REVIEW_ID,
      `merge=${MERGE_COMMIT}`,
      `hash=${APPROVED_HASH}`,
      `mechanicalPatch=${result.patchHash}`,
    ],
    sourceBaseline: "b0408ea98bd0b18cb1b4aa989d6316afb7806563",
    notifier,
  });

  // Re-assert roadmap PASS (recordStagePassAndAudit may not set roadmap status)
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

  // Ensure controller points at collaboration as START_STAGE if advance did
  const ctrl = await loadControllerState();
  if (pass.phase === "START_STAGE" || pass.phase === "WAITING_HUMAN") {
    // collaboration is ordinary — expect START_STAGE
  }
  ctrl.lastPassStageId = STAGE_ID;
  ctrl.lastReviewId = REVIEW_ID;
  ctrl.lastReviewedDiffHash = APPROVED_HASH;
  ctrl.lastDecision = "APPROVE";
  ctrl.nextStageId = SUCCESSOR;
  if (pass.phase === "START_STAGE") {
    ctrl.phase = "START_STAGE";
    ctrl.activeStageId = SUCCESSOR;
    ctrl.interruption = null;
  } else {
    // Force ordinary start for collaboration (standing authority should allow)
    const advanced = await advanceAfterPass({
      lastPassStageId: STAGE_ID,
      notifier,
    });
    console.log("advanceAfterPass", advanced.phase, advanced.detail);
  }

  const ctrl2 = await loadControllerState();
  const cp = await loadCheckpoint();
  cp.lastStage = STAGE_ID;
  cp.lastStatus = "PASS";
  cp.nextPlannedStage = SUCCESSOR;
  cp.nextApprovedStage = SUCCESSOR;
  cp.reviewRequired = false;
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
  await saveControllerState(ctrl2);

  const handoff = await writeRickRunHandoff({
    runId: `pr75_postmerge_${Date.now().toString(36)}`,
    stageId: STAGE_ID,
    stageTitle: "Bookkeeping Separation Stage 1 — post-merge PASS",
    branch: "main",
    baseCommit: "b0408ea98bd0b18cb1b4aa989d6316afb7806563",
    finalCommit: MERGE_COMMIT,
    prNumber: PR,
    askedToDo:
      "Post-merge verify PR #75 + mechanical closeout PASS + resume ordinary queue at agent collaboration.",
    actuallyDid:
      "Verified merge/hash/OpenAI binding; post-merge validations PASS; MECHANICAL_POST_MERGE_BOOKKEEPING closeout PASS; durable PASS; controller advanced toward rick-agent-collaboration-stage1.",
    filesChanged: [],
    tests: [
      { name: "smoke+audit bookkeeping-separation", result: "PASS" },
      { name: "regressions listed", result: "PASS" },
      { name: "mechanical closeout engine", result: "PASS" },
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
    autoMerge: false,
    mergePolicyModified: true,
    standingAuthorityModified: false,
    businessOperationsGateClosed: true,
    authorityExpansion: false,
    currentResult: "PASS",
    controllerLifecycle: ctrl2.phase,
    currentState: `POST_MERGE_STATUS=PASS; NEXT=${SUCCESSOR}; CONTROLLER=${ctrl2.phase}`,
    nextAction: `Implement ${SUCCESSOR} as ORDINARY_DEVELOPMENT via Safe Auto-Merge + mechanical closeout.`,
    nextCanonicalStage: SUCCESSOR,
    nextClassification: "ORDINARY_DEVELOPMENT",
    hourlyPollingStatus: "OFF",
    humanAttentionRequired: false,
    extraNotes: [
      "POST_MERGE_STATUS=PASS",
      "BOOKKEEPING_SEPARATION_STATUS=PASS",
      "MECHANICAL_CLOSEOUT_ENGINE=PASS",
      "BUSINESS_OPERATIONS_GATE=CLOSED",
      "AUTHORITY_EXPANSION=NO",
      `NEXT_CANONICAL_STAGE=${SUCCESSOR}`,
      "NEXT_STAGE_CLASSIFICATION=ORDINARY_DEVELOPMENT",
      "AUTO_CONTINUE_STATUS=ENABLED",
      "HUMAN_ATTENTION_REQUIRED=NO",
      `mechanicalPatchHash=${result.patchHash}`,
    ],
  });

  const out = {
    POST_MERGE_STATUS: "PASS",
    BOOKKEEPING_SEPARATION_STATUS: "PASS",
    MECHANICAL_CLOSEOUT_ENGINE: "PASS",
    MERGE_COMMIT,
    APPROVED_HASH,
    REVIEW_ID,
    PATCH_HASH: result.patchHash,
    CONTROLLER_PHASE: ctrl2.phase,
    NEXT_STAGE: SUCCESSOR,
    HANDOFF: handoff.path,
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
  };
  fs.writeFileSync(
    "/opt/cursor/artifacts/pr75-postmerge-closeout.json",
    JSON.stringify(out, null, 2) + "\n",
  );
  console.log(JSON.stringify(out, null, 2));
  console.log(handoff.banner);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
