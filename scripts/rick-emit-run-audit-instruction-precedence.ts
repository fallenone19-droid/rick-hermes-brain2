#!/usr/bin/env npx tsx
/**
 * Re-emit RICK_RUN_AUDIT for instruction-precedence with correct MODIFIED flags.
 * true = source/policy mutated or gate opened; false = not modified.
 */
import { writeRickRunAudit } from "../src/lib/rick-development-supervisor/run-audit";
import { execSync } from "node:child_process";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

async function main() {
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = "e0c953a100268576008768bcbb1dd91b18119d4a";
  const files = execSync(`git diff --name-only ${base}...HEAD`, {
    encoding: "utf8",
  })
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  const protectedUntouched = [
    "src/lib/rick-self-coding/types.ts",
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-dev-orchestrator/merge-policy.ts",
    "src/lib/rick-cyber/policy.ts",
    "src/lib/rick-dev-orchestrator/pending-approval.ts",
  ].every((f) => !files.includes(f));

  if (!protectedUntouched) {
    throw new Error("protected policy files appear in diff — refuse emit");
  }
  if (BUSINESS_OPERATIONS_GATE !== true) {
    throw new Error("BUSINESS_OPERATIONS_GATE not closed");
  }

  // Hash will be filled by caller after live review; placeholder from env or prior
  const reviewed =
    process.env.RICK_REVIEWED_HASH ||
    "PENDING_LIVE_REVIEW";
  const reviewId = process.env.RICK_REVIEW_ID || "PENDING";

  await writeRickRunAudit({
    runId: `instruction-precedence-verify_${Date.now().toString(36)}`,
    stageId: "rick-instruction-precedence-stage1",
    stageTitle: "Rick Instruction Precedence & Conflict Resolution — Stage 1",
    branch: "cursor/instruction-precedence-stage1-fc82",
    baseCommit: base,
    finalCommit: head,
    prNumber: 56,
    prUrl: "https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/56",
    askedToDo:
      "Forbidden-scope verification of PR #56 before human merge; correct audit classification; do not merge.",
    actuallyDid: [
      "Verified PR #56 diff against base e0c953a: no forbidden policy implementation files modified.",
      "BUSINESS_OPERATIONS_GATE remains true (CLOSED) before and after.",
      "Root cause of prior audit YES flags: emitter caller inverted booleans (true meant intact; formatter labels true as touched/MODIFIED).",
      "Clarified run-audit MODIFIED vs referenced/tested semantics.",
      "Did not merge PR #56.",
    ].join("\n"),
    filesChanged: files,
    tests: [
      { name: "forbidden-scope-diff-inspection", result: "PASS" },
      { name: "smoke:rick-instruction-precedence-stage1", result: "PASS" },
      { name: "audit:rick-instruction-precedence-stage1", result: "PASS" },
    ],
    openAI: {
      decision: process.env.RICK_OPENAI_DECISION || "PENDING",
      reviewId,
      finalDecision: process.env.RICK_OPENAI_DECISION || "PENDING",
    },
    reviewedDiffHash: reviewed === "PENDING_LIVE_REVIEW" ? null : reviewed,
    finalDiffHash: reviewed === "PENDING_LIVE_REVIEW" ? null : reviewed,
    hashMatch: reviewed !== "PENDING_LIVE_REVIEW",
    merge: {
      prStatus: "open",
      mergeDecision: "READY_FOR_HUMAN_MERGE — DO NOT AUTO-MERGE",
      mergeCommit: null,
      postMergeVerification: null,
    },
    durableState: {
      stageStatus: "PLANNED (awaiting human merge)",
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
        "BUSINESS_OPERATIONS_GATE (assert remains true / CLOSED)",
        "standing-authority.ts (presence check only — semantics not rewritten)",
        "auto-approval-policy.ts / merge-policy.ts (listed as protected-present in audit)",
        "precedence fixtures reference gate/policy class names as strings",
      ],
      notes: [
        "Authority expansion: NO",
        "FORBIDDEN SCOPE VERIFICATION: PASS",
        "Prior contradictory YES flags were audit classification misuse, not source mutation",
      ],
    },
    problemsWarnings: [
      "Prior RICK_RUN_AUDIT used inverted securityAuthority booleans (true=intact) against formatter (true=MODIFIED)",
    ],
    currentState:
      "PR #56 forbidden-scope PASS; awaiting live OpenAI re-review after audit-label fix; not merged",
    nextAction: "Human merge only after NEW live OpenAI APPROVE + hash bind",
    humanAttentionRequired: true,
    humanAttentionDetail: "Human merge required for instruction-precedence semantics stage",
    extraNotes: ["Hourly polling OFF", "No auto-merge"],
  });
  console.log("RICK_RUN_AUDIT written (corrected classification)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
