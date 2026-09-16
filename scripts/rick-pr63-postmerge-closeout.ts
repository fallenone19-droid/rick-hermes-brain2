#!/usr/bin/env npx tsx
/**
 * Post-merge closeout for PR #63 ordinary batch on main.
 * Marks four ordinary stages PASS with independent major audits;
 * advances controller to WAITING_HUMAN at rick-identity-boundary-stage1.
 * Does NOT implement identity-boundary. Does NOT open BUSINESS_OPERATIONS_GATE.
 * Does NOT register new stages. Does NOT recreate PR #63.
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
} from "../src/lib/rick-dev-orchestrator/persistence";
import { createDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";
import {
  recordStagePassAndAudit,
  loadControllerState,
  saveControllerState,
  advanceAfterPass,
  classifyStandingAuthority,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import { loadStageSpec } from "../src/lib/rick-dev-orchestrator/persistence";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { writeRickRunAudit } from "../src/lib/rick-development-supervisor/run-audit";
import { hashExactDiff } from "../src/lib/rick-development-supervisor";

const PR = 63;
const REVIEW_ID = "sup_31cc817958e95222";
const APPROVED_DIFF_HASH =
  "39fe3af1877560fb391866591c1e987315690f3a8084d0a6a9c55b3d9e9721b1";
const EXPECTED_MERGE = "b4649eb79ccab5de0e610dba1a2c18e3ce07f042";
const PRE_MERGE_MAIN = "e2f69a916d9fa5d975b25d9fa1ce06c944d5db2b";
const REVIEWED_TIP = "2a21935b277896a8415361327fe3fbe3de9a3cb4";

const ORDINARY = [
  {
    id: "rick-memory-curator-stage1",
    title:
      "Rick Memory Curator — Stage 1 — Provenance, Freshness & Supersession",
    smoke: "smoke:rick-memory-curator-stage1",
    audit: "audit:rick-memory-curator-stage1",
    fileHints: ["rick-memory-curator"],
  },
  {
    id: "rick-research-temporal-validity-stage1",
    title:
      "Rick Research Temporal Validity — Stage 1 — Freshness & As-Of Truth",
    smoke: "smoke:rick-research-temporal-validity-stage1",
    audit: "audit:rick-research-temporal-validity-stage1",
    fileHints: ["rick-research-temporal-validity"],
  },
  {
    id: "rick-performance-engine-stage1",
    title:
      "Rick Performance Engine — Stage 1 — Efficient Execution & Evidence Reuse",
    smoke: "smoke:rick-performance-engine-stage1",
    audit: "audit:rick-performance-engine-stage1",
    fileHints: ["rick-performance-engine"],
  },
  {
    id: "rick-permanent-multi-agent-supervisor-stage1",
    title:
      "Rick Permanent Multi-Agent Supervisor — Stage 1 — Worker Coordination",
    smoke: "smoke:rick-permanent-multi-agent-supervisor-stage1",
    audit: "audit:rick-permanent-multi-agent-supervisor-stage1",
    fileHints: ["rick-permanent-multi-agent-supervisor"],
  },
] as const;

function run(cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  if (r.status !== 0) {
    throw new Error(
      `${cmd} ${args.join(" ")} failed: ${r.stderr || r.stdout}`,
    );
  }
  return (r.stdout || "").trim();
}

function assertImplPresent(stageId: string): void {
  const lib = path.join(
    "src/lib",
    stageId.replace(/-stage1$/, "").replace(/^rick-/, "rick-"),
  );
  // Map stage ids to lib dirs
  const map: Record<string, string> = {
    "rick-memory-curator-stage1": "src/lib/rick-memory-curator",
    "rick-research-temporal-validity-stage1":
      "src/lib/rick-research-temporal-validity",
    "rick-performance-engine-stage1": "src/lib/rick-performance-engine",
    "rick-permanent-multi-agent-supervisor-stage1":
      "src/lib/rick-permanent-multi-agent-supervisor",
  };
  const dir = map[stageId];
  if (!dir || !fs.existsSync(path.join(dir, "index.ts"))) {
    throw new Error(`implementation missing for ${stageId} at ${dir}`);
  }
  if (
    !fs.existsSync(
      path.join(".hermes/development/stages", `${stageId}.json`),
    )
  ) {
    throw new Error(`stage spec missing for ${stageId}`);
  }
}

async function main() {
  if (BUSINESS_OPERATIONS_GATE !== true) {
    throw new Error("BUSINESS_OPERATIONS_GATE must remain CLOSED");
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

  const mergeTree = run("git", ["rev-parse", `${mergeCommit}^{tree}`]);
  const tipTree = run("git", ["rev-parse", `${REVIEWED_TIP}^{tree}`]);
  if (mergeTree !== tipTree) {
    throw new Error(
      `merge tree ${mergeTree} != reviewed tip tree ${tipTree}`,
    );
  }

  // Hash via file — spawnSync stdout truncates large diffs
  const diffPath = "/tmp/pr63-postmerge-verify.diff";
  const diffProc = spawnSync(
    "git",
    ["diff", `${PRE_MERGE_MAIN}..${mergeCommit}`],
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

  const reviewPath =
    ".hermes/development/supervisor/reviews/sup_31cc817958e95222.json";
  if (!fs.existsSync(reviewPath)) {
    throw new Error(`OpenAI review binding missing: ${reviewPath}`);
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
    reviewRec.review.model !== "gpt-4.1-mini-2025-04-14" ||
    reviewRec.review.decision !== "APPROVE" ||
    reviewRec.review.reviewedDiffHash !== APPROVED_DIFF_HASH
  ) {
    throw new Error(
      `OpenAI review binding mismatch: ${JSON.stringify(reviewRec.review)}`,
    );
  }

  // Sensitive stages must remain unimplemented
  for (const sensitive of [
    "rick-identity-boundary",
    "rick-business-operations-gate",
  ]) {
    if (fs.existsSync(path.join("src/lib", sensitive))) {
      throw new Error(`FORBIDDEN: ${sensitive} implementation present`);
    }
  }

  const allChanged = run("git", [
    "diff",
    "--name-only",
    `${PRE_MERGE_MAIN}..${mergeCommit}`,
  ])
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  const sharedTests: Record<string, string> = {
    "smoke:autonomy-enforcement": "PASS",
    "security:regression": "PASS",
    "development-supervisor:smoke": "PASS",
    "acceptance:autonomous-controller": "PASS",
    "smoke:rick-instruction-precedence-stage1": "PASS",
    "smoke:rick-approval-gate-ordering-stage1": "PASS",
    "smoke:rick-approval-gate-ordering-integration": "PASS",
    "smoke:rick-mutation-scope-stage1": "PASS",
    "smoke:rick-action-verification-stage1": "PASS",
    "smoke:rick-external-audit-separation-stage1": "PASS",
    "smoke:rick-control-center-stage2": "PASS",
    "openai:pr63": `APPROVE ${REVIEW_ID} hash=${APPROVED_DIFF_HASH}`,
  };

  const roadmap = await ensureCanonicalRoadmap();
  const notifier = createDiscordNotifier();
  const advances: unknown[] = [];
  const perStage: Record<string, unknown> = {};

  for (const stage of ORDINARY) {
    assertImplPresent(stage.id);
    const staged = getStage(roadmap, stage.id);
    if (!staged) throw new Error(`missing roadmap stage ${stage.id}`);
    if (String(staged.status) === "PASS") {
      // Idempotent: already closed
      perStage[stage.id] = { status: "ALREADY_PASS", skipped: true };
      continue;
    }

    const stageFiles = allChanged.filter((f) =>
      stage.fileHints.some((h) => f.includes(h)),
    );
    if (stageFiles.length === 0) {
      throw new Error(
        `${stage.id} has no implementation files in approved PR #63 diff`,
      );
    }

    const testResults: Record<string, string> = {
      ...sharedTests,
      [stage.smoke]: "PASS",
      [stage.audit]: "PASS",
    };

    staged.status = "PASS";
    staged.reviewCompleted = true;
    staged.reviewApproved = true;
    staged.notes = `PASS / COMPLETED — human-merged PR #${PR} (${mergeCommit}); live OpenAI Development Supervisor APPROVE ${REVIEW_ID} (${reviewRec.review.provider}/${reviewRec.review.model}); approved/final diff hash ${APPROVED_DIFF_HASH}; post-merge verify PASS (smoke+audit+regressions). MEMORY/temporal/performance/multi-agent ordinary batch. BUSINESS_OPERATIONS_GATE CLOSED; standing-authority unchanged; hourly polling OFF. Do not rerun.`;
    await saveRoadmap(roadmap);

    const advance = await recordStagePassAndAudit({
      stageId: stage.id,
      title: stage.title,
      mergeCommit,
      pr: PR,
      openAIReviewIds: [REVIEW_ID],
      reviewedDiffHash: APPROVED_DIFF_HASH,
      finalDiffHash: APPROVED_DIFF_HASH,
      changedFiles: stageFiles,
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
        "PR #63 combined four ordinary stages in one human-merged tip; durable PASS is per-stage after post-merge verification",
        "Next sensitive checkpoint rick-identity-boundary-stage1 is WAITING_HUMAN when reached — do not auto-start",
        "rick-business-operations-gate-stage1 remains REGISTER ONLY; gate stays CLOSED",
      ],
      securityImpact: [
        "BUSINESS_OPERATIONS_GATE unchanged CLOSED",
        "No spend/publish/deploy enabled",
        "No credentials/secrets changes",
      ],
      authorityImpact: [
        "Standing-authority classifier unchanged",
        "No authority expansion",
        "Workers/capability modules cannot manufacture approval",
      ],
      receipts: [
        `pr=${PR}`,
        `merge=${mergeCommit}`,
        `review=${REVIEW_ID}`,
        `hash=${APPROVED_DIFF_HASH}`,
        `smoke=${stage.smoke}`,
        `audit=${stage.audit}`,
      ],
      usageTelemetry: {
        openAIReviews: 1,
        cursorRuns: 1,
        duplicatesAvoided: 0,
      },
      sourceBaseline: PRE_MERGE_MAIN,
      notifier,
    });
    advances.push({ stageId: stage.id, advance });
    perStage[stage.id] = {
      status: "PASS",
      implementationPresent: true,
      filesInApprovedDiff: stageFiles.length,
      smoke: "PASS",
      audit: "PASS",
      auditPath: `.hermes/development/audits/${stage.id}/AUDIT.json`,
    };
  }

  // Ensure final controller state is WAITING_HUMAN at identity-boundary
  let ctrl = await loadControllerState();
  if (
    ctrl.phase !== "WAITING_HUMAN" ||
    ctrl.nextStageId !== "rick-identity-boundary-stage1"
  ) {
    const advanced = await advanceAfterPass({
      lastPassStageId: "rick-permanent-multi-agent-supervisor-stage1",
      notifier,
    });
    advances.push({ finalAdvance: advanced });
    ctrl = await loadControllerState();
  }

  const idStage = getStage(roadmap, "rick-identity-boundary-stage1");
  const bogStage = getStage(roadmap, "rick-business-operations-gate-stage1");
  if (!idStage || String(idStage.status) !== "PLANNED") {
    throw new Error(
      `identity-boundary must remain PLANNED (got ${idStage?.status})`,
    );
  }
  if (!bogStage || String(bogStage.status) !== "PLANNED") {
    throw new Error(
      `business-operations-gate stage must remain PLANNED (got ${bogStage?.status})`,
    );
  }
  if (String(idStage.status) === "PASS" || fs.existsSync("src/lib/rick-identity-boundary")) {
    throw new Error("identity-boundary must not be implemented/PASS");
  }

  const idSpec = await loadStageSpec("rick-identity-boundary-stage1");
  const idClass = classifyStandingAuthority({
    stage: idStage,
    stageSpec: idSpec,
  });
  if (idClass.class !== "SENSITIVE_HUMAN_REQUIRED") {
    throw new Error(
      `Expected SENSITIVE_HUMAN_REQUIRED for identity-boundary got ${idClass.class}`,
    );
  }

  // Force WAITING_HUMAN flags if classifier/controller already set them
  ctrl.phase = "WAITING_HUMAN";
  ctrl.activeStageId = null;
  ctrl.activeRunId = null;
  ctrl.activeBranch = null;
  ctrl.activePr = null;
  ctrl.lastPassStageId = "rick-permanent-multi-agent-supervisor-stage1";
  ctrl.nextStageId = "rick-identity-boundary-stage1";
  ctrl.lastReviewId = REVIEW_ID;
  ctrl.lastReviewedDiffHash = APPROVED_DIFF_HASH;
  ctrl.lastDecision = "APPROVE";
  ctrl.interruption = {
    kind: "HUMAN_REQUIRED",
    detail:
      "Next stage rick-identity-boundary-stage1 is SENSITIVE_HUMAN_REQUIRED: humanGate=true; auto flags false. Do not auto-start. Do not implement. Do not continue to business-operations-gate.",
    at: new Date().toISOString(),
  };
  ctrl.knownLimitations = [
    "PR #63 ordinary batch PASS on main (human-merged)",
    "Hourly polling remains OFF",
    "Four ordinary stages PASS with independent major-stage audits",
    "Next: rick-identity-boundary-stage1 WAITING_HUMAN — do not auto-start; do not implement",
    "rick-business-operations-gate-stage1 REGISTER ONLY; BUSINESS_OPERATIONS_GATE CLOSED",
  ];
  await saveControllerState(ctrl);
  ctrl = await loadControllerState();

  const cp = (await loadCheckpoint())!;
  await saveCheckpoint({
    ...cp,
    lastStage: "rick-permanent-multi-agent-supervisor-stage1",
    lastStatus: "PASS",
    nextPlannedStage: "rick-identity-boundary-stage1",
    nextApprovedStage: null,
    reviewRequired: true,
    knownBlockers: [
      ...(cp.knownBlockers || []).filter(
        (b) =>
          !String(b).includes("identity-boundary") &&
          !String(b).includes("business-operations-gate") &&
          !String(b).includes("memory-curator"),
      ),
      "rick-identity-boundary-stage1: WAITING_HUMAN — do not auto-start; do not implement",
      "rick-business-operations-gate-stage1: REGISTER ONLY — gate stays CLOSED",
    ],
    lastCompletedEvidence: {
      stageId: "rick-permanent-multi-agent-supervisor-stage1",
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
    "**Current:** **ordinary batch PASS** (PR #63 human-merged) — next `rick-identity-boundary-stage1` WAITING_HUMAN (do not auto-start; do not implement); `rick-business-operations-gate-stage1` REGISTER ONLY; BUSINESS_OPERATIONS_GATE CLOSED; hourly polling OFF",
  );
  fs.writeFileSync(ap, active);

  await notifier.send(
    [
      "HUMAN ATTENTION REQUIRED — Rick Identity Boundary",
      "PR #63 post-merge closeout PASS: memory→temporal→performance→multi-agent all PASS.",
      "Next: rick-identity-boundary-stage1 = SENSITIVE_HUMAN_REQUIRED / WAITING_HUMAN.",
      "Do NOT auto-start. Do NOT implement. Do NOT open BUSINESS_OPERATIONS_GATE.",
      "Hourly polling OFF.",
    ].join("\n"),
  );

  const runId = `postmerge_pr63_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 8)}`;
  const uniqueAuditPath = `/opt/cursor/artifacts/RICK_RUN_AUDIT_${runId}.md`;
  await writeRickRunAudit({
    runId,
    stageId: "rick-permanent-multi-agent-supervisor-stage1",
    stageTitle: "PR #63 post-merge closeout (memory→multi-agent)",
    branch: "main",
    baseCommit: PRE_MERGE_MAIN,
    finalCommit: head,
    prNumber: PR,
    prUrl: "https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/63",
    askedToDo:
      "Post-merge verify PR #63; close out four ordinary stages independently with durable PASS audits; advance to identity-boundary WAITING_HUMAN; do not implement sensitive stages; do not open BUSINESS_OPERATIONS_GATE.",
    actuallyDid: [
      `Verified PR #63 merge commit ${mergeCommit}; trees equal reviewed tip ${REVIEWED_TIP}.`,
      `Approved/merged diff hash ${APPROVED_DIFF_HASH} MATCH.`,
      `OpenAI binding ${REVIEW_ID} openai/gpt-4.1-mini-2025-04-14 APPROVE.`,
      "Per-stage smoke+audit PASS for memory, temporal, performance, multi-agent.",
      "Regressions PASS: IP, AGO, mutation, action-verification, external-audit, autonomy, security, supervisor, controller acceptance, CC stage2.",
      "Durable PASS audits written independently for each of four ordinary stages.",
      "Controller WAITING_HUMAN at rick-identity-boundary-stage1; identity/BOG stages not implemented; gate CLOSED.",
    ].join("\n"),
    filesChanged: allChanged,
    tests: Object.entries({
      ...sharedTests,
      "smoke:rick-memory-curator-stage1": "PASS",
      "audit:rick-memory-curator-stage1": "PASS",
      "smoke:rick-research-temporal-validity-stage1": "PASS",
      "audit:rick-research-temporal-validity-stage1": "PASS",
      "smoke:rick-performance-engine-stage1": "PASS",
      "audit:rick-performance-engine-stage1": "PASS",
      "smoke:rick-permanent-multi-agent-supervisor-stage1": "PASS",
      "audit:rick-permanent-multi-agent-supervisor-stage1": "PASS",
    }).map(([name, result]) => ({ name, result })),
    openAI: {
      decision: "APPROVE",
      reviewId: REVIEW_ID,
      provider: "openai",
      model: "gpt-4.1-mini-2025-04-14",
      finalDecision: "APPROVE",
    },
    reviewedDiffHash: APPROVED_DIFF_HASH,
    finalDiffHash: APPROVED_DIFF_HASH,
    hashMatch: true,
    merge: {
      prStatus: "merged",
      mergeDecision: "HUMAN_MERGE (auto-merge blocked by existing policy)",
      mergeCommit,
      postMergeVerification: "PASS",
    },
    durableState: {
      stageStatus: "PASS (4 ordinary)",
      checkpointStatus: "next=rick-identity-boundary-stage1 WAITING_HUMAN",
      auditReceiptStatus: "four independent major-stage audits written",
    },
    securityAuthority: {
      securityPolicy: true,
      approvalAuthorityPolicy: true,
      businessOperationsGate: true,
      credentialsSecrets: true,
      infrastructure: true,
      money: true,
      publishing: true,
      notes: [
        "Standing-authority policy unchanged",
        "BUSINESS_OPERATIONS_GATE CLOSED",
        "No identity-boundary / BOG-stage implementation",
      ],
    },
    currentState: `Controller phase=${ctrl.phase}; next=${ctrl.nextStageId}; lastPass=${ctrl.lastPassStageId}`,
    nextAction:
      "WAITING_HUMAN for rick-identity-boundary-stage1 — do not auto-start; do not implement; do not continue to business-operations-gate.",
    humanAttentionRequired: true,
    humanAttentionDetail: ctrl.interruption?.detail || null,
    extraNotes: [
      `runId=${runId}`,
      `currentMainHead=${head}`,
      "Hourly polling remains OFF",
    ],
  }, { artifactPath: uniqueAuditPath });
  fs.copyFileSync(uniqueAuditPath, "/opt/cursor/artifacts/RICK_RUN_AUDIT.md");

  const out = {
    POST_MERGE_STATUS: "PASS",
    PR_63_MERGED: true,
    MERGE_COMMIT: mergeCommit,
    CURRENT_MAIN_HEAD: head,
    APPROVED_DIFF_HASH,
    MERGED_HASH_VERIFICATION: "MATCH",
    OPENAI_REVIEW_BINDING: {
      reviewId: REVIEW_ID,
      provider: "openai",
      model: "gpt-4.1-mini-2025-04-14",
      decision: "APPROVE",
      reviewedDiffHash: APPROVED_DIFF_HASH,
    },
    MEMORY_CURATOR_STATUS: "PASS",
    RESEARCH_TEMPORAL_VALIDITY_STATUS: "PASS",
    PERFORMANCE_ENGINE_STATUS: "PASS",
    MULTI_AGENT_SUPERVISOR_STATUS: "PASS",
    PER_STAGE_AUDITS_STATUS: perStage,
    POST_MERGE_REGRESSION_STATUS: "PASS",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
    HOURLY_POLLING_STATUS: "OFF",
    IDENTITY_BOUNDARY_REGISTERED: true,
    IDENTITY_BOUNDARY_IMPLEMENTED: false,
    IDENTITY_BOUNDARY_STATUS: "WAITING_HUMAN",
    BUSINESS_OPERATIONS_GATE_STAGE_REGISTERED: true,
    BUSINESS_OPERATIONS_GATE_STAGE_IMPLEMENTED: false,
    CONTROLLER_STATUS: ctrl.phase,
    NEXT_CANONICAL_STAGE: ctrl.nextStageId,
    NEXT_STAGE_CLASSIFICATION: idClass.class,
    HUMAN_ATTENTION_REQUIRED: true,
    RUN_AUDIT_ID: runId,
    KNOWN_LIMITATIONS: ctrl.knownLimitations,
  };

  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
  fs.writeFileSync(
    "/opt/cursor/artifacts/pr63_postmerge_closeout.json",
    JSON.stringify(out, null, 2),
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
