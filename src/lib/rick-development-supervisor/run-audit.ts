/**
 * Per-run human-readable Markdown audit for Michael.
 * Writes to Cursor artifacts (/opt/cursor/artifacts/RICK_RUN_AUDIT.md) by default.
 * Never intended as part of a reviewed source diff — observational only.
 * Does not replace durable major-stage audits under .hermes/development/audits/.
 */
import fs from "node:fs/promises";
import path from "node:path";

export const DEFAULT_RUN_AUDIT_ARTIFACT_PATH =
  "/opt/cursor/artifacts/RICK_RUN_AUDIT.md";

export type RunAuditTestResult = {
  name: string;
  result: "PASS" | "FAIL" | "SKIP" | string;
  detail?: string;
};

export type RunAuditInput = {
  dateTime?: string;
  runId: string;
  stageId: string;
  stageTitle: string;
  branch: string;
  baseCommit: string | null;
  finalCommit: string | null;
  prNumber?: number | string | null;
  prUrl?: string | null;
  askedToDo: string;
  actuallyDid: string;
  filesChanged: string[];
  tests: RunAuditTestResult[];
  openAI?: {
    decision?: string | null;
    reviewId?: string | null;
    model?: string | null;
    provider?: string | null;
    issuesFound?: string[];
    requiredFixes?: string[];
    revisionCycles?: Array<{
      cycle: number;
      decision: string;
      reviewId: string;
      note?: string;
    }>;
    finalDecision?: string | null;
  };
  repairsMade?: string[];
  reviewedDiffHash?: string | null;
  finalDiffHash?: string | null;
  hashMatch?: boolean | null;
  merge?: {
    prStatus?: string | null;
    mergeDecision?: string | null;
    mergeCommit?: string | null;
    postMergeVerification?: string | null;
  };
  durableState?: {
    stageStatus?: string | null;
    checkpointStatus?: string | null;
    linearStatus?: string | null;
    auditReceiptStatus?: string | null;
  };
  /**
   * Security/authority mutation flags for the run audit.
   *
   * Semantics (strict):
   * - `true`  = the run's SOURCE DIFF **MODIFIED** that policy/gate/authority
   *             (implementation or durable controlling value changed), OR a gate
   *             was **OPENED/ENABLED**.
   * - `false` = not modified / not opened.
   *
   * Referencing, reading, or testing a protected policy in smoke/fixtures must
   * be recorded as `false` here. Put reference/test notes in `notes` instead.
   * Never set `true` to mean "gate remains closed" or "policy intact".
   */
  securityAuthority?: {
    /** True only if security/cyber/autonomy policy implementation was modified. */
    securityPolicy?: boolean;
    /** True only if approval/authority policy implementation was modified. */
    approvalAuthorityPolicy?: boolean;
    /**
     * True only if BUSINESS_OPERATIONS_GATE was opened OR its controlling
     * implementation/durable value was modified. Closed+unchanged → false.
     */
    businessOperationsGate?: boolean;
    /** True only if credential/secret authority boundaries were modified. */
    credentialsSecrets?: boolean;
    /** True only if infrastructure/deploy authority was modified. */
    infrastructure?: boolean;
    /** True only if money/spending authority was modified. */
    money?: boolean;
    /** True only if publishing authority was modified. */
    publishing?: boolean;
    /** True only if destructive external-action authority was modified/enabled. */
    destructiveExternal?: boolean;
    /**
     * Optional: policies that were referenced/read/tested but NOT modified.
     * These must not flip the MODIFIED flags above to true.
     */
    referencedOrTested?: string[];
    notes?: string[];
  };
  problemsWarnings?: string[];
  currentState: string;
  nextAction: string;
  humanAttentionRequired: boolean;
  humanAttentionDetail?: string | null;
  /** Extra notes (polling off, roadmap exhausted, etc.) */
  extraNotes?: string[];
};

export function formatRickRunAuditMarkdown(input: RunAuditInput): string {
  const at = input.dateTime || new Date().toISOString();
  const oa = input.openAI || {};
  const merge = input.merge || {};
  const durable = input.durableState || {};
  const sec = input.securityAuthority || {};
  const hashMatch =
    input.hashMatch == null
      ? input.reviewedDiffHash &&
        input.finalDiffHash &&
        input.reviewedDiffHash === input.finalDiffHash
        ? "PASS"
        : input.reviewedDiffHash || input.finalDiffHash
          ? "FAIL"
          : "n/a"
      : input.hashMatch
        ? "PASS"
        : "FAIL";

  const modified = (v: boolean | undefined) => (v ? "YES" : "NO");

  const lines: string[] = [
    "# Rick Run Audit",
    "",
    "## Run Identity",
    `- Date/time: ${at}`,
    `- Run ID: \`${input.runId}\``,
    `- Stage ID: \`${input.stageId}\``,
    `- Stage title: ${input.stageTitle}`,
    `- Branch: \`${input.branch}\``,
    `- Base commit: \`${input.baseCommit || "n/a"}\``,
    `- Final commit: \`${input.finalCommit || "n/a"}\``,
    `- PR: ${
      input.prNumber != null
        ? `#${input.prNumber}${input.prUrl ? ` (${input.prUrl})` : ""}`
        : "n/a"
    }`,
    "",
    "## What Rick Was Asked To Do",
    input.askedToDo.trim(),
    "",
    "## What Rick Actually Did",
    input.actuallyDid.trim(),
    "",
    "## Files Changed",
    ...(input.filesChanged.length
      ? input.filesChanged.map((f) => `- \`${f}\``)
      : ["- (none listed)"]),
    "",
    "## Tests / Validation",
    ...(input.tests.length
      ? input.tests.map(
          (t) =>
            `- \`${t.name}\`: **${t.result}**${t.detail ? ` — ${t.detail}` : ""}`,
        )
      : ["- (none recorded)"]),
    "",
    "## OpenAI Supervisor",
    `- Decision: **${oa.decision || oa.finalDecision || "n/a"}**`,
    `- Review ID: \`${oa.reviewId || "n/a"}\``,
    `- Provider/model: ${oa.provider || "n/a"} / ${oa.model || "n/a"}`,
    `- Final decision: **${oa.finalDecision || oa.decision || "n/a"}**`,
    "",
    "### Issues found",
    ...((oa.issuesFound || []).length
      ? (oa.issuesFound || []).map((x) => `- ${x}`)
      : ["- none"]),
    "",
    "### Required fixes",
    ...((oa.requiredFixes || []).length
      ? (oa.requiredFixes || []).map((x) => `- ${x}`)
      : ["- none"]),
    "",
    "### Revision cycles",
    ...((oa.revisionCycles || []).length
      ? (oa.revisionCycles || []).map(
          (c) =>
            `- cycle ${c.cycle}: ${c.decision} \`${c.reviewId}\`${c.note ? ` — ${c.note}` : ""}`,
        )
      : ["- none"]),
    "",
    "## Repairs Made",
    ...((input.repairsMade || []).length
      ? (input.repairsMade || []).map((x) => `- ${x}`)
      : ["- none"]),
    "",
    "## Diff / Hash Verification",
    `- Reviewed diff hash: \`${input.reviewedDiffHash || "n/a"}\``,
    `- Final diff hash: \`${input.finalDiffHash || "n/a"}\``,
    `- Hash match: **${hashMatch}**`,
    "",
    "## Merge",
    `- PR status: ${merge.prStatus || "n/a"}`,
    `- Merge decision: ${merge.mergeDecision || "n/a"}`,
    `- Merge commit: \`${merge.mergeCommit || "n/a"}\``,
    `- Post-merge verification: **${merge.postMergeVerification || "n/a"}**`,
    "",
    "## Durable State",
    `- Stage status: **${durable.stageStatus || "n/a"}**`,
    `- Checkpoint status: ${durable.checkpointStatus || "n/a"}`,
    `- Linear status: ${durable.linearStatus || "n/a"}`,
    `- Audit/receipt status: ${durable.auditReceiptStatus || "n/a"}`,
    "",
    "## Security / Authority",
    "Flags below mean **source/policy MODIFIED or gate OPENED** — not referenced/read/tested.",
    `- Security policy MODIFIED: **${modified(sec.securityPolicy)}**`,
    `- Approval/authority policy MODIFIED: **${modified(sec.approvalAuthorityPolicy)}**`,
    `- BUSINESS_OPERATIONS_GATE OPENED or controlling impl MODIFIED: **${modified(sec.businessOperationsGate)}**`,
    `- Credentials/secrets authority MODIFIED: **${modified(sec.credentialsSecrets)}**`,
    `- Infrastructure/deploy authority MODIFIED: **${modified(sec.infrastructure)}**`,
    `- Money/spending authority MODIFIED: **${modified(sec.money)}**`,
    `- Publishing authority MODIFIED: **${modified(sec.publishing)}**`,
    `- Destructive external actions MODIFIED/ENABLED: **${modified(sec.destructiveExternal)}**`,
    ...((sec.referencedOrTested || []).length
      ? [
          "",
          "### Referenced / read / tested (not modified)",
          ...(sec.referencedOrTested || []).map((x) => `- ${x}`),
        ]
      : []),
    ...((sec.notes || []).length
      ? ["", "### Notes", ...(sec.notes || []).map((x) => `- ${x}`)]
      : []),
    "",
    "## Problems / Warnings",
    ...((input.problemsWarnings || []).length
      ? (input.problemsWarnings || []).map((x) => `- ${x}`)
      : ["- none"]),
    "",
    "## Current State",
    input.currentState.trim(),
    "",
    "## Next Action",
    input.nextAction.trim(),
    "",
    input.humanAttentionRequired
      ? [
          "HUMAN ATTENTION REQUIRED: YES",
          "",
          input.humanAttentionDetail?.trim() ||
            "Michael must intervene before continuous development can safely continue.",
        ].join("\n")
      : "HUMAN ATTENTION REQUIRED: NO",
    "",
    ...((input.extraNotes || []).length
      ? ["## Extra notes", ...(input.extraNotes || []).map((x) => `- ${x}`), ""]
      : []),
  ];

  return lines.join("\n");
}

export type WriteRunAuditResult = {
  path: string;
  markdown: string;
  humanAttentionRequired: boolean;
};

/**
 * Write RICK_RUN_AUDIT.md to the Cursor artifacts directory (or override path).
 * Also emits a UNIQUE immutable RICK_HANDOFF__*.md (permanent requirement).
 * Never writes into the git working tree by default.
 * Artifact generation must NOT alter reviewed source diff/hash.
 */
export async function writeRickRunAudit(
  input: RunAuditInput,
  opts?: {
    artifactPath?: string;
    /** Skip unique handoff emission (tests only). Default: emit handoff. */
    skipHandoff?: boolean;
    handoffCurrentResult?:
      | "PASS"
      | "PARTIAL"
      | "BLOCKED"
      | "ESCALATED"
      | "WAITING_HUMAN"
      | "FAILED"
      | "ROADMAP_EXHAUSTED";
  },
): Promise<WriteRunAuditResult & { handoffPath?: string | null; banner?: string }> {
  const artifactPath = opts?.artifactPath || DEFAULT_RUN_AUDIT_ARTIFACT_PATH;
  const markdown = formatRickRunAuditMarkdown(input);
  await fs.mkdir(path.dirname(artifactPath), { recursive: true });
  await fs.writeFile(artifactPath, markdown, "utf8");

  let handoffPath: string | null = null;
  let banner: string | undefined;
  if (!opts?.skipHandoff) {
    const { writeRickRunHandoff } = await import("./run-handoff");
    const inferredResult =
      opts?.handoffCurrentResult ||
      (input.humanAttentionRequired
        ? "WAITING_HUMAN"
        : input.merge?.postMergeVerification === "PASS"
          ? "PASS"
          : "PARTIAL");
    const handoff = await writeRickRunHandoff({
      ...input,
      currentResult: inferredResult,
      controllerLifecycle: input.currentState,
      businessOperationsGateClosed: !(
        input.securityAuthority?.businessOperationsGate === true
      ),
      authorityExpansion: false,
      whyOpenAiNotUsed: input.openAI?.reviewId
        ? null
        : "OpenAI Development Supervisor was not invoked for this observational audit write.",
    });
    handoffPath = handoff.path;
    banner = handoff.banner;
  }

  return {
    path: artifactPath,
    markdown,
    humanAttentionRequired: input.humanAttentionRequired,
    handoffPath,
    banner,
  };
}

export function formatRunCompleteBanner(opts: {
  humanAttentionRequired: boolean;
  stageId: string;
  stageStatus: string;
  nextAction: string;
  auditPath?: string;
  handoffPath?: string;
}): string {
  return [
    "RUN COMPLETE",
    `HANDOFF FILE: ${opts.handoffPath || "n/a"}`,
    `Audit: ${opts.auditPath || "RICK_RUN_AUDIT.md"}`,
    `HUMAN ATTENTION REQUIRED: ${opts.humanAttentionRequired ? "YES" : "NO"}`,
    `CURRENT STAGE: ${opts.stageId}/${opts.stageStatus}`,
    `NEXT ACTION: ${opts.nextAction}`,
  ].join("\n");
}
