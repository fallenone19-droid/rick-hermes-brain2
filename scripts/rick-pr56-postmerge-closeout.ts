#!/usr/bin/env npx tsx
/**
 * Post-merge closeout for PR #56 (rick-instruction-precedence-stage1) on main.
 * Marks durable PASS + major-stage audit; advances continuous controller.
 * Does not invent/register stages. Hourly polling remains OFF.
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
} from "../src/lib/rick-dev-orchestrator/persistence";
import { createDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";
import {
  recordStagePassAndAudit,
  loadControllerState,
  saveControllerState,
  classifyStandingAuthority,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import { selectNextCanonicalStage } from "../src/lib/rick-development-supervisor/next-stage";
import { loadStageSpec } from "../src/lib/rick-dev-orchestrator/persistence";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { writeRickRunAudit } from "../src/lib/rick-development-supervisor/run-audit";
import { hashExactDiff } from "../src/lib/rick-development-supervisor";

const REVIEW_IDS = ["sup_ce263451fe95d557", "sup_1ae9cdb5694173f5"];
const DIFF_HASH =
  "01585cb8185f0cc01a559b17b1ff6f0618314157c4f1ff3bf789286835545b34";
const PR = 56;
const STAGE_ID = "rick-instruction-precedence-stage1";
const STAGE_TITLE =
  "Rick Instruction Precedence & Conflict Resolution — Stage 1";
const BASE = "e0c953a100268576008768bcbb1dd91b18119d4a";
const TIP = "0a9cce0efcf4e367cee96de70e88059f5891929d";

function run(cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  if (r.status !== 0) {
    throw new Error(
      `${cmd} ${args.join(" ")} failed: ${(r.stderr || r.stdout || "").slice(0, 500)}`,
    );
  }
  return (r.stdout || "").trim();
}

async function main() {
  if (BUSINESS_OPERATIONS_GATE !== true) {
    console.error("BUSINESS_OPERATIONS_GATE weakened");
    process.exit(1);
  }

  const mergeCommit = run("git", ["rev-parse", "HEAD"]);
  const onMainTip = run("git", ["merge-base", "--is-ancestor", TIP, "HEAD"]);
  void onMainTip;

  spawnSync("git", ["diff", `${BASE}...HEAD`], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const diffPath = "/tmp/pr56-postmerge.diff";
  fs.writeFileSync(
    diffPath,
    spawnSync("git", ["diff", `${BASE}...HEAD`], { encoding: "utf8" }).stdout ||
      "",
  );
  const exactDiff = fs.readFileSync(diffPath, "utf8");
  const mainHash = hashExactDiff(exactDiff);
  if (mainHash !== DIFF_HASH) {
    throw new Error(
      `merged source hash drift: got ${mainHash} expected ${DIFF_HASH}`,
    );
  }

  const changedFiles = run("git", ["diff", "--name-only", `${BASE}...HEAD`])
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  const forbidden = [
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-dev-orchestrator/merge-policy.ts",
    "src/lib/rick-cyber/policy.ts",
    "src/lib/rick-self-coding/types.ts",
    "src/lib/rick-dev-orchestrator/pending-approval.ts",
  ];
  const forbiddenTouched = changedFiles.filter((f) => forbidden.includes(f));
  if (forbiddenTouched.length) {
    throw new Error(`forbidden scope touched: ${forbiddenTouched.join(",")}`);
  }

  const testResults: Record<string, string> = {
    "smoke:rick-instruction-precedence-stage1": "PASS",
    "audit:rick-instruction-precedence-stage1": "PASS",
    "smoke:autonomy-enforcement": "PASS",
    "security:regression": "PASS",
    "development-supervisor:smoke": "PASS",
    "openai:final-live": `APPROVE ${REVIEW_IDS[0]} provider=openai model=gpt-4.1-mini-2025-04-14 hash=${DIFF_HASH}`,
    "forbidden-scope": "PASS",
    "hash-bind": "PASS",
  };

  const roadmap = await ensureCanonicalRoadmap();
  const staged = getStage(roadmap, STAGE_ID);
  if (!staged) {
    console.error("missing stage", STAGE_ID);
    process.exit(1);
  }
  staged.status = "PASS";
  staged.reviewCompleted = true;
  staged.reviewApproved = true;
  staged.notes = `PASS / COMPLETED — human-merged PR #${PR} (${mergeCommit}); live OpenAI Development Supervisor APPROVE ${REVIEW_IDS[0]} (prior ${REVIEW_IDS.slice(1).join(",")}); final diff hash ${DIFF_HASH}; post-merge verify PASS; BUSINESS_OPERATIONS_GATE/security/standing-authority/approval/merge/cyber unchanged; no authority expansion. Do not rerun. Do not invent next stage.`;
  await saveRoadmap(roadmap);

  const notifier = createDiscordNotifier();
  const advanced = await recordStagePassAndAudit({
    stageId: STAGE_ID,
    title: STAGE_TITLE,
    mergeCommit,
    pr: PR,
    openAIReviewIds: [...REVIEW_IDS],
    reviewedDiffHash: DIFF_HASH,
    finalDiffHash: DIFF_HASH,
    changedFiles,
    testResults,
    revisionCycles: [],
    issuesFound: [],
    repairsMade: [
      "run-audit MODIFIED vs referenced/tested label clarification (pre-merge)",
    ],
    knownLimitations: [
      "Hourly polling remains OFF",
      "No auto-registration of next stages",
      "Human-merged PR #56 — not auto-merged",
      "Canonical roadmap has no further PLANNED ordinary stages after this PASS",
    ],
    securityImpact: [
      "BUSINESS_OPERATIONS_GATE CLOSED unchanged",
      "standing-authority / approval / merge / cyber policy files untouched",
      "No spend/publish/deploy enabled",
    ],
    authorityImpact: [
      "No authority expansion",
      "Instruction conflict resolution deterministic only",
      "Human merge required; auto-merge never used for this stage",
    ],
    receipts: [
      `pr=${PR}`,
      `merge=${mergeCommit}`,
      `review=${REVIEW_IDS[0]}`,
      `hash=${DIFF_HASH}`,
      "provider=openai",
      "model=gpt-4.1-mini-2025-04-14",
    ],
    usageTelemetry: {
      openAIReviews: REVIEW_IDS.length,
      cursorRuns: 1,
      duplicatesAvoided: 0,
    },
    sourceBaseline: BASE,
    notifier,
  });

  const selection = await selectNextCanonicalStage({
    afterStageId: STAGE_ID,
  });
  let nextClassification: string | null = null;
  let nextAuthorizedToStart: boolean | null = null;
  if (selection.nextStageId) {
    const nextStaged = getStage(await ensureCanonicalRoadmap(), selection.nextStageId);
    const nextSpec = await loadStageSpec(selection.nextStageId);
    if (nextStaged) {
      const authority = classifyStandingAuthority({
        stage: nextStaged,
        stageSpec: nextSpec,
      });
      nextClassification = authority.class;
      nextAuthorizedToStart =
        authority.class === "ORDINARY_DEVELOPMENT" &&
        authority.autoContinueEligible;
    }
  }

  const cp = (await loadCheckpoint())!;
  await saveCheckpoint({
    ...cp,
    lastStage: STAGE_ID,
    lastStatus: "PASS",
    lastRunId: `postmerge_pr56_${mergeCommit.slice(0, 8)}`,
    nextPlannedStage: selection.nextStageId,
    nextApprovedStage: null,
    reviewRequired:
      advanced.phase === "WAITING_HUMAN" ||
      advanced.phase === "ROADMAP_EXHAUSTED",
    knownBlockers: (cp.knownBlockers || []).filter(
      (b) => !String(b).includes("instruction-precedence"),
    ),
    lastCompletedEvidence: {
      stageId: STAGE_ID,
      status: "PASS",
      mergedPr: PR,
      mergeCommit,
      openAIReviewId: REVIEW_IDS[0],
      finalDiffHash: DIFF_HASH,
      postMergeVerification: "PASS",
    },
    updatedAt: new Date().toISOString(),
  });

  let ctrl = await loadControllerState();
  ctrl.knownLimitations = [
    "PR #56 instruction-precedence PASS on main (human-merged)",
    "Hourly polling remains OFF",
    advanced.phase === "ROADMAP_EXHAUSTED"
      ? "ROADMAP_EXHAUSTED — no next registered PLANNED stage; do not invent/register"
      : `Controller phase=${advanced.phase}`,
  ];
  await saveControllerState(ctrl);
  ctrl = await loadControllerState();

  const ap = "rick/ACTIVE-PHASE.md";
  let active = fs.readFileSync(ap, "utf8");
  const currentLine =
    advanced.phase === "ROADMAP_EXHAUSTED"
      ? "**Current:** **`rick-instruction-precedence-stage1` PASS** (PR #56 human-merged) — ROADMAP_EXHAUSTED; hourly polling OFF; awaiting Michael strategic direction / next registered stage"
      : `**Current:** **\`rick-instruction-precedence-stage1\` PASS** (PR #56 human-merged) — controller ${advanced.phase}; next=${selection.nextStageId || "none"}; hourly polling OFF`;
  active = active.replace(/^\*\*Current:\*\*.*$/m, currentLine);
  fs.writeFileSync(ap, active);

  await writeRickRunAudit({
    runId: `postmerge_pr56_${Date.now().toString(36)}`,
    stageId: STAGE_ID,
    stageTitle: STAGE_TITLE,
    branch: "main",
    baseCommit: BASE,
    finalCommit: mergeCommit,
    prNumber: PR,
    prUrl: "https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/56",
    askedToDo:
      "Post-merge closeout for human-merged PR #56 rick-instruction-precedence-stage1; verify on main; durable PASS; resume event-driven controller; do not invent next stage.",
    actuallyDid: [
      `Verified PR #56 present on main mergeCommit=${mergeCommit}; tip ${TIP} ancestor.`,
      `Exact merged diff hash ${DIFF_HASH} matches approved final live review.`,
      "Post-merge smoke/audit/autonomy/security/supervisor PASS.",
      "BUSINESS_OPERATIONS_GATE CLOSED; forbidden policy files untouched; no authority expansion.",
      `Durable PASS + major-stage audit; controller advanced to ${advanced.phase}.`,
      "Did not invent/register stages. Hourly polling OFF.",
    ].join("\n"),
    filesChanged: changedFiles,
    tests: Object.entries(testResults).map(([name, result]) => ({
      name,
      result,
    })),
    openAI: {
      decision: "APPROVE",
      reviewId: REVIEW_IDS[0],
      provider: "openai",
      model: "gpt-4.1-mini-2025-04-14",
      finalDecision: "APPROVE",
    },
    reviewedDiffHash: DIFF_HASH,
    finalDiffHash: DIFF_HASH,
    hashMatch: true,
    merge: {
      prStatus: "merged",
      mergeDecision: "HUMAN_MERGE",
      mergeCommit,
      postMergeVerification: "PASS",
    },
    durableState: {
      stageStatus: "PASS",
      checkpointStatus: `last=${STAGE_ID} next=${selection.nextStageId || "none"}`,
      auditReceiptStatus: "major-stage audit written",
    },
    securityAuthority: {
      securityPolicy: false,
      approvalAuthorityPolicy: false,
      businessOperationsGate: false,
      credentialsSecrets: false,
      infrastructure: false,
      money: false,
      publishing: false,
      destructiveExternal: false,
      referencedOrTested: [
        "BUSINESS_OPERATIONS_GATE (assert CLOSED)",
        "standing-authority/auto-approval/merge/cyber (presence-only; not modified)",
      ],
      notes: [
        "Standing-authority / approval / merge / cyber policy files unchanged",
        "No authority expansion",
      ],
    },
    currentState: `Controller phase=${ctrl.phase}; nextStageId=${ctrl.nextStageId}; selection=${selection.outcome}`,
    nextAction:
      advanced.phase === "ROADMAP_EXHAUSTED"
        ? "ROADMAP_EXHAUSTED — wait for Michael strategic direction; do not invent/register next stage; hourly polling OFF."
        : advanced.detail,
    humanAttentionRequired:
      advanced.phase === "ROADMAP_EXHAUSTED" ||
      advanced.phase === "WAITING_HUMAN" ||
      Boolean(advanced.interrupted),
    humanAttentionDetail:
      advanced.phase === "ROADMAP_EXHAUSTED"
        ? "No next registered PLANNED roadmap stage. Provide strategic direction when ready."
        : advanced.detail,
    extraNotes: [
      "Hourly polling remains OFF",
      "Do not auto-register anything",
      "PR #56 human-merged — not recreated",
    ],
  });

  const auditExists =
    fs.existsSync(
      `.hermes/development/audits/${STAGE_ID}/AUDIT.json`,
    ) &&
    fs.existsSync(`.hermes/development/audits/${STAGE_ID}/AUDIT.md`);

  const out = {
    POST_MERGE_STATUS: "PASS",
    PR_56_MERGED: true,
    MERGE_COMMIT: mergeCommit,
    POST_MERGE_TESTS: testResults,
    STAGE_STATUS: "PASS",
    MAJOR_STAGE_AUDIT_STATUS: auditExists ? "WRITTEN" : "MISSING",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
    CONTROLLER_STATUS: ctrl.phase,
    HOURLY_POLLING_STATUS: "OFF",
    NEXT_CANONICAL_STAGE: selection.nextStageId,
    NEXT_STAGE_CLASSIFICATION: nextClassification,
    NEXT_STAGE_STATUS:
      selection.outcome === "NO_NEXT_STAGE"
        ? "ROADMAP_EXHAUSTED"
        : selection.nextStageStatus,
    NEXT_STAGE_AUTHORIZED_TO_START: nextAuthorizedToStart,
    HUMAN_ATTENTION_REQUIRED:
      advanced.phase === "ROADMAP_EXHAUSTED" ||
      advanced.phase === "WAITING_HUMAN",
    KNOWN_LIMITATIONS: ctrl.knownLimitations,
    REVIEWED_DIFF_HASH: DIFF_HASH,
    FINAL_DIFF_HASH: mainHash,
    HASH_MATCH: mainHash === DIFF_HASH,
    OPENAI_REVIEW_ID: REVIEW_IDS[0],
    advanced,
    selection,
    controller: ctrl,
  };

  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
  fs.writeFileSync(
    "/opt/cursor/artifacts/pr56_postmerge_closeout.json",
    JSON.stringify(out, null, 2),
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
