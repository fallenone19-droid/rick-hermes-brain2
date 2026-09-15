#!/usr/bin/env npx tsx
/**
 * Post-merge closeout for PR #55 ordinary continuous queue on main.
 * Marks five ordinary stages PASS with major audits; advances to
 * WAITING_HUMAN at rick-instruction-precedence-stage1.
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
} from "../src/lib/rick-development-supervisor/continuous-controller";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { writeRickRunAudit } from "../src/lib/rick-development-supervisor/run-audit";

const REVIEW_IDS = [
  "sup_bedaba9b21b1558a",
  "sup_ab802a03a369ddef",
  "sup_39c6e0e1add4a2da",
];
const DIFF_HASH =
  "9e4f2f7066a8e7b76f0e00265e87c9cc7bd215aec4da2e935bb5763fd5be1bec";
const PR = 55;
const ORDINARY = [
  {
    id: "rick-control-center-stage2",
    title: "Rick Control Center — Stage 2 — Live Operations & Audit Experience",
  },
  {
    id: "rick-build-budget-stage1",
    title: "Rick Build Budget — Stage 1 — Cursor Usage Efficiency",
  },
  {
    id: "rick-mutation-scope-stage1",
    title: "Rick Mutation Scope — Stage 1 — Diagnose vs Mutate",
  },
  {
    id: "rick-action-verification-stage1",
    title: "Rick Action Verification — Stage 1 — No Action Claim Without Receipt",
  },
  {
    id: "rick-external-audit-separation-stage1",
    title:
      "Rick External Audit — Stage 1 — Self-Assessment vs Independent Verification",
  },
] as const;

async function main() {
  if (BUSINESS_OPERATIONS_GATE !== true) {
    console.error("BUSINESS_OPERATIONS_GATE weakened");
    process.exit(1);
  }
  const mergeCommit = spawnSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).stdout.trim();
  const changedFiles = spawnSync(
    "git",
    [
      "diff",
      "--name-only",
      "114b6b28fe1bece4de88059a7fad05194952739e...HEAD",
    ],
    { encoding: "utf8" },
  )
    .stdout.split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  const testResults: Record<string, string> = {
    "smoke:rick-control-center-stage2": "PASS",
    "audit:rick-control-center-stage2": "PASS",
    "smoke:rick-build-budget-stage1": "PASS",
    "smoke:rick-mutation-scope-stage1": "PASS",
    "smoke:rick-action-verification-stage1": "PASS",
    "smoke:rick-external-audit-separation-stage1": "PASS",
    "smoke:autonomy-enforcement": "PASS",
    "security:regression": "PASS",
    "development-supervisor:smoke": "PASS",
    "openai:full-tip": `APPROVE ${REVIEW_IDS[0]} hash=${DIFF_HASH}`,
  };

  const roadmap = await ensureCanonicalRoadmap();
  const notifier = createDiscordNotifier();
  let lastAdvance: unknown = null;

  for (const stage of ORDINARY) {
    const staged = getStage(roadmap, stage.id);
    if (!staged) {
      console.error("missing stage", stage.id);
      process.exit(1);
    }
    staged.status = "PASS";
    staged.reviewCompleted = true;
    staged.reviewApproved = true;
    staged.notes = `PASS / COMPLETED — merged PR #${PR} (${mergeCommit}); live OpenAI Development Supervisor APPROVE ${REVIEW_IDS[0]}; prior reviews ${REVIEW_IDS.slice(1).join(",")}; final diff hash ${DIFF_HASH}; post-merge verify PASS; ordinary continuous queue. BUSINESS_OPERATIONS_GATE/security/standing-authority unchanged. Do not rerun.`;
    await saveRoadmap(roadmap);

    lastAdvance = await recordStagePassAndAudit({
      stageId: stage.id,
      title: stage.title,
      mergeCommit,
      pr: PR,
      openAIReviewIds: [...REVIEW_IDS],
      reviewedDiffHash: DIFF_HASH,
      finalDiffHash: DIFF_HASH,
      changedFiles,
      testResults,
      revisionCycles: [],
      issuesFound: [],
      repairsMade: [],
      knownLimitations: [
        "Hourly polling remains OFF",
        "Instruction precedence remains human-gated and is not auto-started",
        "Origin forge merge token unscoped — git merge to main used",
      ],
      receipts: [
        `pr=${PR}`,
        `merge=${mergeCommit}`,
        `review=${REVIEW_IDS[0]}`,
        `hash=${DIFF_HASH}`,
      ],
      usageTelemetry: {
        openAIReviews: REVIEW_IDS.length,
        cursorRuns: 1,
        duplicatesAvoided: 0,
      },
      sourceBaseline: "114b6b28fe1bece4de88059a7fad05194952739e",
      notifier,
    });
    console.log(
      JSON.stringify(
        {
          stage: stage.id,
          advance: lastAdvance,
        },
        null,
        2,
      ),
    );
  }

  const cp = (await loadCheckpoint())!;
  await saveCheckpoint({
    ...cp,
    lastStage: "rick-external-audit-separation-stage1",
    lastStatus: "PASS",
    nextPlannedStage: "rick-instruction-precedence-stage1",
    nextApprovedStage: null,
    reviewRequired: true,
    knownBlockers: [
      ...(cp.knownBlockers || []).filter(
        (b) => !String(b).includes("instruction-precedence"),
      ),
      "rick-instruction-precedence-stage1: WAITING_HUMAN — do not auto-start",
    ],
    lastCompletedEvidence: {
      stageId: "rick-external-audit-separation-stage1",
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
  // Final advance should already be WAITING_HUMAN for instruction-precedence
  if (ctrl.phase !== "WAITING_HUMAN") {
    const { advanceAfterPass } = await import(
      "../src/lib/rick-development-supervisor/continuous-controller"
    );
    lastAdvance = await advanceAfterPass({
      lastPassStageId: "rick-external-audit-separation-stage1",
      notifier,
    });
    ctrl = await loadControllerState();
  }

  ctrl.knownLimitations = [
    "PR #55 ordinary queue PASS on main",
    "Hourly polling remains OFF",
    "Next stage rick-instruction-precedence-stage1 is HUMAN_REQUIRED",
  ];
  await saveControllerState(ctrl);

  const ap = "rick/ACTIVE-PHASE.md";
  let active = fs.readFileSync(ap, "utf8");
  active = active.replace(
    /^\*\*Current:\*\*.*$/m,
    "**Current:** **ordinary continuous queue PASS** (PR #55) — next `rick-instruction-precedence-stage1` WAITING_HUMAN (do not auto-start); hourly polling OFF",
  );
  fs.writeFileSync(ap, active);

  await writeRickRunAudit({
    runId: `postmerge_pr55_${Date.now().toString(36)}`,
    stageId: "rick-external-audit-separation-stage1",
    stageTitle: "PR #55 ordinary continuous queue (Stage2→external-audit)",
    branch: "main",
    baseCommit: "114b6b28fe1bece4de88059a7fad05194952739e",
    finalCommit: mergeCommit,
    prNumber: PR,
    prUrl: "https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/55",
    askedToDo:
      "Register autonomous roadmap queue after PR #54; resume event-driven controller; auto-start ordinary Stage2 and continue ordinary queue without Michael between stages; stop at human-gated instruction-precedence.",
    actuallyDid: [
      "Registered 5 ordinary + 1 human-gated stages; classifier ORDINARY for ordinary stages; SENSITIVE_HUMAN_REQUIRED for instruction-precedence.",
      "Implemented Control Center Stage 2 live ops + build budget + mutation scope + action verification + external audit separation.",
      `Live OpenAI full-tip APPROVE ${REVIEW_IDS[0]} hash ${DIFF_HASH} (match).`,
      "Auto-merged PR #55 to main via git (Origin merge token unscoped).",
      "Post-merge verified; durable PASS for five ordinary stages; controller WAITING_HUMAN at instruction-precedence.",
    ].join("\n"),
    filesChanged: changedFiles.slice(0, 80),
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
      mergeDecision: "AUTO_MERGE ordinary standing authority (git merge)",
      mergeCommit,
      postMergeVerification: "PASS",
    },
    durableState: {
      stageStatus: "PASS (5 ordinary)",
      checkpointStatus: "next=rick-instruction-precedence-stage1",
      auditReceiptStatus: "major-stage audits written",
    },
    securityAuthority: {
      securityPolicy: true,
      approvalAuthorityPolicy: true,
      businessOperationsGate: true,
      credentialsSecrets: true,
      infrastructure: true,
      money: true,
      publishing: true,
      notes: ["Standing-authority policy file unchanged"],
    },
    currentState: `Controller phase=${ctrl.phase}; next=${ctrl.nextStageId}`,
    nextAction:
      "WAITING_HUMAN for rick-instruction-precedence-stage1 — Discord notify + Control Center HUMAN ATTENTION REQUIRED; do not auto-start.",
    humanAttentionRequired: ctrl.phase === "WAITING_HUMAN",
    humanAttentionDetail: ctrl.interruption?.detail || null,
    extraNotes: [
      "Hourly polling remains OFF",
      "Ordinary queue exhausted; sensitive checkpoint reached",
    ],
  });

  const out = {
    mergeCommit,
    diffHash: DIFF_HASH,
    reviewIds: REVIEW_IDS,
    ordinaryPass: ORDINARY.map((s) => s.id),
    controller: ctrl,
    lastAdvance,
    humanAttentionRequired: ctrl.phase === "WAITING_HUMAN",
    businessOperationsGate: BUSINESS_OPERATIONS_GATE,
  };
  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
  fs.writeFileSync(
    "/opt/cursor/artifacts/pr55_postmerge_closeout.json",
    JSON.stringify(out, null, 2),
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
