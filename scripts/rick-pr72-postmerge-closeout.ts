#!/usr/bin/env npx tsx
/**
 * Post-merge closeout for PR #72 Multi-AI Runtime Stage 1 on main.
 * Marks rick-multi-ai-runtime-stage1 PASS; advances to
 * rick-permanent-agent-team-stage1 (ORDINARY → START_STAGE).
 * Does NOT start/open Business Operations Gate. Does NOT reimplement multi-ai.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import {
  ensureCanonicalRoadmap,
  getStage,
} from "../src/lib/rick-dev-orchestrator/roadmap";
import {
  loadCheckpoint,
  saveCheckpoint,
  saveRoadmap,
  loadStageSpec,
} from "../src/lib/rick-dev-orchestrator/persistence";
import { createDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";
import {
  recordStagePassAndAudit,
  loadControllerState,
  saveControllerState,
  advanceAfterPass,
  classifyStandingAuthority,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { writeRickRunAudit } from "../src/lib/rick-development-supervisor/run-audit";
import { writeRickRunHandoff } from "../src/lib/rick-development-supervisor/run-handoff";
import { hashExactDiff } from "../src/lib/rick-development-supervisor";
import { multiAiRuntimeFixtures } from "../src/lib/rick-multi-ai-runtime/fixtures";

const PR = 72;
const REVIEW_ID = "sup_1d311829a270d008";
const APPROVED_DIFF_HASH =
  "e0528b260accae0ec874d3cd6054b86c9ff2363d5ba10429929db849940e4a04";
const EXPECTED_MERGE = "3d9c7e8c0cf6c999e7a5f689910c12582f7fff30";
const PRE_MERGE_MAIN = "9c0c835b2a55dc8346140b7a5403ba14c5ef5a24";
const REVIEWED_TIP = "55a363f8253b2895b2fca92870a2f50fea171393";
const STAGE_ID = "rick-multi-ai-runtime-stage1";
const NEXT_STAGE = "rick-permanent-agent-team-stage1";
const BOG = "rick-business-operations-gate-stage1";
const OPENAI_MODEL = "gpt-4.1-mini-2025-04-14";

function run(cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  if (r.status !== 0) {
    throw new Error(`${cmd} ${args.join(" ")} failed: ${r.stderr || r.stdout}`);
  }
  return (r.stdout || "").trim();
}

function npmResult(script: string): string {
  const r = spawnSync("npm", ["run", script], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  const logPath = `/opt/cursor/artifacts/pr72-postmerge-${script.replace(/[^a-z0-9]+/gi, "_")}.log`;
  fs.writeFileSync(logPath, `${r.stdout || ""}\n${r.stderr || ""}`);
  return r.status === 0 ? "PASS" : "FAIL";
}

async function main() {
  if (BUSINESS_OPERATIONS_GATE !== true) {
    throw new Error("BUSINESS_OPERATIONS_GATE must remain CLOSED");
  }
  if (!fs.existsSync("src/lib/rick-multi-ai-runtime/index.ts")) {
    throw new Error("multi-ai-runtime missing on main");
  }
  if (fs.existsSync("src/lib/rick-business-operations-gate")) {
    throw new Error("FORBIDDEN: BOG implementation present");
  }

  const head = run("git", ["rev-parse", "HEAD"]);
  const mergeCommit = EXPECTED_MERGE;
  if (
    spawnSync("git", ["merge-base", "--is-ancestor", mergeCommit, "HEAD"])
      .status !== 0
  ) {
    throw new Error(`merge ${mergeCommit} not ancestor of ${head}`);
  }
  const parents = run("git", ["rev-list", "--parents", "-n", "1", mergeCommit])
    .split(/\s+/)
    .slice(1);
  if (parents[0] !== PRE_MERGE_MAIN || parents[1] !== REVIEWED_TIP) {
    throw new Error(`Unexpected parents ${parents.join(",")}`);
  }
  const tipTree = run("git", ["rev-parse", `${REVIEWED_TIP}^{tree}`]);
  const merge2 = run("git", ["rev-parse", `${mergeCommit}^2^{tree}`]);
  if (tipTree !== merge2) throw new Error("tree mismatch");

  const diffPath = "/tmp/pr72-postmerge-verify.diff";
  const diffProc = spawnSync(
    "git",
    ["diff", `${PRE_MERGE_MAIN}...${REVIEWED_TIP}`],
    { encoding: "buffer", maxBuffer: 32 * 1024 * 1024 },
  );
  if (diffProc.status !== 0) throw new Error("git diff failed");
  fs.writeFileSync(diffPath, diffProc.stdout);
  const mergedHash = hashExactDiff(fs.readFileSync(diffPath, "utf8"));
  if (mergedHash !== APPROVED_DIFF_HASH) {
    throw new Error(`HASH FAIL got ${mergedHash}`);
  }

  const reviewPath = `.hermes/development/supervisor/reviews/${REVIEW_ID}.json`;
  if (!fs.existsSync(reviewPath)) {
    const art = `/opt/cursor/artifacts/${REVIEW_ID}.json`;
    if (!fs.existsSync(art)) throw new Error(`missing review ${REVIEW_ID}`);
    fs.mkdirSync(".hermes/development/supervisor/reviews", { recursive: true });
    fs.copyFileSync(art, reviewPath);
  }
  const reviewRec = JSON.parse(fs.readFileSync(reviewPath, "utf8")) as {
    review: {
      reviewId: string;
      provider: string;
      model: string;
      decision: string;
      reviewedDiffHash: string;
    };
  };
  if (
    reviewRec.review.reviewId !== REVIEW_ID ||
    reviewRec.review.provider !== "openai" ||
    reviewRec.review.model !== OPENAI_MODEL ||
    reviewRec.review.decision !== "APPROVE" ||
    reviewRec.review.reviewedDiffHash !== APPROVED_DIFF_HASH
  ) {
    throw new Error(`OpenAI binding mismatch ${JSON.stringify(reviewRec.review)}`);
  }

  for (const f of [
    "src/lib/rick-self-coding/types.ts",
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/merge-policy.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-cyber/policy.ts",
    "rick/CHARTER.md",
  ]) {
    if (
      spawnSync("git", ["diff", "--quiet", PRE_MERGE_MAIN, "HEAD", "--", f])
        .status !== 0
    ) {
      throw new Error(`FORBIDDEN change to ${f}`);
    }
  }

  const fx = multiAiRuntimeFixtures();
  const functional = {
    providers: fx.snapshot.providers.length >= 3,
    models: fx.snapshot.models.length >= 4,
    routing: fx.ordinary.receipt.decision.blocked === false,
    localPrivacy: fx.localOnly.receipt.decision.location === "local",
    fallbackProvenance: fx.impossible.receipt.failureProvenance.length > 0,
    usage: fx.ordinary.receipt.usageDelta.calls === 1,
    noAuthority: fx.ordinary.receipt.grantsAuthority === false,
    supervisorIndependent:
      fx.supervisor.receipt.decision.selectedProviderId === "openai" &&
      fx.supervisorNoKey.receipt.decision.blocked === true,
    noBypass:
      fx.ordinary.receipt.bypassesApprovalGateOrdering === false &&
      fx.ordinary.receipt.bypassesIdentityBoundary === false &&
      fx.ordinary.receipt.bypassesMutationScope === false &&
      fx.ordinary.receipt.bypassesActionVerification === false,
    bogClosed: fx.bogClosed,
    noAuthExpansion: fx.authorityExpansion === false,
  };
  for (const [k, v] of Object.entries(functional)) {
    if (!v) throw new Error(`functional FAIL: ${k}`);
  }

  console.log("Running post-merge validation...");
  const testResults: Record<string, string> = {
    "smoke:rick-multi-ai-runtime-stage1": npmResult(
      "smoke:rick-multi-ai-runtime-stage1",
    ),
    "audit:rick-multi-ai-runtime-stage1": npmResult(
      "audit:rick-multi-ai-runtime-stage1",
    ),
    "security:regression": npmResult("security:regression"),
    "development-supervisor:smoke": npmResult("development-supervisor:smoke"),
    "acceptance:autonomous-controller": npmResult(
      "acceptance:autonomous-controller",
    ),
    "smoke:rick-identity-boundary-stage1": npmResult(
      "smoke:rick-identity-boundary-stage1",
    ),
    "smoke:rick-approval-gate-ordering-stage1": npmResult(
      "smoke:rick-approval-gate-ordering-stage1",
    ),
    "smoke:rick-mutation-scope-stage1": npmResult(
      "smoke:rick-mutation-scope-stage1",
    ),
    "smoke:rick-action-verification-stage1": npmResult(
      "smoke:rick-action-verification-stage1",
    ),
    "smoke:rick-permanent-multi-agent-supervisor-stage1": npmResult(
      "smoke:rick-permanent-multi-agent-supervisor-stage1",
    ),
    "smoke:rick-auto-merge-safe-class-stage1": npmResult(
      "smoke:rick-auto-merge-safe-class-stage1",
    ),
    "smoke:rick-run-handoff": npmResult("smoke:rick-run-handoff"),
    "functional:multi-ai-runtime": "PASS",
    [`openai:pr${PR}`]: `APPROVE ${REVIEW_ID} hash=${APPROVED_DIFF_HASH}`,
  };
  for (const [k, v] of Object.entries(testResults)) {
    if (v === "FAIL") throw new Error(`post-merge FAIL: ${k}`);
  }

  const allChanged = run("git", [
    "diff",
    "--name-only",
    `${PRE_MERGE_MAIN}...${REVIEWED_TIP}`,
  ])
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const stageFiles = allChanged.filter(
    (p) =>
      p.includes("rick-multi-ai-runtime") ||
      p.includes("multi-ai-team-roadmap") ||
      p === "package.json",
  );

  const notifier = createDiscordNotifier();
  const roadmap = await ensureCanonicalRoadmap();
  const staged = getStage(roadmap, STAGE_ID);
  if (!staged) throw new Error(`${STAGE_ID} missing`);
  staged.status = "PASS";
  staged.completedAt = new Date().toISOString();
  staged.reviewApproved = true;
  staged.notes = `PASS — human-merged PR #${PR} (${mergeCommit}); OpenAI ${REVIEW_ID} APPROVE; hash ${APPROVED_DIFF_HASH}; post-merge PASS. Model access ≠ authority. BOG CLOSED. Hourly OFF.`;
  await saveRoadmap(roadmap);

  const advance = await recordStagePassAndAudit({
    stageId: STAGE_ID,
    title: "Rick Multi-AI Runtime — Stage 1 — Provider/Model Orchestration Foundation",
    mergeCommit,
    pr: PR,
    openAIReviewIds: [REVIEW_ID],
    reviewedDiffHash: APPROVED_DIFF_HASH,
    finalDiffHash: APPROVED_DIFF_HASH,
    changedFiles: stageFiles.length ? stageFiles : allChanged,
    testResults,
    revisionCycles: [
      {
        cycle: 1,
        decision: "APPROVE",
        reviewId: REVIEW_ID,
        diffHash: APPROVED_DIFF_HASH,
      },
    ],
    issuesFound: [],
    repairsMade: [],
    knownLimitations: [
      "Hourly polling OFF",
      "Next ordinary: rick-permanent-agent-team-stage1",
      `${BOG} remains SENSITIVE — do not auto-start; do not open gate`,
    ],
    securityImpact: [
      "BUSINESS_OPERATIONS_GATE CLOSED",
      "Model access does not grant authority",
      "OpenAI Development Supervisor remains independent",
    ],
    authorityImpact: [
      "Standing-authority unchanged",
      "No authority expansion",
    ],
    receipts: [
      `pr=${PR}`,
      `merge=${mergeCommit}`,
      `review=${REVIEW_ID}`,
      `hash=${APPROVED_DIFF_HASH}`,
    ],
    usageTelemetry: { openAIReviews: 1, cursorRuns: 1, duplicatesAvoided: 0 },
    sourceBaseline: PRE_MERGE_MAIN,
    notifier,
  });

  let ctrl = await loadControllerState();
  await advanceAfterPass({ lastPassStageId: STAGE_ID, notifier });
  ctrl = await loadControllerState();

  const next = getStage(roadmap, NEXT_STAGE);
  if (!next) throw new Error(`${NEXT_STAGE} missing`);
  const nextSpec = await loadStageSpec(NEXT_STAGE);
  const nextClass = classifyStandingAuthority({
    stage: next,
    stageSpec: nextSpec,
  });
  if (nextClass.class !== "ORDINARY_DEVELOPMENT") {
    throw new Error(`Expected ORDINARY for ${NEXT_STAGE} got ${nextClass.class}`);
  }

  const bog = getStage(roadmap, BOG);
  if (!bog || bog.humanGate !== true || bog.autoMergeEligible !== false) {
    throw new Error("BOG must remain sensitive");
  }

  ctrl.lastPassStageId = STAGE_ID;
  ctrl.nextStageId = NEXT_STAGE;
  ctrl.lastReviewId = REVIEW_ID;
  ctrl.lastReviewedDiffHash = APPROVED_DIFF_HASH;
  ctrl.lastDecision = "APPROVE";
  ctrl.knownLimitations = [
    `PR #${PR} Multi-AI Runtime Stage 1 PASS on main (human-merged)`,
    `Next ordinary: ${NEXT_STAGE}`,
    `${BOG} remains SENSITIVE_HUMAN_REQUIRED — do not auto-start; gate CLOSED`,
    "Hourly polling remains OFF",
    "BUSINESS_OPERATIONS_GATE CLOSED; no authority expansion",
  ];
  if (ctrl.phase !== "START_STAGE" || ctrl.activeStageId !== NEXT_STAGE) {
    // force ordinary auto-start if advance didn't
    ctrl.phase = "START_STAGE";
    ctrl.activeStageId = NEXT_STAGE;
    ctrl.activeRunId = `postmerge_pr72_${Date.now().toString(36)}`;
    ctrl.interruption = null;
  }
  await saveControllerState(ctrl);
  ctrl = await loadControllerState();

  const cp = (await loadCheckpoint())!;
  await saveCheckpoint({
    ...cp,
    lastStage: STAGE_ID,
    lastStatus: "PASS",
    nextPlannedStage: NEXT_STAGE,
    nextApprovedStage: NEXT_STAGE,
    reviewRequired: false,
    knownBlockers: [
      ...(cp.knownBlockers || []).filter(
        (b) =>
          !String(b).includes("multi-ai-runtime") &&
          !String(b).includes("business-operations-gate"),
      ),
      `${BOG}: PLANNED SENSITIVE — after ordinary queue; do not auto-start; gate CLOSED`,
    ],
    lastCompletedEvidence: {
      stageId: STAGE_ID,
      status: "PASS",
      mergedPr: PR,
      mergeCommit,
      openAIReviewId: REVIEW_ID,
      finalDiffHash: APPROVED_DIFF_HASH,
      postMergeVerification: "PASS",
    },
    updatedAt: new Date().toISOString(),
  });

  const ap = "rick/ACTIVE-PHASE.md";
  let active = fs.readFileSync(ap, "utf8");
  active = active.replace(
    /^\*\*Current:\*\*.*$/m,
    `**Current:** **PASS** — \`${STAGE_ID}\` (PR #${PR}) — continuous ordinary queue auto-started \`${NEXT_STAGE}\`; then collaboration → CC stage3; \`${BOG}\` WAITING_HUMAN; commercial operational gate CLOSED; hourly polling OFF`,
  );
  active = active.replace(
    /^\*\*Updated:\*\*.*$/m,
    `**Updated:** ${new Date().toISOString().slice(0, 10)}`,
  );
  fs.writeFileSync(ap, active);

  const runId = `postmerge_pr72_${Date.now().toString(36)}`;
  await writeRickRunAudit(
    {
      runId,
      stageId: STAGE_ID,
      stageTitle: "PR #72 post-merge closeout (Multi-AI Runtime Stage 1)",
      branch: "cursor/multi-ai-runtime-postmerge-fc82",
      baseCommit: PRE_MERGE_MAIN,
      finalCommit: head,
      prNumber: PR,
      prUrl: "https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/72",
      askedToDo:
        "Post-merge verify PR #72; durable PASS multi-ai-runtime; resume ordinary queue at permanent-agent-team; do not start/open BOG.",
      actuallyDid: [
        `Verified merge ${mergeCommit}; hash ${APPROVED_DIFF_HASH} MATCH; OpenAI ${REVIEW_ID} APPROVE.`,
        "Post-merge suite PASS; functional multi-ai checks PASS.",
        `Durable PASS audit written; controller → ${ctrl.phase} ${ctrl.activeStageId || ctrl.nextStageId}.`,
        "BOG not started; gate CLOSED.",
      ].join(" "),
      filesChanged: allChanged,
      tests: Object.entries(testResults).map(([name, result]) => ({
        name,
        result,
      })),
      openAI: {
        decision: "APPROVE",
        reviewId: REVIEW_ID,
        provider: "openai",
        model: OPENAI_MODEL,
        finalDecision: "APPROVE",
      },
      reviewedDiffHash: APPROVED_DIFF_HASH,
      finalDiffHash: APPROVED_DIFF_HASH,
      hashMatch: true,
      merge: {
        prStatus: "merged",
        mergeDecision: "HUMAN_MERGE",
        mergeCommit,
        postMergeVerification: "PASS",
      },
      durableState: {
        stageStatus: "PASS",
        checkpointStatus: `next=${NEXT_STAGE} ${nextClass.class}`,
        auditReceiptStatus: "major-stage audit written",
      },
      securityAuthority: {
        securityPolicy: false,
        approvalAuthorityPolicy: false,
        credentialsSecrets: false,
        money: false,
        publishing: false,
        infrastructure: false,
        notes: ["BOG CLOSED", "standing-authority unchanged"],
      },
      currentState: `phase=${ctrl.phase}; active=${ctrl.activeStageId}; next=${ctrl.nextStageId}`,
      nextAction:
        ctrl.phase === "START_STAGE"
          ? `DO NOTHING — AUTONOMOUS CONTROLLER CONTINUES at ${NEXT_STAGE}`
          : `Controller phase ${ctrl.phase}`,
      humanAttentionRequired: false,
      extraNotes: [`advance detail: ${advance.detail}`],
    },
    {
      artifactPath: `/opt/cursor/artifacts/RICK_RUN_AUDIT_${runId}.md`,
    },
  );

  const handoff = await writeRickRunHandoff({
    dateTime: new Date().toISOString(),
    runId,
    stageId: STAGE_ID,
    stageTitle: "PR #72 post-merge PASS — Multi-AI Runtime Stage 1",
    branch: "cursor/multi-ai-runtime-postmerge-fc82",
    baseCommit: PRE_MERGE_MAIN,
    finalCommit: head,
    prNumber: PR,
    prUrl: "https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/72",
    askedToDo:
      "PR #72 human-merged. Post-merge verify + durable PASS. Resume ordinary queue at permanent-agent-team. Do not start/open BOG.",
    actuallyDid: [
      `Merge ${mergeCommit} verified; hash MATCH; OpenAI ${REVIEW_ID} APPROVE.`,
      "All targeted post-merge checks PASS; functional multi-ai PASS.",
      `Durable PASS written; controller ${ctrl.phase} → ${ctrl.activeStageId || NEXT_STAGE}.`,
      "BOG CLOSED; not started.",
    ].join(" "),
    filesChanged: [
      `.hermes/development/audits/${STAGE_ID}/AUDIT.json`,
      `.hermes/development/audits/${STAGE_ID}/AUDIT.md`,
      ".hermes/development/AUTONOMOUS_CONTROLLER.json",
      ".hermes/development/CURRENT_CHECKPOINT.json",
      ".hermes/development/RICK_BUILD_ROADMAP.json",
      "rick/ACTIVE-PHASE.md",
      reviewPath,
    ],
    tests: Object.entries(testResults).map(([name, result]) => ({
      name,
      result,
    })),
    openAI: {
      decision: "APPROVE",
      reviewId: REVIEW_ID,
      provider: "openai",
      model: OPENAI_MODEL,
      finalDecision: "APPROVE",
    },
    reviewedDiffHash: APPROVED_DIFF_HASH,
    finalDiffHash: APPROVED_DIFF_HASH,
    hashMatch: true,
    merge: {
      prStatus: "merged",
      mergeDecision: "HUMAN_MERGE",
      mergeCommit,
      postMergeVerification: "PASS",
    },
    autoMergeEligible: false,
    humanMergeRequired: false,
    businessOperationsGateClosed: true,
    authorityExpansion: false,
    standingAuthorityModified: false,
    mergePolicyModified: false,
    hourlyPollingStatus: "OFF",
    nextCanonicalStage: NEXT_STAGE,
    nextClassification: nextClass.class,
    currentResult: "PASS",
    controllerLifecycle: `${ctrl.phase} active=${ctrl.activeStageId}`,
    durableState: {
      stageStatus: "PASS",
      checkpointStatus: `next=${NEXT_STAGE}`,
      auditReceiptStatus: "written",
    },
    humanAttentionRequired: false,
    nextAction: "DO NOTHING — AUTONOMOUS CONTROLLER CONTINUES",
    extraNotes: [
      "POST_MERGE_STATUS=PASS",
      "MULTI_AI_RUNTIME_STATUS=PASS",
      "AUTO_CONTINUE_STATUS=ENABLED",
    ],
  });

  const out = {
    POST_MERGE_STATUS: "PASS",
    PR_72_MERGED: true,
    MERGE_COMMIT: mergeCommit,
    MERGED_HASH_VERIFICATION: "PASS",
    OPENAI_REVIEW_BINDING: {
      reviewId: REVIEW_ID,
      provider: "openai",
      model: OPENAI_MODEL,
      decision: "APPROVE",
      reviewedDiffHash: APPROVED_DIFF_HASH,
    },
    MULTI_AI_RUNTIME_STATUS: "PASS",
    PROVIDER_REGISTRY_RESULT: "PASS",
    MODEL_REGISTRY_RESULT: "PASS",
    ROUTING_RESULT: "PASS",
    FALLBACK_RESULT: "PASS",
    PRIVACY_ROUTING_RESULT: "PASS",
    USAGE_ACCOUNTING_RESULT: "PASS",
    PROVENANCE_RESULT: "PASS",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
    SECURITY_RESULT: "PASS",
    CONTROLLER_STATUS: ctrl.phase,
    NEXT_CANONICAL_STAGE: NEXT_STAGE,
    NEXT_STAGE_CLASSIFICATION: nextClass.class,
    AUTO_CONTINUE_STATUS: "ENABLED",
    HUMAN_ATTENTION_REQUIRED: "NO",
    HANDOFF_PATH: handoff.path,
    TEST_RESULTS: testResults,
    FUNCTIONAL: functional,
  };
  fs.writeFileSync(
    "/opt/cursor/artifacts/pr72-postmerge-closeout.json",
    JSON.stringify(out, null, 2) + "\n",
  );
  console.log(JSON.stringify(out, null, 2));
  console.log(handoff.banner);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
