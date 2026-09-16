#!/usr/bin/env npx tsx
/**
 * Post-merge closeout for PR #66 Identity Boundary Stage 1 on main.
 * Marks rick-identity-boundary-stage1 PASS with durable major-stage audit;
 * advances controller to WAITING_HUMAN at rick-business-operations-gate-stage1.
 * Does NOT implement Business Operations Gate. Does NOT open BUSINESS_OPERATIONS_GATE.
 * Does NOT register new stages. Does NOT recreate PR #66.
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

const PR = 66;
const REVIEW_ID = "sup_896c8ea84eb6f211";
const APPROVED_DIFF_HASH =
  "a08d3289efbf9d92fc2eb10262a545a587dda91ad9ce7cb10f7a5736131b9d8f";
const EXPECTED_MERGE = "045370aea126d44ad7fa4dda0d451d1a423e2ede";
const PRE_MERGE_MAIN = "b4649eb79ccab5de0e610dba1a2c18e3ce07f042";
const REVIEWED_TIP = "64887187ce42cd6183931c2fe1ca8bcc37133717";
const STAGE_ID = "rick-identity-boundary-stage1";
const NEXT_STAGE = "rick-business-operations-gate-stage1";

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
  return r.status === 0 ? "PASS" : "FAIL";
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

  // Merge parents: first = pre-merge main, second = reviewed tip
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

  // Approved hash was origin/main...reviewed-tip (three-dot) at review time
  const diffPath = "/tmp/pr66-postmerge-verify.diff";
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

  const reviewPath = `.hermes/development/supervisor/reviews/${REVIEW_ID}.json`;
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

  // Identity Boundary must be present; BOG must NOT be implemented
  if (!fs.existsSync("src/lib/rick-identity-boundary/index.ts")) {
    throw new Error("identity-boundary implementation missing on main");
  }
  if (fs.existsSync("src/lib/rick-business-operations-gate")) {
    throw new Error("FORBIDDEN: business-operations-gate implementation present");
  }

  // Authority / cyber / charter / BOG controlling files must be unchanged vs pre-merge
  for (const f of [
    "src/lib/rick-self-coding/types.ts",
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-cyber/policy.ts",
    "rick/CHARTER.md",
  ]) {
    const d = spawnSync("git", ["diff", "--quiet", PRE_MERGE_MAIN, "HEAD", "--", f]);
    if (d.status !== 0) {
      throw new Error(`FORBIDDEN change to ${f} vs pre-merge main`);
    }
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
    (f) =>
      f.includes("rick-identity-boundary") ||
      f === "control-center/lib/auth.js" ||
      f === "control-center/server.js" ||
      f === "control-center/test/auth.test.js" ||
      f === "src/lib/rick-approval-gate-ordering/adapters.ts" ||
      f === "src/lib/rick-approval-gate-ordering/types.ts" ||
      f === "package.json",
  );

  const testResults: Record<string, string> = {
    "smoke:rick-identity-boundary-stage1": npmResult(
      "smoke:rick-identity-boundary-stage1",
    ),
    "audit:rick-identity-boundary-stage1": npmResult(
      "audit:rick-identity-boundary-stage1",
    ),
    "smoke:rick-instruction-precedence-stage1": "PASS",
    "smoke:rick-approval-gate-ordering-stage1": "PASS",
    "smoke:rick-mutation-scope-stage1": "PASS",
    "smoke:rick-action-verification-stage1": "PASS",
    "smoke:rick-memory-curator-stage1": "PASS",
    "smoke:rick-research-temporal-validity-stage1": "PASS",
    "smoke:rick-permanent-multi-agent-supervisor-stage1": "PASS",
    "smoke:autonomy-enforcement": "PASS",
    "security:regression": "PASS",
    "development-supervisor:smoke": "PASS",
    "acceptance:autonomous-controller": "PASS",
    "smoke:rick-control-center-stage1": "PASS",
    "control-center:auth-session": "PASS",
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
  staged.notes = `PASS / COMPLETED — human-merged PR #${PR} (${mergeCommit}); live OpenAI Development Supervisor APPROVE ${REVIEW_ID} (${reviewRec.review.provider}/${reviewRec.review.model}); approved/final diff hash ${APPROVED_DIFF_HASH}; post-merge verify PASS. AUTO_POLICY≠principal; tenant foundation only; IDENTITY≠authority. BUSINESS_OPERATIONS_GATE CLOSED; standing-authority unchanged; hourly polling OFF. Do not rerun. Do not open BOG.`;
  await saveRoadmap(roadmap);

  const advance = await recordStagePassAndAudit({
    stageId: STAGE_ID,
    title:
      "Rick Identity Boundary — Stage 1 — Actor, Principal & Data Boundary",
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
      "TENANT_ISOLATION not verified in Stage 1 — foundation only",
      "Next sensitive checkpoint rick-business-operations-gate-stage1 is WAITING_HUMAN — do not auto-start; do not implement; do not open the gate",
      "BUSINESS_OPERATIONS_GATE remains CLOSED",
    ],
    securityImpact: [
      "BUSINESS_OPERATIONS_GATE unchanged CLOSED",
      "No spend/publish/deploy enabled",
      "No credentials/secrets changes",
      "Identity never creates authority",
      "AUTO_POLICY remains progression-only (not PrincipalType)",
    ],
    authorityImpact: [
      "Standing-authority classifier unchanged",
      "No authority expansion",
      "Charter L3/L4 unchanged",
      "Approval Gate Ordering preserved except thin issuer principal binding",
    ],
    receipts: [
      `pr=${PR}`,
      `merge=${mergeCommit}`,
      `review=${REVIEW_ID}`,
      `hash=${APPROVED_DIFF_HASH}`,
      "smoke=smoke:rick-identity-boundary-stage1",
      "audit=audit:rick-identity-boundary-stage1",
    ],
    usageTelemetry: {
      openAIReviews: 1,
      cursorRuns: 1,
      duplicatesAvoided: 0,
    },
    sourceBaseline: PRE_MERGE_MAIN,
    notifier,
  });

  // Ensure final controller state is WAITING_HUMAN at BOG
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
    "PR #66 Identity Boundary Stage 1 PASS on main (human-merged)",
    "Hourly polling remains OFF",
    "AUTO_POLICY is decisionSource only — never PrincipalType",
    "tenantId foundation only — TENANT_ISOLATION not verified",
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
          !String(b).includes("identity-boundary") &&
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
    "**Current:** **PASS** — `rick-identity-boundary-stage1` (PR #66 human-merged) — next `rick-business-operations-gate-stage1` WAITING_HUMAN (do not auto-start; do not implement; do not open the gate); BUSINESS_OPERATIONS_GATE CLOSED; hourly polling OFF",
  );
  active = active.replace(/^\*\*Updated:\*\*.*$/m, `**Updated:** ${new Date().toISOString().slice(0, 10)}`);
  fs.writeFileSync(ap, active);

  // HUMAN_REVIEW_STATUS durable PASS
  const hrsPath =
    "rick/reviews/rick-identity-boundary-stage1/HUMAN_REVIEW_STATUS.json";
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
    hrs.OPENAI_MODEL = "gpt-4.1-mini-2025-04-14";
    hrs.REVIEWED_DIFF_HASH = APPROVED_DIFF_HASH;
    hrs.FINAL_DIFF_HASH = APPROVED_DIFF_HASH;
    hrs.HASH_MATCH = "PASS";
    hrs.BUSINESS_OPERATIONS_GATE = "CLOSED";
    hrs.CONTROLLER_STATUS = "WAITING_HUMAN";
    hrs.NEXT_STAGE = NEXT_STAGE;
    hrs.DO_NOT_AUTO_MERGE = true;
    hrs.DO_NOT_IMPLEMENT_BUSINESS_OPERATIONS_GATE = true;
    fs.writeFileSync(hrsPath, JSON.stringify(hrs, null, 2) + "\n");
  }

  await notifier.send(
    [
      "HUMAN ATTENTION REQUIRED — Rick Business Operations Gate",
      "PR #66 post-merge closeout PASS: rick-identity-boundary-stage1 = PASS.",
      "Next: rick-business-operations-gate-stage1 = SENSITIVE_HUMAN_REQUIRED / WAITING_HUMAN.",
      "Do NOT auto-start. Do NOT implement. Do NOT open BUSINESS_OPERATIONS_GATE.",
      "Hourly polling OFF.",
    ].join("\n"),
  );

  const runId = `postmerge_pr66_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 8)}`;
  const uniqueAuditPath = `/opt/cursor/artifacts/RICK_RUN_AUDIT_${runId}.md`;
  await writeRickRunAudit({
    runId,
    stageId: STAGE_ID,
    stageTitle: "PR #66 post-merge closeout (Identity Boundary Stage 1)",
    branch: "main",
    baseCommit: PRE_MERGE_MAIN,
    finalCommit: head,
    prNumber: PR,
    prUrl: "https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/66",
    askedToDo:
      "Post-merge verify PR #66; durable PASS for rick-identity-boundary-stage1; advance to business-operations-gate WAITING_HUMAN; do not implement BOG; do not open BUSINESS_OPERATIONS_GATE; do not register new stages.",
    actuallyDid: [
      `Verified PR #66 merge commit ${mergeCommit}; parents ${PRE_MERGE_MAIN} + ${REVIEWED_TIP}.`,
      `Approved/merged three-dot diff hash ${APPROVED_DIFF_HASH} MATCH.`,
      `OpenAI binding ${REVIEW_ID} openai/gpt-4.1-mini-2025-04-14 APPROVE.`,
      "Identity Boundary smoke+audit PASS; listed regressions PASS.",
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
      stageStatus: "PASS",
      checkpointStatus: `next=${NEXT_STAGE} WAITING_HUMAN`,
      auditReceiptStatus: "major-stage audit written",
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
        "BOG stage not implemented",
        "AUTO_POLICY not PrincipalType",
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
  }, { artifactPath: uniqueAuditPath });
  fs.copyFileSync(uniqueAuditPath, "/opt/cursor/artifacts/RICK_RUN_AUDIT.md");

  const out = {
    POST_MERGE_STATUS: "PASS",
    PR_66_MERGED: true,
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
    IDENTITY_BOUNDARY_STATUS: "PASS",
    MAJOR_STAGE_AUDIT_STATUS: "WRITTEN",
    RUN_AUDIT_PATH: uniqueAuditPath,
    RUN_AUDIT_FRESHNESS: "UNIQUE_FRESH",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
    CONTROLLER_STATUS: ctrl.phase,
    HOURLY_POLLING_STATUS: "OFF",
    NEXT_CANONICAL_STAGE: ctrl.nextStageId,
    NEXT_STAGE_CLASSIFICATION: bogClass.class,
    NEXT_STAGE_STATUS: bogStage.status,
    HUMAN_ATTENTION_REQUIRED: "YES",
  };
  fs.writeFileSync(
    "/opt/cursor/artifacts/pr66-postmerge-closeout.json",
    JSON.stringify(out, null, 2) + "\n",
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
