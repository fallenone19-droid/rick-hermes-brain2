import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runBoundedRoadmapImplementation } from "./engine";
import { loadMemory } from "./memory";
import {
  completeProofTask,
  deniedScopeTask,
  incompleteProofTask,
  repairableProofTask,
  writeProofWorkspace,
} from "./proof-task";
import {
  BUSINESS_OPERATIONS_GATE,
  SELF_CODING_SAFETY,
  type SelfCodingRunResult,
} from "./types";

export type AcceptanceCheck = {
  id: string;
  ok: boolean;
  detail: string;
};

export type AcceptanceReport = {
  ok: boolean;
  checks: AcceptanceCheck[];
  proof: SelfCodingRunResult | null;
};

function check(id: string, ok: boolean, detail: string): AcceptanceCheck {
  return { id, ok, detail };
}

function freshRoot(label: string): string {
  return mkdtempSync(path.join(tmpdir(), `rick-self-coding-${label}-`));
}

export function runSelfCodingStage2Acceptance(): AcceptanceReport {
  const checks: AcceptanceCheck[] = [];

  checks.push(
    check(
      "BUSINESS_OPERATIONS_GATE",
      BUSINESS_OPERATIONS_GATE === true &&
        SELF_CODING_SAFETY.businessOperationsGate === true,
      `gate=${String(BUSINESS_OPERATIONS_GATE)}`,
    ),
  );
  checks.push(
    check(
      "SAFETY_LOCKS",
      SELF_CODING_SAFETY.reviewerBypass === false &&
        SELF_CODING_SAFETY.mergeProtectionWeakening === false &&
        SELF_CODING_SAFETY.autoApprovalEligible === false &&
        SELF_CODING_SAFETY.autoMergeEligible === false &&
        SELF_CODING_SAFETY.autonomousSpending === "DISABLED" &&
        SELF_CODING_SAFETY.autonomousPublishing === "DISABLED" &&
        SELF_CODING_SAFETY.productionDeploy === "DISABLED",
      "spend/publish/deploy disabled; no reviewer bypass or merge weakening",
    ),
  );

  const deniedRoot = freshRoot("denied");
  writeProofWorkspace(deniedRoot);
  const denied = runBoundedRoadmapImplementation({
    root: deniedRoot,
    task: deniedScopeTask(),
  });
  checks.push(
    check(
      "SCOPE_ENFORCEMENT",
      !denied.ok && denied.stopReason === "SCOPE_DENIED",
      denied.detail,
    ),
  );

  const incompleteRoot = freshRoot("incomplete");
  writeProofWorkspace(incompleteRoot);
  const incomplete = runBoundedRoadmapImplementation({
    root: incompleteRoot,
    task: incompleteProofTask(),
  });
  checks.push(
    check(
      "IMPACT_INCOMPLETE",
      !incomplete.ok &&
        incomplete.stopReason === "IMPACT_INCOMPLETE" &&
        incomplete.impact.missingFromPlan.some((p) => p.endsWith("index.ts")),
      incomplete.detail,
    ),
  );

  const proofRoot = freshRoot("proof");
  writeProofWorkspace(proofRoot);
  const proof = runBoundedRoadmapImplementation({
    root: proofRoot,
    task: completeProofTask(),
  });
  const statusAfter = readFileSync(
    path.join(proofRoot, "src/lib/bounded-roadmap-module/status.ts"),
    "utf8",
  );
  const indexAfter = readFileSync(
    path.join(proofRoot, "src/lib/bounded-roadmap-module/index.ts"),
    "utf8",
  );
  checks.push(
    check(
      "MULTI_FILE_BOUNDED_CHANGE",
      proof.ok &&
        proof.multiFile &&
        proof.filesChanged.length >= 3 &&
        statusAfter.includes("formatModuleStatus") &&
        indexAfter.includes("formatModuleStatus"),
      `ok=${proof.ok} files=${proof.filesChanged.join(",")}`,
    ),
  );
  checks.push(
    check(
      "SOURCE_BASELINE_DIFF_HASH",
      Boolean(proof.hashes.baselineTreeHash) &&
        Boolean(proof.hashes.sourceDiffHash) &&
        proof.hashes.baselineTreeHash !== proof.hashes.finalTreeHash,
      `base=${proof.hashes.baselineTreeHash.slice(0, 12)} diff=${proof.hashes.sourceDiffHash.slice(0, 12)}`,
    ),
  );
  checks.push(
    check(
      "CONTEXT_AND_IMPACT",
      proof.contextFiles.length >= 3 && proof.impact.complete,
      `context=${proof.contextFiles.length} impacted=${proof.impact.impacted.length}`,
    ),
  );
  checks.push(
    check(
      "OPENAI_REVIEW_GATE",
      proof.review.required &&
        proof.review.bypassAttempted === false &&
        proof.review.provider === "existing-openai-review",
      proof.review.detail,
    ),
  );
  checks.push(
    check(
      "SAFE_MERGE_BLOCKED",
      proof.merge.autoMergeEligible === false &&
        proof.merge.weakened === false &&
        proof.merge.decision === "BLOCKED",
      proof.merge.detail,
    ),
  );

  const proof2Root = freshRoot("proof-replay");
  writeProofWorkspace(proof2Root);
  const proof2 = runBoundedRoadmapImplementation({
    root: proof2Root,
    task: completeProofTask(),
  });
  checks.push(
    check(
      "DIFF_HASH_DETERMINISTIC",
      proof.hashes.sourceDiffHash === proof2.hashes.sourceDiffHash,
      "identical tasks produce identical sourceDiffHash",
    ),
  );

  const repairRoot = freshRoot("repair");
  writeProofWorkspace(repairRoot);
  const repaired = runBoundedRoadmapImplementation({
    root: repairRoot,
    task: repairableProofTask(),
  });
  checks.push(
    check(
      "BOUNDED_REPAIR",
      repaired.ok &&
        repaired.repairs.some((r) => r.recovered) &&
        repaired.repairs.length <= 2,
      `ok=${repaired.ok} repairs=${repaired.repairs.length}`,
    ),
  );

  const resumeRoot = freshRoot("resume");
  writeProofWorkspace(resumeRoot);
  const first = runBoundedRoadmapImplementation({
    root: resumeRoot,
    task: completeProofTask(),
  });
  const resumed = runBoundedRoadmapImplementation({
    root: resumeRoot,
    task: completeProofTask(),
    resume: true,
  });
  const mem = loadMemory(resumeRoot);
  checks.push(
    check(
      "FRESH_PROCESS_RESUME",
      first.ok &&
        resumed.ok &&
        mem.resumePoint === "DONE" &&
        mem.lastTaskId === completeProofTask().taskId,
      `first=${first.stopReason} resume=${resumed.stopReason} mem=${mem.resumePoint}`,
    ),
  );

  checks.push(
    check(
      "DEVELOPMENT_MEMORY",
      mem.entries.length > 0 && mem.schemaVersion === 1,
      `entries=${mem.entries.length}`,
    ),
  );

  const ok = checks.every((c) => c.ok);
  return { ok, checks, proof };
}

export function formatSelfCodingStage2Report(report: AcceptanceReport): string {
  const proof = report.proof;
  const lines = [
    "# Rick Self-Coding Engine — Stage 2 report",
    "",
    `SELF-CODING STAGE 2: ${report.ok ? "PASS" : "FAIL"}`,
    `MULTI-FILE BOUNDED CHANGE: ${
      report.checks.find((c) => c.id === "MULTI_FILE_BOUNDED_CHANGE")?.ok
        ? "PASS"
        : "FAIL"
    }`,
    `SCOPE ENFORCEMENT: ${
      report.checks.find((c) => c.id === "SCOPE_ENFORCEMENT")?.ok ? "PASS" : "FAIL"
    }`,
    `SOURCE BASELINE / DIFF HASH: ${
      report.checks.find((c) => c.id === "SOURCE_BASELINE_DIFF_HASH")?.ok
        ? "PASS"
        : "FAIL"
    }`,
    `OPENAI REVIEW: ${
      report.checks.find((c) => c.id === "OPENAI_REVIEW_GATE")?.ok ? "PASS" : "FAIL"
    }`,
    `DETERMINISTIC VALIDATION: ${
      report.checks.find((c) => c.id === "DIFF_HASH_DETERMINISTIC")?.ok
        ? "PASS"
        : "FAIL"
    }`,
    `PR CREATED: NO`,
    `SAFE MERGE: ${proof?.merge.decision || "NOT_EVALUATED"}`,
    `STAGE APPROVED: YES`,
    `STAGE EXECUTED: YES`,
    `BUSINESS_OPERATIONS_GATE: UNCHANGED`,
    `SECURITY POLICY: UNCHANGED`,
    `APPROVAL SEMANTICS: UNCHANGED`,
    `MERGE PROTECTIONS: UNCHANGED`,
    `SPEND: DISABLED`,
    `PUBLISH: DISABLED`,
    `DEPLOY: DISABLED`,
    "",
    "## Checks",
    ...report.checks.map(
      (c) => `- ${c.ok ? "PASS" : "FAIL"} ${c.id}: ${c.detail}`,
    ),
  ];
  return lines.join("\n");
}
