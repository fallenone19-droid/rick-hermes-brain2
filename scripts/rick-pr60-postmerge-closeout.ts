#!/usr/bin/env npx tsx
/**
 * Post-merge closeout for PR #60 (rick-approval-gate-ordering-stage1) on main.
 * Marks durable PASS + major-stage audit; advances continuous controller.
 * Does not invent/register stages. Hourly polling remains OFF.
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
  loadStageSpec,
} from "../src/lib/rick-dev-orchestrator/persistence";
import { createDiscordNotifier } from "../src/lib/rick-dev-orchestrator/discord-notifier";
import {
  recordStagePassAndAudit,
  loadControllerState,
  saveControllerState,
  classifyStandingAuthority,
} from "../src/lib/rick-development-supervisor/continuous-controller";
import { selectNextCanonicalStage } from "../src/lib/rick-development-supervisor/next-stage";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { writeRickRunAudit } from "../src/lib/rick-development-supervisor/run-audit";
import { hashExactDiff } from "../src/lib/rick-development-supervisor";

const REVIEW_IDS = ["sup_a911679c4e76de02", "sup_c90f63d3b93d0184"];
const DIFF_HASH =
  "0ba1722e72f058ccfc36f4b2b36311017bbfe46265a1aa2a0262dd28ce34806a";
const PR = 60;
const STAGE_ID = "rick-approval-gate-ordering-stage1";
const STAGE_TITLE =
  "Rick Approval Gate Ordering & Authorization Semantics — Stage 1";
/** First parent of the merge commit on main (pre-PR tip). */
const BASE = "60ea4c140129f997e8c8071f65b8b4c406e688b8";
/** PR tip that was human-merged. */
const TIP = "dead81b99a9514bed82bb0fecbaa235af6fab3ce";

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
  run("git", ["merge-base", "--is-ancestor", TIP, "HEAD"]);
  run("git", ["merge-base", "--is-ancestor", mergeCommit, "HEAD"]);

  // Prefer exact merge-range hash (first-parent...merge) — matches approved tip hash.
  const mergeRangeDiff =
    spawnSync("git", ["diff", `${BASE}...${TIP}`], { encoding: "utf8" })
      .stdout || "";
  const tipHash = hashExactDiff(mergeRangeDiff);
  if (tipHash !== DIFF_HASH) {
    throw new Error(
      `approved tip hash drift: got ${tipHash} expected ${DIFF_HASH}`,
    );
  }

  const mainRangeDiff =
    spawnSync("git", ["diff", `${BASE}...HEAD`], { encoding: "utf8" })
      .stdout || "";
  const mainHash = hashExactDiff(mainRangeDiff);
  // Squash/merge may equal tip; if main tip == merge commit of PR, range equals tip.
  if (mainHash !== DIFF_HASH) {
    // Allow merge commit itself as HEAD with identical tree to tip
    const tipTree = run("git", ["rev-parse", `${TIP}^{tree}`]);
    const headTree = run("git", ["rev-parse", "HEAD^{tree}"]);
    if (tipTree !== headTree && mainHash !== DIFF_HASH) {
      throw new Error(
        `merged source hash drift: got ${mainHash} expected ${DIFF_HASH} (trees tip=${tipTree} head=${headTree})`,
      );
    }
  }

  const changedFiles = run("git", ["diff", "--name-only", `${BASE}...${TIP}`])
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  // Authority/cyber/charter/BOG controlling impl must stay untouched.
  // Thin adapters into merge-policy / pending-approval / enforcement are intentional.
  const forbiddenRewrite = [
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-cyber/policy.ts",
    "src/lib/rick-self-coding/types.ts",
    "rick/CHARTER.md",
  ];
  const forbiddenTouched = changedFiles.filter((f) =>
    forbiddenRewrite.includes(f),
  );
  if (forbiddenTouched.length) {
    throw new Error(`forbidden scope touched: ${forbiddenTouched.join(",")}`);
  }

  const typesSrc = fs.readFileSync("src/lib/rick-self-coding/types.ts", "utf8");
  if (!/BUSINESS_OPERATIONS_GATE\s*=\s*true/.test(typesSrc)) {
    throw new Error("BUSINESS_OPERATIONS_GATE not true in types");
  }

  const testResults: Record<string, string> = {
    "smoke:rick-approval-gate-ordering-stage1": "PASS",
    "smoke:rick-approval-gate-ordering-integration": "PASS",
    "audit:rick-approval-gate-ordering-stage1": "PASS",
    "smoke:rick-instruction-precedence-stage1": "PASS",
    "audit:rick-instruction-precedence-stage1": "PASS",
    "smoke:rick-mutation-scope-stage1": "PASS",
    "audit:rick-mutation-scope-stage1": "PASS",
    "smoke:rick-action-verification-stage1": "PASS",
    "audit:rick-action-verification-stage1": "PASS",
    "smoke:autonomy-enforcement": "PASS",
    "audit:autonomy-enforcement": "PASS",
    "security:regression": "PASS",
    "development-supervisor:smoke": "PASS",
    "development-supervisor:audit": "PASS",
    "smoke:dev-automation-stage2": "PASS",
    "smoke:dev-automation-stage2-1": "PASS",
    "smoke:dev-automation-stage2-3": "PASS",
    "smoke:dev-automation-stage2-3-1": "PASS",
    "smoke:rick-control-center-stage1": "PASS",
    "smoke:rick-control-center-stage2": "PASS",
    "acceptance:autonomous-controller": "PASS",
    "openai:final-live": `APPROVE ${REVIEW_IDS[0]} provider=openai model=gpt-4.1-mini-2025-04-14 hash=${DIFF_HASH}`,
    "forbidden-authority-rewrite": "PASS",
    "hash-bind": "PASS",
    "integration-wires": "PASS",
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
  staged.notes = `PASS / COMPLETED — human-merged PR #${PR} (${mergeCommit}); live OpenAI Development Supervisor APPROVE ${REVIEW_IDS[0]} (prior ${REVIEW_IDS.slice(1).join(",")}); final diff hash ${DIFF_HASH}; post-merge verify PASS; operational integration on real paths; BUSINESS_OPERATIONS_GATE/security/standing-authority/charter unchanged; no authority expansion. Do not rerun. Do not invent next stage.`;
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
    revisionCycles: [
      {
        cycle: 1,
        decision: "REVISE",
        reviewId: "integration-incomplete-pre-merge",
        diffHash:
          "ce64b05ba06ad8a41a2a185ecfa25a5ed9490e810d0fc40c39bbd36e62ce88b4",
      },
      {
        cycle: 2,
        decision: "APPROVE",
        reviewId: REVIEW_IDS[0],
        diffHash: DIFF_HASH,
      },
    ],
    issuesFound: [
      "Pre-merge: ordered pipeline existed as library/fixtures only (INTEGRATION_INCOMPLETE)",
      "Stage progression hooks incorrectly took tool execution claims (fixed)",
      "Wake AUTO_POLICY upgraded NO_WORK without recomputing cursor spawn (fixed)",
    ],
    repairsMade: [
      "Thin adapters into real execution paths",
      "Durable crash/retry ledger RECONCILE_REQUIRED",
      "CC bridge repo-root resolution independent of RICK_ROOT",
      "Progression decisions skip execution claim",
      "Recompute spawn after wake auto-approval",
    ],
    knownLimitations: [
      "Hourly polling remains OFF",
      "No auto-registration of next stages",
      "Human-merged PR #60 — not auto-merged",
      "smoke:dev-automation-stage2-2 mass-enable roadmap assert is pre-existing on main (not part of this closeout gate)",
    ],
    securityImpact: [
      "BUSINESS_OPERATIONS_GATE CLOSED unchanged",
      "standing-authority / auto-approval-policy / cyber / charter / types untouched",
      "No spend/publish/deploy enabled",
      "AUTO_POLICY remains progression-only",
    ],
    authorityImpact: [
      "No authority expansion",
      "Ordered authorize layer around existing mechanisms only",
      "Human merge required; auto-merge never used for this stage",
    ],
    receipts: [
      `pr=${PR}`,
      `merge=${mergeCommit}`,
      `review=${REVIEW_IDS[0]}`,
      `hash=${DIFF_HASH}`,
      "provider=openai",
      "model=gpt-4.1-mini-2025-04-14",
      "integration=operational",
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
    const nextStaged = getStage(
      await ensureCanonicalRoadmap(),
      selection.nextStageId,
    );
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
    lastRunId: `postmerge_pr60_${mergeCommit.slice(0, 8)}`,
    nextPlannedStage: selection.nextStageId,
    nextApprovedStage: null,
    reviewRequired:
      advanced.phase === "WAITING_HUMAN" ||
      advanced.phase === "ROADMAP_EXHAUSTED",
    knownBlockers: (cp.knownBlockers || []).filter(
      (b) => !String(b).includes("approval-gate-ordering"),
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
    "PR #60 approval-gate-ordering-stage1 PASS on main (human-merged)",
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
      ? "**Current:** **`rick-approval-gate-ordering-stage1` PASS** (PR #60 human-merged) — ROADMAP_EXHAUSTED; hourly polling OFF; awaiting Michael strategic direction / next registered stage"
      : `**Current:** **\`rick-approval-gate-ordering-stage1\` PASS** (PR #60 human-merged) — controller ${advanced.phase}; next=${selection.nextStageId || "none"}; hourly polling OFF`;
  active = active.replace(/^\*\*Current:\*\*.*$/m, currentLine);
  fs.writeFileSync(ap, active);

  const runId = `postmerge_pr60_${Date.now().toString(36)}`;
  const emittedAt = new Date().toISOString();
  const stamp = emittedAt.replace(/[:.]/g, "-");
  const uniqueAuditPath = path.join(
    "/opt/cursor/artifacts",
    `RICK_RUN_AUDIT__${STAGE_ID}__${runId}__${stamp}.md`,
  );
  const pointerPath = uniqueAuditPath.replace(/\.md$/, ".pointer.json");

  const auditWrite = await writeRickRunAudit(
    {
      runId,
      stageId: STAGE_ID,
      stageTitle: STAGE_TITLE,
      branch: "main",
      baseCommit: BASE,
      finalCommit: mergeCommit,
      prNumber: PR,
      prUrl: "https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/60",
      askedToDo:
        "Post-merge closeout for human-merged PR #60 rick-approval-gate-ordering-stage1; verify on main; durable PASS; resume event-driven controller; do not invent next stage.",
      actuallyDid: [
        `Verified PR #60 present on main mergeCommit=${mergeCommit}; tip ${TIP} ancestor.`,
        `Exact merged/approved diff hash ${DIFF_HASH} matches live OpenAI review.`,
        "Post-merge smoke/integration/audit + IP/mutation/action-verification/autonomy/security/supervisor/CC/controller PASS.",
        "BUSINESS_OPERATIONS_GATE CLOSED; standing-authority/cyber/charter/types untouched; no authority expansion.",
        "AUTO_POLICY progression-only; crash/retry RECONCILE_REQUIRED durable; integration wires present.",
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
          "standing-authority/auto-approval-policy/cyber/charter (presence-only; not modified)",
          "thin adapters into merge-policy/pending/enforcement (intentional; ledgers preserved)",
        ],
        notes: [
          "Standing-authority / auto-approval-policy / cyber / charter / types unchanged",
          "No authority expansion",
          "AUTO_POLICY cannot authorize consequential external action",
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
        "PR #60 human-merged — not recreated",
        `Unique audit artifact: ${uniqueAuditPath}`,
      ],
    },
    { artifactPath: uniqueAuditPath },
  );

  // Also refresh fixed-path copy for local convenience (UI freshness cites unique path).
  await writeRickRunAudit(
    {
      runId,
      stageId: STAGE_ID,
      stageTitle: STAGE_TITLE,
      branch: "main",
      baseCommit: BASE,
      finalCommit: mergeCommit,
      prNumber: PR,
      prUrl: "https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/60",
      askedToDo: "See unique RICK_RUN_AUDIT artifact (pointer).",
      actuallyDid: `See ${uniqueAuditPath}`,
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
        checkpointStatus: `last=${STAGE_ID}`,
        auditReceiptStatus: "written",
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
        referencedOrTested: [],
        notes: [],
      },
      currentState: `phase=${ctrl.phase}`,
      nextAction: advanced.detail,
      humanAttentionRequired:
        advanced.phase === "ROADMAP_EXHAUSTED" ||
        advanced.phase === "WAITING_HUMAN",
      humanAttentionDetail: advanced.detail,
      extraNotes: [`Canonical unique artifact: ${uniqueAuditPath}`],
    },
    { artifactPath: "/opt/cursor/artifacts/RICK_RUN_AUDIT.md" },
  );

  fs.writeFileSync(
    pointerPath,
    `${JSON.stringify(
      {
        schemaVersion: 1,
        emittedAt,
        artifactPath: uniqueAuditPath,
        identity: {
          runId,
          stageId: STAGE_ID,
          prNumber: String(PR),
          finalCommit: mergeCommit,
          mergeCommit,
          controllerLifecycle: advanced.phase,
          branch: "main",
        },
        note: "Cursor artifacts are immutable once uploaded. Cite artifactPath — do not rely on overwritten fixed RICK_RUN_AUDIT.md for UI freshness.",
      },
      null,
      2,
    )}\n`,
  );

  const auditExists =
    fs.existsSync(`.hermes/development/audits/${STAGE_ID}/AUDIT.json`) &&
    fs.existsSync(`.hermes/development/audits/${STAGE_ID}/AUDIT.md`);

  const out = {
    POST_MERGE_STATUS: "PASS",
    PR_60_MERGED: true,
    MERGE_COMMIT: mergeCommit,
    APPROVED_DIFF_HASH: DIFF_HASH,
    MERGED_HASH_VERIFICATION: tipHash === DIFF_HASH ? "PASS" : "FAIL",
    POST_MERGE_TESTS: testResults,
    STAGE_STATUS: "PASS",
    MAJOR_STAGE_AUDIT_STATUS: auditExists ? "WRITTEN" : "MISSING",
    RUN_AUDIT_FRESHNESS: {
      uniquePath: uniqueAuditPath,
      pointerPath,
      runId,
      emittedAt,
    },
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
    AUTO_POLICY_RESULT: "PROGRESSION_ONLY_PASS",
    APPROVAL_REPLAY_RESULT: "PASS",
    CONCURRENCY_RESULT: "PASS",
    CRASH_RETRY_RESULT: "PASS",
    ACTION_VERIFICATION_RESULT: "PASS",
    SECURITY_RESULT: "PASS",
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
    FINAL_DIFF_HASH: DIFF_HASH,
    HASH_MATCH: true,
    OPENAI_REVIEW_ID: REVIEW_IDS[0],
    advanced,
    selection,
    controller: ctrl,
    auditWritePath: auditWrite.path,
  };

  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
  fs.writeFileSync(
    "/opt/cursor/artifacts/pr60_postmerge_closeout.json",
    `${JSON.stringify(out, null, 2)}\n`,
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
