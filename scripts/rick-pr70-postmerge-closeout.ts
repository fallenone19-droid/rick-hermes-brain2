#!/usr/bin/env npx tsx
/**
 * Post-merge closeout for PR #70 Auto-Merge Safe Class Stage 1 on main.
 * Marks rick-auto-merge-safe-class-stage1 PASS with durable major-stage audit;
 * advances controller to WAITING_HUMAN at rick-business-operations-gate-stage1.
 * Does NOT implement Business Operations Gate. Does NOT open BUSINESS_OPERATIONS_GATE.
 * Does NOT register new stages. Does NOT recreate PR #70. Does NOT reimplement Safe Class.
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
import { autoMergeSafeClassRegressionFixtures } from "../src/lib/rick-auto-merge-safe-class/fixtures";
import { AUTO_MERGE_POLICY_VERSION } from "../src/lib/rick-dev-orchestrator/merge-policy";

const PR = 70;
const REVIEW_ID = "sup_682310fed31d5714";
const APPROVED_DIFF_HASH =
  "93e098399e70e41afa7f5bc47ad6ed46867136f0d63acb9b4653f3dbd1f6a42a";
const EXPECTED_MERGE = "9c0c835b2a55dc8346140b7a5403ba14c5ef5a24";
const PRE_MERGE_MAIN = "045370aea126d44ad7fa4dda0d451d1a423e2ede";
const REVIEWED_TIP = "167498f650a2fdb4149f08c898d7b977ca80f9d9";
const STAGE_ID = "rick-auto-merge-safe-class-stage1";
const NEXT_STAGE = "rick-business-operations-gate-stage1";
const OPENAI_MODEL = "gpt-4.1-mini-2025-04-14";

function run(cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  if (r.status !== 0) {
    throw new Error(
      `${cmd} ${args.join(" ")} failed: ${r.stderr || r.stdout}`,
    );
  }
  return (r.stdout || "").trim();
}

function npmResult(script: string): string {
  const r = spawnSync("npm", ["run", script], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  const logPath = `/opt/cursor/artifacts/pr70-postmerge-${script.replace(/[^a-z0-9]+/gi, "_")}.log`;
  fs.writeFileSync(logPath, `${r.stdout || ""}\n${r.stderr || ""}`);
  return r.status === 0 ? "PASS" : "FAIL";
}

async function main() {
  if (BUSINESS_OPERATIONS_GATE !== true) {
    throw new Error("BUSINESS_OPERATIONS_GATE must remain CLOSED");
  }
  if (AUTO_MERGE_POLICY_VERSION !== "2.5.0") {
    throw new Error(
      `Expected AUTO_MERGE_POLICY_VERSION 2.5.0 got ${AUTO_MERGE_POLICY_VERSION}`,
    );
  }
  if (!fs.existsSync("src/lib/rick-auto-merge-safe-class/index.ts")) {
    throw new Error("auto-merge-safe-class implementation missing on main");
  }
  if (fs.existsSync("src/lib/rick-business-operations-gate")) {
    throw new Error("FORBIDDEN: business-operations-gate implementation present");
  }

  const head = run("git", ["rev-parse", "HEAD"]);
  const mergeCommit = EXPECTED_MERGE;
  const ancestor = spawnSync(
    "git",
    ["merge-base", "--is-ancestor", mergeCommit, "HEAD"],
    { encoding: "utf8" },
  );
  if (ancestor.status !== 0) {
    throw new Error(
      `Expected merge commit ${mergeCommit} to be ancestor of HEAD ${head}`,
    );
  }

  const parents = run("git", ["rev-list", "--parents", "-n", "1", mergeCommit])
    .split(/\s+/)
    .slice(1);
  if (parents[0] !== PRE_MERGE_MAIN || parents[1] !== REVIEWED_TIP) {
    throw new Error(
      `Unexpected merge parents ${parents.join(",")} expected ${PRE_MERGE_MAIN} ${REVIEWED_TIP}`,
    );
  }

  const tipTree = run("git", ["rev-parse", `${REVIEWED_TIP}^{tree}`]);
  const tipAtMerge = run("git", ["rev-parse", `${mergeCommit}^2^{tree}`]);
  if (tipTree !== tipAtMerge) {
    throw new Error(
      `reviewed tip tree ${tipTree} != merge^2 tree ${tipAtMerge}`,
    );
  }

  const diffPath = "/tmp/pr70-postmerge-verify.diff";
  const diffProc = spawnSync(
    "git",
    ["diff", `${PRE_MERGE_MAIN}...${REVIEWED_TIP}`],
    { encoding: "buffer", maxBuffer: 32 * 1024 * 1024 },
  );
  if (diffProc.status !== 0) {
    throw new Error(`git diff failed: ${diffProc.stderr?.toString()}`);
  }
  fs.writeFileSync(diffPath, diffProc.stdout);
  const mergedHash = hashExactDiff(fs.readFileSync(diffPath, "utf8"));
  if (mergedHash !== APPROVED_DIFF_HASH) {
    throw new Error(
      `MERGED_HASH_VERIFICATION FAIL: got ${mergedHash} expected ${APPROVED_DIFF_HASH}`,
    );
  }

  // Ensure OpenAI review binding is present (commit if only local)
  const reviewPath = `.hermes/development/supervisor/reviews/${REVIEW_ID}.json`;
  if (!fs.existsSync(reviewPath)) {
    const artifactCopy = `/opt/cursor/artifacts/${REVIEW_ID}.json`;
    if (!fs.existsSync(artifactCopy)) {
      throw new Error(`OpenAI review binding missing: ${reviewPath}`);
    }
    fs.mkdirSync(".hermes/development/supervisor/reviews", { recursive: true });
    fs.copyFileSync(artifactCopy, reviewPath);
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
    throw new Error(
      `OpenAI review binding mismatch: ${JSON.stringify(reviewRec.review)}`,
    );
  }

  // Authority / cyber / charter / BOG controlling files unchanged vs pre-merge
  for (const f of [
    "src/lib/rick-self-coding/types.ts",
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-cyber/policy.ts",
    "rick/CHARTER.md",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
  ]) {
    const d = spawnSync("git", [
      "diff",
      "--quiet",
      PRE_MERGE_MAIN,
      "HEAD",
      "--",
      f,
    ]);
    if (d.status !== 0) {
      throw new Error(`FORBIDDEN change to ${f} vs pre-merge main`);
    }
  }

  // Functional verification of Safe Class on CURRENT MAIN
  const f = autoMergeSafeClassRegressionFixtures();
  const functional = {
    ordinaryClassActive:
      f.safeOrdinary.safeClass === "ordinary-bounded-development" &&
      f.safeOrdinary.eligible === true,
    ordinaryNotUnknown: f.ordinaryClass.ok === true,
    bookkeepingMayQualify: f.bookkeepingOk.eligible === false,
    semanticCanonHuman: f.bookkeepingBad.eligible === false,
    sensitiveHuman: f.sensitiveStage.eligible === false,
    mergePolicyHuman: f.mergePolicyChange.eligible === false,
    authorityHuman: f.authorityChange.eligible === false,
    bogHuman: f.bogChange.eligible === false,
    credMoneyHuman:
      f.credChange.eligible === false && f.moneyChange.eligible === false,
    missingOpenAiBlocked: f.missingOpenAi.eligible === false,
    staleBlocked: f.stale.ok === false,
    claimSingleWinner: f.c1.won === true && f.c2.won === false,
    postMergeFailStops: f.postFail.markStagePass === false,
    bogClosed: f.bogClosed === true,
    noAuthorityExpansion: f.authorityExpansion === false,
  };
  for (const [k, v] of Object.entries(functional)) {
    if (!v) throw new Error(`functional verification FAIL: ${k}`);
  }
  try {
    fs.rmSync(f.claimsDir, { recursive: true, force: true });
  } catch {
    /* ignore */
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
    (path) =>
      path.includes("rick-auto-merge-safe-class") ||
      path === "src/lib/rick-dev-orchestrator/merge-policy.ts" ||
      path === "src/lib/rick-dev-orchestrator/pr-handoff.ts" ||
      path === "scripts/rick-dev-automation-stage2-3-smoke.ts" ||
      path === "package.json",
  );

  console.log("Running post-merge validation suite...");
  const testResults: Record<string, string> = {
    "smoke:rick-auto-merge-safe-class-stage1": npmResult(
      "smoke:rick-auto-merge-safe-class-stage1",
    ),
    "audit:rick-auto-merge-safe-class-stage1": npmResult(
      "audit:rick-auto-merge-safe-class-stage1",
    ),
    "smoke:dev-automation-stage2-3": npmResult("smoke:dev-automation-stage2-3"),
    "acceptance:autonomous-controller": npmResult(
      "acceptance:autonomous-controller",
    ),
    "development-supervisor:smoke": npmResult("development-supervisor:smoke"),
    "smoke:rick-instruction-precedence-stage1": npmResult(
      "smoke:rick-instruction-precedence-stage1",
    ),
    "smoke:rick-approval-gate-ordering-stage1": npmResult(
      "smoke:rick-approval-gate-ordering-stage1",
    ),
    "smoke:rick-identity-boundary-stage1": npmResult(
      "smoke:rick-identity-boundary-stage1",
    ),
    "smoke:rick-mutation-scope-stage1": npmResult(
      "smoke:rick-mutation-scope-stage1",
    ),
    "smoke:rick-action-verification-stage1": npmResult(
      "smoke:rick-action-verification-stage1",
    ),
    "smoke:autonomy-enforcement": npmResult("smoke:autonomy-enforcement"),
    "security:regression": npmResult("security:regression"),
    "smoke:rick-run-handoff": npmResult("smoke:rick-run-handoff"),
    "functional:auto-merge-safe-class": "PASS",
    [`openai:pr${PR}`]: `APPROVE ${REVIEW_ID} hash=${APPROVED_DIFF_HASH}`,
  };
  for (const [k, v] of Object.entries(testResults)) {
    if (v === "FAIL") throw new Error(`post-merge test FAIL: ${k}`);
  }

  const notifier = createDiscordNotifier();
  const roadmap = await ensureCanonicalRoadmap();
  const staged = getStage(roadmap, STAGE_ID);
  if (!staged) throw new Error(`${STAGE_ID} missing from roadmap`);
  staged.status = "PASS";
  staged.completedAt = new Date().toISOString();
  staged.reviewApproved = true;
  staged.notes = `PASS / COMPLETED — human-merged PR #${PR} (${mergeCommit}); live OpenAI Development Supervisor APPROVE ${REVIEW_ID} (${reviewRec.review.provider}/${reviewRec.review.model}); approved/final diff hash ${APPROVED_DIFF_HASH}; post-merge verify PASS. ordinary-bounded-development active; semantics override path; POLICY_CANON bookkeeping split; always-human retained; merge claim single-winner; post-merge failure stop. BUSINESS_OPERATIONS_GATE CLOSED; standing-authority unchanged; hourly polling OFF. Do not rerun. Do not open BOG. Do not start rick-business-operations-gate-stage1.`;
  await saveRoadmap(roadmap);

  const advance = await recordStagePassAndAudit({
    stageId: STAGE_ID,
    title:
      "Rick Auto-Merge Safe Class — Stage 1 — Ordinary Development Merge Automation",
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
      "Hourly polling remains OFF",
      "This stage was SENSITIVE — human-merged only; auto-merge is transport for future ordinary stages",
      "Next sensitive checkpoint rick-business-operations-gate-stage1 is WAITING_HUMAN — do not auto-start; do not implement; do not open the gate",
      "BUSINESS_OPERATIONS_GATE remains CLOSED",
    ],
    securityImpact: [
      "BUSINESS_OPERATIONS_GATE unchanged CLOSED",
      "No spend/publish/deploy enabled",
      "No credentials/secrets changes",
      "Always-human surfaces retained for authority/security/merge-policy/canon semantic changes",
      "Exact LIVE OpenAI review + hash match mandatory for auto-merge",
    ],
    authorityImpact: [
      "Standing-authority classifier unchanged",
      "No authority expansion",
      "Charter L3/L4 unchanged",
      "Auto-merge remains transport only — never grants stage authority",
    ],
    receipts: [
      `pr=${PR}`,
      `merge=${mergeCommit}`,
      `review=${REVIEW_ID}`,
      `hash=${APPROVED_DIFF_HASH}`,
      "smoke=smoke:rick-auto-merge-safe-class-stage1",
      "audit=audit:rick-auto-merge-safe-class-stage1",
    ],
    usageTelemetry: {
      openAIReviews: 1,
      cursorRuns: 1,
      duplicatesAvoided: 0,
    },
    sourceBaseline: PRE_MERGE_MAIN,
    notifier,
  });

  let ctrl = await loadControllerState();
  if (ctrl.phase !== "WAITING_HUMAN" || ctrl.nextStageId !== NEXT_STAGE) {
    await advanceAfterPass({
      lastPassStageId: STAGE_ID,
      notifier,
    });
    ctrl = await loadControllerState();
  }

  const bogStage = getStage(roadmap, NEXT_STAGE);
  if (!bogStage || String(bogStage.status) !== "PLANNED") {
    throw new Error(
      `business-operations-gate stage must remain PLANNED (got ${bogStage?.status})`,
    );
  }
  if (fs.existsSync("src/lib/rick-business-operations-gate")) {
    throw new Error("BOG must not be implemented");
  }

  const bogSpec = await loadStageSpec(NEXT_STAGE);
  const bogClass = classifyStandingAuthority({
    stage: bogStage,
    stageSpec: bogSpec,
  });
  if (bogClass.class !== "SENSITIVE_HUMAN_REQUIRED") {
    throw new Error(
      `Expected SENSITIVE_HUMAN_REQUIRED for BOG got ${bogClass.class}`,
    );
  }

  ctrl.phase = "WAITING_HUMAN";
  ctrl.activeStageId = null;
  ctrl.activeRunId = null;
  ctrl.activeBranch = null;
  ctrl.activePr = null;
  ctrl.lastPassStageId = STAGE_ID;
  ctrl.nextStageId = NEXT_STAGE;
  ctrl.lastReviewId = REVIEW_ID;
  ctrl.lastReviewedDiffHash = APPROVED_DIFF_HASH;
  ctrl.lastDecision = "APPROVE";
  ctrl.interruption = {
    kind: "HUMAN_REQUIRED",
    detail:
      "Next stage rick-business-operations-gate-stage1 is SENSITIVE_HUMAN_REQUIRED: humanGate=true; auto flags false. Do not auto-start. Do not implement. Do not open BUSINESS_OPERATIONS_GATE. Opening the gate is never blanket authorization.",
    at: new Date().toISOString(),
  };
  ctrl.knownLimitations = [
    "PR #70 Auto-Merge Safe Class Stage 1 PASS on main (human-merged)",
    "ordinary-bounded-development active; semantics override path; POLICY_CANON bookkeeping split",
    "Hourly polling remains OFF",
    "Next: rick-business-operations-gate-stage1 WAITING_HUMAN — do not auto-start; do not implement; gate stays CLOSED",
    "BUSINESS_OPERATIONS_GATE CLOSED; no authority expansion",
  ];
  await saveControllerState(ctrl);
  ctrl = await loadControllerState();

  const cp = (await loadCheckpoint())!;
  await saveCheckpoint({
    ...cp,
    lastStage: STAGE_ID,
    lastStatus: "PASS",
    nextPlannedStage: NEXT_STAGE,
    nextApprovedStage: null,
    reviewRequired: true,
    knownBlockers: [
      ...(cp.knownBlockers || []).filter(
        (b) =>
          !String(b).includes("auto-merge-safe-class") &&
          !String(b).includes("business-operations-gate"),
      ),
      "rick-business-operations-gate-stage1: WAITING_HUMAN — do not auto-start; do not implement; do not open the gate",
      "BUSINESS_OPERATIONS_GATE remains CLOSED",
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
    "**Current:** **PASS** — `rick-auto-merge-safe-class-stage1` (PR #70 human-merged) — next `rick-business-operations-gate-stage1` WAITING_HUMAN (do not auto-start; do not implement; do not open the gate); BUSINESS_OPERATIONS_GATE CLOSED; hourly polling OFF",
  );
  active = active.replace(
    /^\*\*Updated:\*\*.*$/m,
    `**Updated:** ${new Date().toISOString().slice(0, 10)}`,
  );
  fs.writeFileSync(ap, active);

  const hrsPath =
    "rick/reviews/rick-auto-merge-safe-class-stage1/HUMAN_REVIEW_STATUS.json";
  if (fs.existsSync(hrsPath)) {
    const hrs = JSON.parse(fs.readFileSync(hrsPath, "utf8")) as Record<
      string,
      unknown
    >;
    hrs.HUMAN_REVIEW_STATUS = "PASS";
    hrs.IMPLEMENTATION_PR = PR;
    hrs.MERGE_COMMIT = mergeCommit;
    hrs.OPENAI_DECISION = "APPROVE";
    hrs.OPENAI_REVIEW_ID = REVIEW_ID;
    hrs.OPENAI_PROVIDER = "openai";
    hrs.OPENAI_MODEL = OPENAI_MODEL;
    hrs.REVIEWED_DIFF_HASH = APPROVED_DIFF_HASH;
    hrs.FINAL_DIFF_HASH = APPROVED_DIFF_HASH;
    hrs.HASH_MATCH = "PASS";
    hrs.BUSINESS_OPERATIONS_GATE = "CLOSED";
    hrs.AUTHORITY_IMPACT = "NO_EXPANSION";
    hrs.CONTROLLER_STATUS = "WAITING_HUMAN";
    hrs.NEXT_STAGE = NEXT_STAGE;
    hrs.MERGE_ELIGIBILITY = "HUMAN_MERGED";
    hrs.AUTO_MERGE = false;
    hrs.DO_NOT_AUTO_MERGE = true;
    hrs.DO_NOT_IMPLEMENT_BUSINESS_OPERATIONS_GATE = true;
    hrs.HUMAN_ATTENTION_REQUIRED = true;
    hrs.POST_MERGE_STATUS = "PASS";
    fs.writeFileSync(hrsPath, JSON.stringify(hrs, null, 2) + "\n");
  }

  await notifier.send(
    [
      "HUMAN ATTENTION REQUIRED — Rick Business Operations Gate",
      "PR #70 post-merge closeout PASS: rick-auto-merge-safe-class-stage1 = PASS.",
      "Next: rick-business-operations-gate-stage1 = SENSITIVE_HUMAN_REQUIRED / WAITING_HUMAN.",
      "Do NOT auto-start. Do NOT implement. Do NOT open BUSINESS_OPERATIONS_GATE.",
      "Hourly polling OFF.",
    ].join("\n"),
  );

  const runId = `postmerge_pr70_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 8)}`;
  const uniqueAuditPath = `/opt/cursor/artifacts/RICK_RUN_AUDIT_${runId}.md`;
  await writeRickRunAudit(
    {
      runId,
      stageId: STAGE_ID,
      stageTitle: "PR #70 post-merge closeout (Auto-Merge Safe Class Stage 1)",
      branch: "cursor/auto-merge-safe-class-postmerge-fc82",
      baseCommit: PRE_MERGE_MAIN,
      finalCommit: head,
      prNumber: PR,
      prUrl: "https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/70",
      askedToDo:
        "Post-merge verify PR #70; durable PASS for rick-auto-merge-safe-class-stage1; advance to business-operations-gate WAITING_HUMAN; do not implement BOG; do not open BUSINESS_OPERATIONS_GATE; do not register new stages; do not reimplement Safe Class.",
      actuallyDid: [
        `Verified PR #70 merge commit ${mergeCommit}; parents ${PRE_MERGE_MAIN} + ${REVIEWED_TIP}.`,
        `Approved/merged three-dot diff hash ${APPROVED_DIFF_HASH} MATCH.`,
        `OpenAI binding ${REVIEW_ID} openai/${OPENAI_MODEL} APPROVE.`,
        "Safe Class smoke+audit + Stage 2.3 + listed regressions PASS.",
        "Functional verification: ordinary-bounded-development active; semantics override path; bookkeeping/policy split; always-human; claim; post-merge failure stop.",
        "Durable PASS major-stage audit written.",
        "Controller WAITING_HUMAN at rick-business-operations-gate-stage1; BOG not implemented; gate CLOSED.",
      ].join("\n"),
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
        mergeDecision: "HUMAN_MERGE (sensitive stage — auto-merge blocked)",
        mergeCommit,
        postMergeVerification: "PASS",
      },
      durableState: {
        stageStatus: "PASS",
        checkpointStatus: `next=${NEXT_STAGE} WAITING_HUMAN`,
        auditReceiptStatus: "major-stage audit written",
      },
      securityAuthority: {
        securityPolicy: false,
        approvalAuthorityPolicy: false,
        credentialsSecrets: false,
        infrastructure: false,
        money: false,
        publishing: false,
        referencedOrTested: [
          "standing-authority unchanged",
          "merge-policy 2.4.0 (Safe Class Stage 1) — always-human for merge-policy path itself",
          "Approval Gate Ordering / Instruction Precedence / Identity Boundary regressions PASS",
          "BUSINESS_OPERATIONS_GATE CLOSED",
          "security:regression PASS",
        ],
        notes: [
          "Standing-authority policy unchanged",
          "BUSINESS_OPERATIONS_GATE CLOSED",
          "BOG stage not implemented",
          "Auto-merge remains transport only",
        ],
      },
      currentState: `Controller phase=${ctrl.phase}; next=${ctrl.nextStageId}; lastPass=${ctrl.lastPassStageId}`,
      nextAction:
        "WAITING_HUMAN for rick-business-operations-gate-stage1 — do not auto-start; do not implement; do not open BUSINESS_OPERATIONS_GATE.",
      humanAttentionRequired: true,
      humanAttentionDetail: ctrl.interruption?.detail || null,
      extraNotes: [
        `runId=${runId}`,
        `currentMainHead=${head}`,
        "Hourly polling remains OFF",
        `recordStagePassAndAudit detail: ${advance.detail}`,
      ],
    },
    { artifactPath: uniqueAuditPath },
  );
  fs.copyFileSync(uniqueAuditPath, "/opt/cursor/artifacts/RICK_RUN_AUDIT.md");

  const handoff = await writeRickRunHandoff({
    dateTime: new Date().toISOString(),
    runId,
    stageId: STAGE_ID,
    stageTitle: "PR #70 post-merge closeout — Auto-Merge Safe Class Stage 1",
    branch: "cursor/auto-merge-safe-class-postmerge-fc82",
    baseCommit: PRE_MERGE_MAIN,
    finalCommit: head,
    prNumber: PR,
    prUrl: "https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/70",
    askedToDo:
      "PR #70 human-merged. Resume from CURRENT MAIN. Post-merge verify + durable PASS for rick-auto-merge-safe-class-stage1. Do not recreate PR #70. Do not reimplement. Do not start/open Business Operations Gate. Do not register new stages. Unique RICK_HANDOFF. STOP.",
    actuallyDid: [
      `Verified PR #70 on main: merge ${mergeCommit}; parents ${PRE_MERGE_MAIN}+${REVIEWED_TIP}; tree match; approved hash ${APPROVED_DIFF_HASH} MATCH.`,
      `OpenAI binding ${REVIEW_ID} / openai / ${OPENAI_MODEL} / APPROVE.`,
      "Post-merge suite PASS (smoke/audit/stage2-3/controller/supervisor/IP/AGO/identity/mutation/AV/autonomy/security/handoff).",
      "Functional Safe Class checks PASS on current main.",
      "Durable PASS audit + roadmap/controller/checkpoint/ACTIVE-PHASE/HUMAN_REVIEW_STATUS updated.",
      "Controller WAITING_HUMAN → rick-business-operations-gate-stage1; BOG not started; gate CLOSED; hourly OFF.",
    ].join(" "),
    filesChanged: [
      ...allChanged,
      `.hermes/development/audits/${STAGE_ID}/AUDIT.json`,
      `.hermes/development/audits/${STAGE_ID}/AUDIT.md`,
      ".hermes/development/AUTONOMOUS_CONTROLLER.json",
      ".hermes/development/CURRENT_CHECKPOINT.json",
      ".hermes/development/RICK_BUILD_ROADMAP.json",
      `rick/reviews/${STAGE_ID}/HUMAN_REVIEW_STATUS.json`,
      "rick/ACTIVE-PHASE.md",
      reviewPath,
    ],
    fileBuckets: {
      sourceImplementation: [],
      durableStateAudit: [
        `.hermes/development/audits/${STAGE_ID}/AUDIT.json`,
        `.hermes/development/audits/${STAGE_ID}/AUDIT.md`,
        ".hermes/development/AUTONOMOUS_CONTROLLER.json",
        ".hermes/development/CURRENT_CHECKPOINT.json",
        ".hermes/development/RICK_BUILD_ROADMAP.json",
        `rick/reviews/${STAGE_ID}/HUMAN_REVIEW_STATUS.json`,
        "rick/ACTIVE-PHASE.md",
        reviewPath,
      ],
      artifactOnly: [uniqueAuditPath],
    },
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
    humanMergeRequired: true,
    mergeBlockers: ["already human-merged; closeout only"],
    businessOperationsGateClosed: true,
    authorityExpansion: false,
    standingAuthorityModified: false,
    mergePolicyModified: false,
    charterL3L4Modified: false,
    customerTenantBoundaryModified: false,
    identityBoundaryPolicyModified: false,
    securityAuthority: {
      securityPolicy: false,
      approvalAuthorityPolicy: false,
      credentialsSecrets: false,
      money: false,
      publishing: false,
      infrastructure: false,
      notes: [
        "Closeout-only durable bookkeeping; no reimplementation",
        "BUSINESS_OPERATIONS_GATE CLOSED",
      ],
    },
    durableState: {
      stageStatus: "PASS",
      checkpointStatus: `next=${NEXT_STAGE} WAITING_HUMAN`,
      auditReceiptStatus: "major-stage audit written",
    },
    nextCanonicalStage: NEXT_STAGE,
    nextClassification: "SENSITIVE_HUMAN_REQUIRED",
    hourlyPollingStatus: "OFF",
    currentResult: "WAITING_HUMAN",
    controllerLifecycle: `WAITING_HUMAN — next ${NEXT_STAGE}`,
    humanAttentionRequired: true,
    humanAttentionDetail:
      "Next: rick-business-operations-gate-stage1 is SENSITIVE_HUMAN_REQUIRED / WAITING_HUMAN. Do not auto-start. Do not implement. Do not open BUSINESS_OPERATIONS_GATE.",
    nextAction:
      "STOP. Waiting for Michael decision on Business Operations Gate — do not implement; do not open the gate; do not register new stages yet.",
    problemsWarnings: [],
    extraNotes: [
      "POST_MERGE_STATUS=PASS",
      "AUTO_MERGE_SAFE_CLASS_STATUS=PASS",
      "AUTHORITY_EXPANSION=NO",
      "BUSINESS_OPERATIONS_GATE=CLOSED",
    ],
  });

  const out = {
    POST_MERGE_STATUS: "PASS",
    PR_70_MERGED: true,
    MERGE_COMMIT: mergeCommit,
    CURRENT_MAIN_HEAD: head,
    APPROVED_DIFF_HASH,
    MERGED_HASH_VERIFICATION: "PASS",
    OPENAI_REVIEW_BINDING: {
      reviewId: REVIEW_ID,
      provider: "openai",
      model: OPENAI_MODEL,
      decision: "APPROVE",
      reviewedDiffHash: APPROVED_DIFF_HASH,
    },
    AUTO_MERGE_SAFE_CLASS_STATUS: "PASS",
    SAFE_CLASS_RESULT: "PASS — ordinary-bounded-development active",
    SEMANTIC_CLASSIFIER_RESULT: "PASS — semantics override path",
    POLICY_CANON_RESULT: "PASS — bookkeeping vs semantic split",
    MERGE_CLAIM_RESULT: "PASS — single-winner",
    POST_MERGE_FAILURE_RESULT: "PASS — no PASS / BLOCK|ESCALATE",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
    SECURITY_RESULT: "PASS",
    MAJOR_STAGE_AUDIT_STATUS: "WRITTEN",
    RUN_HANDOFF_STATUS: "WRITTEN",
    RUN_AUDIT_PATH: uniqueAuditPath,
    HANDOFF_PATH: handoff.path,
    CONTROLLER_STATUS: ctrl.phase,
    HOURLY_POLLING_STATUS: "OFF",
    NEXT_CANONICAL_STAGE: ctrl.nextStageId,
    NEXT_STAGE_CLASSIFICATION: bogClass.class,
    NEXT_STAGE_STATUS: bogStage.status,
    HUMAN_ATTENTION_REQUIRED: "YES",
    TEST_RESULTS: testResults,
    FUNCTIONAL: functional,
    HANDOFF_BANNER: handoff.banner,
  };
  fs.writeFileSync(
    "/opt/cursor/artifacts/pr70-postmerge-closeout.json",
    JSON.stringify(out, null, 2) + "\n",
  );
  console.log(JSON.stringify(out, null, 2));
  console.log(handoff.banner);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
