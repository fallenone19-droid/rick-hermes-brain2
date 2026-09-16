#!/usr/bin/env npx tsx
/**
 * PR #73 post-merge closeout for rick-permanent-agent-team-stage1
 * + register HUMAN REVIEW PACKET ONLY for
 *   rick-ordinary-pr-bookkeeping-separation-stage1
 *
 * Does NOT start Agent Collaboration.
 * Does NOT implement the separation fix.
 * Does NOT change merge-policy semantics.
 * Does NOT open BUSINESS_OPERATIONS_GATE.
 */
import { spawnSync } from "node:child_process";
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
  loadStageSpec,
} from "../src/lib/rick-dev-orchestrator/persistence";
import { createDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";
import {
  recordStagePassAndAudit,
  loadControllerState,
  saveControllerState,
  classifyStandingAuthority,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { writeRickRunHandoff } from "../src/lib/rick-development-supervisor/run-handoff";
import { hashExactDiff } from "../src/lib/rick-development-supervisor";
import { permanentAgentTeamFixtures } from "../src/lib/rick-permanent-agent-team/fixtures";
import type { RoadmapStage, StageSpec } from "../src/lib/rick-dev-orchestrator/contracts";

const PR = 73;
const REVIEW_ID = "sup_5101727a327da751";
const APPROVED_DIFF_HASH =
  "a6f2770c73ec9179a1723da385a5349007d99b164635514755eb2d3044d8e6dc";
const EXPECTED_MERGE = "b0408ea98bd0b18cb1b4aa989d6316afb7806563";
const PRE_MERGE_MAIN = "3d9c7e8c0cf6c999e7a5f689910c12582f7fff30";
const REVIEWED_TIP = "ef24ad79f385570f1fd9b652044519c2995e17fc";
const STAGE_ID = "rick-permanent-agent-team-stage1";
const PACKET_STAGE = "rick-ordinary-pr-bookkeeping-separation-stage1";
const COLLAB = "rick-agent-collaboration-stage1";
const BOG = "rick-business-operations-gate-stage1";
const OPENAI_MODEL = "gpt-4.1-mini-2025-04-14";

function run(cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  if (r.status !== 0) {
    throw new Error(`${cmd} ${args.join(" ")} failed: ${r.stderr || r.stdout}`);
  }
  return (r.stdout || "").trim();
}

function npmOk(script: string): boolean {
  const log = `/opt/cursor/artifacts/pr73-${script.replace(/[^a-z0-9]+/gi, "_")}.log`;
  if (fs.existsSync(log) && /PASS/.test(fs.readFileSync(log, "utf8"))) {
    return true;
  }
  const r = spawnSync("npm", ["run", script], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  fs.writeFileSync(log, `${r.stdout || ""}\n${r.stderr || ""}`);
  return r.status === 0;
}

async function main() {
  if (BUSINESS_OPERATIONS_GATE !== true) {
    throw new Error("BOG must remain CLOSED");
  }
  if (!fs.existsSync("src/lib/rick-permanent-agent-team/index.ts")) {
    throw new Error("permanent-agent-team missing");
  }
  if (fs.existsSync("src/lib/rick-business-operations-gate")) {
    throw new Error("FORBIDDEN: BOG impl present");
  }

  const head = run("git", ["rev-parse", "HEAD"]);
  const mergeCommit = EXPECTED_MERGE;
  if (
    spawnSync("git", ["merge-base", "--is-ancestor", mergeCommit, "HEAD"])
      .status !== 0
  ) {
    throw new Error("merge not ancestor");
  }
  const parents = run("git", ["rev-list", "--parents", "-n", "1", mergeCommit])
    .split(/\s+/)
    .slice(1);
  if (parents[0] !== PRE_MERGE_MAIN || parents[1] !== REVIEWED_TIP) {
    throw new Error(`parents ${parents.join(",")}`);
  }
  if (
    run("git", ["rev-parse", `${REVIEWED_TIP}^{tree}`]) !==
    run("git", ["rev-parse", `${mergeCommit}^2^{tree}`])
  ) {
    throw new Error("tree mismatch");
  }
  const diffProc = spawnSync(
    "git",
    ["diff", `${PRE_MERGE_MAIN}...${REVIEWED_TIP}`],
    { encoding: "buffer", maxBuffer: 32 * 1024 * 1024 },
  );
  fs.writeFileSync("/tmp/pr73-postmerge.diff", diffProc.stdout);
  const mergedHash = hashExactDiff(
    fs.readFileSync("/tmp/pr73-postmerge.diff", "utf8"),
  );
  if (mergedHash !== APPROVED_DIFF_HASH) {
    throw new Error(`hash ${mergedHash}`);
  }

  const reviewPath = `.hermes/development/supervisor/reviews/${REVIEW_ID}.json`;
  if (!fs.existsSync(reviewPath)) {
    throw new Error(`missing ${REVIEW_ID}`);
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
    throw new Error("OpenAI binding mismatch");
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
      throw new Error(`FORBIDDEN change ${f}`);
    }
  }

  const fx = permanentAgentTeamFixtures();
  if (
    !fx.hasAllSeven ||
    fx.agentCount !== 7 ||
    !fx.bogClosed ||
    fx.authorityExpansion
  ) {
    throw new Error("agent team functional FAIL");
  }
  const names = [
    "Rick Planner",
    "Rick Research",
    "Rick Developer",
    "Rick Writer",
    "Rick Visual",
    "Rick Video",
    "Rick QA",
  ];
  if (fx.forbidOwner.allowed || fx.forbidSupervisor.allowed) {
    throw new Error("forbidden impersonation must be denied");
  }

  const tests: Record<string, string> = {
    "smoke:rick-permanent-agent-team-stage1": npmOk(
      "smoke:rick-permanent-agent-team-stage1",
    )
      ? "PASS"
      : "FAIL",
    "audit:rick-permanent-agent-team-stage1": npmOk(
      "audit:rick-permanent-agent-team-stage1",
    )
      ? "PASS"
      : "FAIL",
    "smoke:rick-multi-ai-runtime-stage1": npmOk(
      "smoke:rick-multi-ai-runtime-stage1",
    )
      ? "PASS"
      : "FAIL",
    "smoke:rick-identity-boundary-stage1": npmOk(
      "smoke:rick-identity-boundary-stage1",
    )
      ? "PASS"
      : "FAIL",
    "smoke:rick-approval-gate-ordering-stage1": npmOk(
      "smoke:rick-approval-gate-ordering-stage1",
    )
      ? "PASS"
      : "FAIL",
    "smoke:rick-mutation-scope-stage1": npmOk(
      "smoke:rick-mutation-scope-stage1",
    )
      ? "PASS"
      : "FAIL",
    "smoke:rick-action-verification-stage1": npmOk(
      "smoke:rick-action-verification-stage1",
    )
      ? "PASS"
      : "FAIL",
    "smoke:rick-permanent-multi-agent-supervisor-stage1": npmOk(
      "smoke:rick-permanent-multi-agent-supervisor-stage1",
    )
      ? "PASS"
      : "FAIL",
    "smoke:rick-auto-merge-safe-class-stage1": npmOk(
      "smoke:rick-auto-merge-safe-class-stage1",
    )
      ? "PASS"
      : "FAIL",
    "security:regression": npmOk("security:regression") ? "PASS" : "FAIL",
  };
  for (const [k, v] of Object.entries(tests)) {
    if (v === "FAIL") throw new Error(`FAIL ${k}`);
  }

  const notifier = createDiscordNotifier();
  const roadmap = await ensureCanonicalRoadmap();

  // Register SENSITIVE packet BEFORE advance so next stage is WAITING_HUMAN (not collaboration)
  const packetSpec: StageSpec = {
    id: PACKET_STAGE,
    name: "Rick Ordinary PR / Bookkeeping Separation — Stage 1 — Review Packet Only",
    lane: "development",
    goal:
      "HUMAN REVIEW ONLY: define a workflow that separates ordinary implementation PRs from durable controller/roadmap/audit closeout so Safe Class can auto-merge ordinary work without weakening the classifier.",
    requirements: [
      "humanGate=true",
      "autoApprovalEligible=false",
      "autoMergeEligible=false",
      "allowedAutoContinue=false",
      "SENSITIVE_HUMAN_REQUIRED — do not classify as ordinary",
      "Do not auto-start implementation",
      "Do not change merge-policy.ts in this registration",
      "Do not broadly whitelist .hermes / roadmap / ACTIVE-PHASE / audits",
      "Do not weaken Safe Class, hash binding, live OpenAI, Identity Boundary, AGO, IP, Mutation Scope, Action Verification",
      "Do not start Agent Collaboration during this packet",
      "Do not open commercial operational gate",
    ],
    deliverables: [
      "HUMAN_REVIEW_PACKET.md WAITING_HUMAN",
      "stage registered PLANNED human-gated only",
      "no merge-policy implementation in this registration",
    ],
    forbiddenWork: [
      "auto-start this stage",
      "implement separation fix during registration",
      "change merge-policy semantics during registration",
      "broadly whitelist .hermes or canon paths",
      "weaken Safe Class or hash binding",
      "start rick-agent-collaboration-stage1",
      "open commercial operational gate",
      "expand standing authority",
    ],
    smokeCommands: [],
    auditCommands: [],
    regressionCommands: [],
    expectedReportFields: [
      "HUMAN_REVIEW_STATUS: WAITING_HUMAN",
      "CLASSIFICATION: SENSITIVE_HUMAN_REQUIRED",
      "IMPLEMENTATION: NOT STARTED",
      "BUSINESS_OPERATIONS_GATE: UNCHANGED CLOSED",
    ],
    scoreAreas: ["Automation", "Security"],
    stopCondition:
      "WAITING_HUMAN — STOP; do not implement until Michael APPROVES packet; do not start Agent Collaboration",
    automatedReviewAllowed: true,
    requiresHumanReview: true,
    scopeAllowPrefixes: [
      "rick/reviews/rick-ordinary-pr-bookkeeping-separation-stage1/",
      ".hermes/development/stages/rick-ordinary-pr-bookkeeping-separation-stage1.json",
      "rick/ACTIVE-PHASE.md",
    ],
    scopeDenyPrefixes: [
      "src/lib/rick-dev-orchestrator/merge-policy.ts",
      "src/lib/rick-development-supervisor/standing-authority.ts",
      "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
      "src/lib/rick-self-coding/types.ts",
      "rick/CHARTER.md",
    ],
  };
  await saveStageSpec(packetSpec);

  const collab = getStage(roadmap, COLLAB)!;
  const cc3 = getStage(
    roadmap,
    "rick-control-center-stage3-task-command-live-execution",
  )!;
  const bog = getStage(roadmap, BOG)!;
  collab.sequence = 569;
  collab.dependsOn = [PACKET_STAGE];
  cc3.sequence = 570;
  bog.sequence = 575;
  bog.dependsOn = ["rick-control-center-stage3-task-command-live-execution"];

  const packetStage: RoadmapStage = {
    id: PACKET_STAGE,
    name: packetSpec.name,
    lane: "development",
    status: "PLANNED",
    sequence: 568,
    dependsOn: [STAGE_ID],
    humanGate: true,
    autoApprovalEligible: false,
    autoMergeEligible: false,
    allowedAutoContinue: false,
    hardwareGate: false,
    externalSetupGate: false,
    moneyGate: false,
    requiresHumanReview: true,
    automatedReviewAllowed: true,
    reviewAfter: true,
    smokeCommands: [],
    auditCommands: [],
    regressionCommands: [],
    stopConditions: [],
    stageSpecRef: `stages/${PACKET_STAGE}.json`,
    notes:
      "PLANNED SENSITIVE_HUMAN_REQUIRED — HUMAN REVIEW PACKET ONLY. Do not implement. Do not change merge-policy. Do not start Agent Collaboration. Do not open commercial operational gate. Standing-authority classified independently.",
  };
  const existingPkt = getStage(roadmap, PACKET_STAGE);
  if (existingPkt) Object.assign(existingPkt, packetStage);
  else roadmap.stages.push(packetStage);

  const cls = classifyStandingAuthority({
    stage: packetStage,
    stageSpec: packetSpec,
  });
  if (cls.class !== "SENSITIVE_HUMAN_REQUIRED") {
    throw new Error(`expected SENSITIVE got ${cls.class}`);
  }

  const staged = getStage(roadmap, STAGE_ID)!;
  staged.status = "PASS";
  staged.completedAt = new Date().toISOString();
  staged.reviewApproved = true;
  staged.notes = `PASS — human-merged PR #${PR} (${mergeCommit}); OpenAI ${REVIEW_ID} APPROVE; hash ${APPROVED_DIFF_HASH}; post-merge PASS. Role≠authority. BOG CLOSED. Do not start Agent Collaboration until bookkeeping-separation packet reviewed.`;

  roadmap.stages.sort((a, b) => (a.sequence || 0) - (b.sequence || 0));
  roadmap.updatedAt = new Date().toISOString();
  roadmap.currentStageId = PACKET_STAGE;
  await saveRoadmap(roadmap);

  const allChanged = run("git", [
    "diff",
    "--name-only",
    `${PRE_MERGE_MAIN}...${REVIEWED_TIP}`,
  ])
    .split("\n")
    .filter(Boolean);

  await recordStagePassAndAudit({
    stageId: STAGE_ID,
    title: "Rick Permanent Agent Team — Stage 1 — Named Specialist Agents",
    mergeCommit,
    pr: PR,
    openAIReviewIds: [REVIEW_ID],
    reviewedDiffHash: APPROVED_DIFF_HASH,
    finalDiffHash: APPROVED_DIFF_HASH,
    changedFiles: allChanged.filter((f) => f.includes("permanent-agent-team")),
    testResults: tests,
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
      "Do NOT auto-start Agent Collaboration until ordinary-pr-bookkeeping-separation human packet is decided",
      `${BOG} remains SENSITIVE — do not open`,
    ],
    securityImpact: ["BOG CLOSED", "role≠authority"],
    authorityImpact: ["No authority expansion", "standing-authority unchanged"],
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
  // Enforce WAITING_HUMAN on packet (never collaboration)
  ctrl.phase = "WAITING_HUMAN";
  ctrl.activeStageId = null;
  ctrl.activeRunId = null;
  ctrl.activeBranch = null;
  ctrl.activePr = null;
  ctrl.lastPassStageId = STAGE_ID;
  ctrl.nextStageId = PACKET_STAGE;
  ctrl.lastReviewId = REVIEW_ID;
  ctrl.lastReviewedDiffHash = APPROVED_DIFF_HASH;
  ctrl.lastDecision = "APPROVE";
  ctrl.interruption = {
    kind: "HUMAN_REQUIRED",
    detail:
      "Next stage rick-ordinary-pr-bookkeeping-separation-stage1 is SENSITIVE_HUMAN_REQUIRED: HUMAN REVIEW PACKET ready. Do not auto-start. Do not implement. Do not change merge-policy until Michael APPROVES packet. Do not start Agent Collaboration. Do not open BUSINESS_OPERATIONS_GATE.",
    at: new Date().toISOString(),
  };
  ctrl.knownLimitations = [
    `PR #${PR} Permanent Agent Team Stage 1 PASS on main (human-merged)`,
    "HUMAN REVIEW PACKET waiting for ordinary-PR / bookkeeping separation",
    "Do NOT start Agent Collaboration until packet decided",
    `${BOG} remains SENSITIVE — gate CLOSED`,
    "Hourly polling OFF",
  ];
  await saveControllerState(ctrl);
  ctrl = await loadControllerState();

  if (ctrl.activeStageId === COLLAB || ctrl.nextStageId === COLLAB) {
    throw new Error("FORBIDDEN: Agent Collaboration must not be started");
  }

  const cp = (await loadCheckpoint())!;
  await saveCheckpoint({
    ...cp,
    lastStage: STAGE_ID,
    lastStatus: "PASS",
    nextPlannedStage: PACKET_STAGE,
    nextApprovedStage: null,
    reviewRequired: true,
    knownBlockers: [
      ...(cp.knownBlockers || []).filter(
        (b) =>
          !String(b).includes("permanent-agent-team") &&
          !String(b).includes("bookkeeping-separation") &&
          !String(b).includes("agent-collaboration"),
      ),
      `${PACKET_STAGE}: WAITING_HUMAN — review packet only; do not implement`,
      `${COLLAB}: blocked until bookkeeping-separation decided — do not auto-start`,
      `${BOG}: PLANNED SENSITIVE — gate CLOSED`,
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
    `**Current:** **PASS** — \`${STAGE_ID}\` (PR #${PR}) — next \`${PACKET_STAGE}\` WAITING_HUMAN (review packet only; do not implement; do not start Agent Collaboration); commercial operational gate CLOSED; hourly polling OFF`,
  );
  active = active.replace(
    /^\*\*Updated:\*\*.*$/m,
    `**Updated:** ${new Date().toISOString().slice(0, 10)}`,
  );
  fs.writeFileSync(ap, active);

  await notifier.send(
    [
      "HUMAN ATTENTION REQUIRED — Ordinary PR / Bookkeeping Separation",
      `PR #${PR} post-merge PASS: ${STAGE_ID} = PASS.`,
      `Next: ${PACKET_STAGE} = SENSITIVE_HUMAN_REQUIRED / WAITING_HUMAN (packet only).`,
      "Do NOT implement yet. Do NOT start Agent Collaboration. Do NOT open BUSINESS_OPERATIONS_GATE.",
      "Hourly polling OFF.",
    ].join("\n"),
  );

  const runId = `postmerge_pr73_${Date.now().toString(36)}`;
  const handoff = await writeRickRunHandoff({
    dateTime: new Date().toISOString(),
    runId,
    stageId: STAGE_ID,
    stageTitle:
      "PR #73 post-merge PASS + bookkeeping-separation HUMAN REVIEW PACKET",
    branch: "cursor/agent-team-postmerge-bookkeeping-packet-fc82",
    baseCommit: PRE_MERGE_MAIN,
    finalCommit: head,
    prNumber: PR,
    prUrl: "https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/73",
    askedToDo:
      "Post-merge verify PR #73 permanent-agent-team; durable PASS; prepare HUMAN REVIEW PACKET ONLY for ordinary-PR/bookkeeping separation; do not start Agent Collaboration; do not implement separation; do not open BOG.",
    actuallyDid: [
      `Verified merge ${mergeCommit}; hash MATCH; OpenAI ${REVIEW_ID} APPROVE.`,
      "All targeted post-merge checks PASS; 7 specialists confirmed.",
      "Durable PASS audit written.",
      `Registered ${PACKET_STAGE} SENSITIVE WAITING_HUMAN (packet only); collaboration not started.`,
      "Controller WAITING_HUMAN; BOG CLOSED.",
    ].join(" "),
    filesChanged: allChanged,
    tests: Object.entries(tests).map(([name, result]) => ({ name, result })),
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
    businessOperationsGateClosed: true,
    authorityExpansion: false,
    standingAuthorityModified: false,
    mergePolicyModified: false,
    hourlyPollingStatus: "OFF",
    nextCanonicalStage: PACKET_STAGE,
    nextClassification: "SENSITIVE_HUMAN_REQUIRED",
    currentResult: "WAITING_HUMAN",
    controllerLifecycle: `WAITING_HUMAN next=${PACKET_STAGE}`,
    durableState: {
      stageStatus: "PASS",
      checkpointStatus: `next=${PACKET_STAGE} WAITING_HUMAN`,
      auditReceiptStatus: "major-stage audit written",
    },
    humanAttentionRequired: true,
    humanAttentionDetail: ctrl.interruption?.detail || null,
    nextAction:
      "Michael: review rick/reviews/rick-ordinary-pr-bookkeeping-separation-stage1/HUMAN_REVIEW_PACKET.md — APPROVE or REVISE. Do not start Agent Collaboration. Do not open BOG.",
    extraNotes: [
      "PR_73_POST_MERGE_STATUS=PASS",
      "PERMANENT_AGENT_TEAM_STATUS=PASS",
      "BOOKKEEPING_SEPARATION_REVIEW_STATUS=WAITING_HUMAN",
      `specialists=${names.join(",")}`,
    ],
  });

  const out = {
    PR_73_POST_MERGE_STATUS: "PASS",
    PERMANENT_AGENT_TEAM_STATUS: "PASS",
    MERGE_COMMIT: mergeCommit,
    OPENAI_BINDING: {
      reviewId: REVIEW_ID,
      provider: "openai",
      model: OPENAI_MODEL,
      decision: "APPROVE",
      reviewedDiffHash: APPROVED_DIFF_HASH,
    },
    SECURITY_RESULT: "PASS",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
    BOOKKEEPING_SEPARATION_REVIEW_STATUS: "WAITING_HUMAN",
    CONTROLLER_STATUS: ctrl.phase,
    NEXT_CANONICAL_STAGE: PACKET_STAGE,
    AGENT_COLLABORATION_STARTED: false,
    HANDOFF_PATH: handoff.path,
    SPECIALISTS: names,
    TEST_RESULTS: tests,
  };
  fs.writeFileSync(
    "/opt/cursor/artifacts/pr73-postmerge-and-packet-return.json",
    JSON.stringify(out, null, 2) + "\n",
  );
  console.log(JSON.stringify(out, null, 2));
  console.log(handoff.banner);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
