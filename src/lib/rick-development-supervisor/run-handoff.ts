/**
 * Permanent Rick run handoff — unique immutable Markdown for Michael.
 *
 * CANONICAL RULE: exactly ONE handoff per run.
 * Prefer repository-tracked:
 *   rick/reviews/<stageId>/RICK_HANDOFF__<stageId>__<runId>__<timestamp>.md
 *   (post-merge: ...__postmerge__<runId>__...)
 * Optional: mirror that SAME file under /opt/cursor/artifacts.
 * Do NOT also write a second generic "Rick Run Handoff" for the same run.
 * Artifact generation must NOT alter reviewed source diff/hash.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { RunAuditInput, RunAuditTestResult } from "./run-audit";

export const ARTIFACTS_DIR = "/opt/cursor/artifacts";
export const LATEST_HANDOFF_POINTER_PATH =
  "/opt/cursor/artifacts/RICK_HANDOFF_LATEST.pointer.json";

export type HandoffCurrentResult =
  | "PASS"
  | "PARTIAL"
  | "BLOCKED"
  | "ESCALATED"
  | "WAITING_HUMAN"
  | "FAILED"
  | "ROADMAP_EXHAUSTED";

export type HandoffFileBuckets = {
  sourceImplementation?: string[];
  durableStateAudit?: string[];
  artifactOnly?: string[];
};

export type RickRunHandoffInput = RunAuditInput & {
  /** Required outcome for the handoff. */
  currentResult: HandoffCurrentResult;
  /** Controller lifecycle phase / detail. */
  controllerLifecycle?: string | null;
  /** Optional file bucketing; if omitted, all filesChanged listed under source. */
  fileBuckets?: HandoffFileBuckets;
  autoMergeEligible?: boolean | null;
  mergeBlockers?: string[];
  humanMergeRequired?: boolean | null;
  businessOperationsGateClosed?: boolean;
  authorityExpansion?: boolean;
  /** True only if standing-authority semantics were MODIFIED in this run's source. */
  standingAuthorityModified?: boolean;
  mergePolicyModified?: boolean;
  charterL3L4Modified?: boolean;
  customerTenantBoundaryModified?: boolean;
  identityBoundaryPolicyModified?: boolean;
  nextCanonicalStage?: string | null;
  nextClassification?: string | null;
  hourlyPollingStatus?: string | null;
  whyOpenAiNotUsed?: string | null;
};

export type WriteHandoffResult = {
  path: string;
  pointerPath: string;
  markdown: string;
  humanAttentionRequired: boolean;
  banner: string;
};

function safeToken(s: string): string {
  return String(s || "unknown")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function buildHandoffArtifactPath(opts: {
  stageId: string;
  runId: string;
  timestamp?: string;
}): string {
  const ts = (opts.timestamp || new Date().toISOString()).replace(
    /[:.]/g,
    "-",
  );
  const name = `RICK_HANDOFF__${safeToken(opts.stageId)}__${safeToken(opts.runId)}__${ts}.md`;
  return path.join(ARTIFACTS_DIR, name);
}

export function formatRickRunHandoffMarkdown(input: RickRunHandoffInput): string {
  const at = input.dateTime || new Date().toISOString();
  const oa = input.openAI || {};
  const merge = input.merge || {};
  const durable = input.durableState || {};
  const sec = input.securityAuthority || {};
  const buckets = input.fileBuckets || {};
  const bogClosed = input.businessOperationsGateClosed !== false;
  const authorityExpansion = Boolean(input.authorityExpansion);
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

  const yn = (v: boolean | null | undefined) =>
    v == null ? "n/a" : v ? "YES" : "NO";
  const mod = (v: boolean | undefined) => (v ? "YES" : "NO");

  const listFiles = (files: string[] | undefined, fallbackLabel: string) => {
    const f = files || [];
    if (!f.length) return [`- (none — ${fallbackLabel})`];
    return f.map((x) => `- \`${x}\``);
  };

  const allFiles = input.filesChanged || [];
  const hasBuckets =
    (buckets.sourceImplementation && buckets.sourceImplementation.length) ||
    (buckets.durableStateAudit && buckets.durableStateAudit.length) ||
    (buckets.artifactOnly && buckets.artifactOnly.length);

  const openaiUsed = Boolean(
    oa.reviewId || oa.decision || oa.finalDecision || oa.provider,
  );

  const lines: string[] = [
    "# Rick Run Handoff",
    "",
    "## Run Identity",
    `- date/time: ${at}`,
    `- runId: \`${input.runId}\``,
    `- stageId: \`${input.stageId}\``,
    `- stage title: ${input.stageTitle}`,
    `- branch: \`${input.branch}\``,
    `- base commit: \`${input.baseCommit || "n/a"}\``,
    `- final/head commit: \`${input.finalCommit || "n/a"}\``,
    `- PR number: ${
      input.prNumber != null
        ? `#${input.prNumber}${input.prUrl ? ` (${input.prUrl})` : ""}`
        : "n/a"
    }`,
    `- controller lifecycle: ${input.controllerLifecycle || input.currentState || "n/a"}`,
    "",
    "## What Michael/Rick Asked For",
    input.askedToDo.trim(),
    "",
    "## What Rick Actually Did",
    input.actuallyDid.trim(),
    "",
    "## Current Result",
    `**${input.currentResult}**`,
    "",
    "## Files Changed",
  ];

  if (hasBuckets) {
    lines.push(
      "### Source / implementation changes",
      ...listFiles(buckets.sourceImplementation, "no source changes"),
      "",
      "### Durable state / audit changes",
      ...listFiles(buckets.durableStateAudit, "no durable-state changes"),
      "",
      "### Artifact-only files",
      ...listFiles(buckets.artifactOnly, "no artifact-only files"),
    );
  } else {
    lines.push(
      ...(allFiles.length
        ? allFiles.map((f) => `- \`${f}\``)
        : ["- (none listed)"]),
      "",
      "_Note: file buckets not supplied — listed as undifferentiated changed paths._",
    );
  }

  lines.push(
    "",
    "## Tests / Validation",
    ...((input.tests || []).length
      ? (input.tests as RunAuditTestResult[]).map(
          (t) =>
            `- \`${t.name}\`: **${t.result}**${t.detail ? ` — ${t.detail}` : ""}`,
        )
      : ["- (none recorded)"]),
    "",
    "## OpenAI Development Supervisor",
  );

  if (openaiUsed) {
    lines.push(
      `- decision: **${oa.decision || oa.finalDecision || "n/a"}**`,
      `- reviewId: \`${oa.reviewId || "n/a"}\``,
      `- provider: \`${oa.provider || "n/a"}\``,
      `- model: \`${oa.model || "n/a"}\``,
      `- reviewed diff hash: \`${input.reviewedDiffHash || "n/a"}\``,
      `- final diff hash: \`${input.finalDiffHash || "n/a"}\``,
      `- hash match: **${hashMatch}**`,
      "",
      "### Issues",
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
    );
  } else {
    lines.push(
      input.whyOpenAiNotUsed?.trim() ||
        "Not used — this run did not submit a LIVE OpenAI Development Supervisor review (registration/review-packet/closeout/reporting-only or not required).",
    );
  }

  lines.push(
    "",
    "## Merge State",
    `- PR status: ${merge.prStatus || "n/a"}`,
    `- auto-merge eligible: **${yn(input.autoMergeEligible)}**`,
    `- blockers: ${
      (input.mergeBlockers || []).length
        ? (input.mergeBlockers || []).join("; ")
        : "n/a"
    }`,
    `- human merge required: **${yn(
      input.humanMergeRequired ??
        (merge.mergeDecision
          ? /HUMAN|PENDING|BLOCK/i.test(String(merge.mergeDecision))
          : null),
    )}**`,
    `- merge commit: \`${merge.mergeCommit || "n/a"}\``,
    `- post-merge verification: **${merge.postMergeVerification || "n/a"}**`,
    "",
    "## Security / Authority",
    `- BUSINESS_OPERATIONS_GATE = **${bogClosed ? "CLOSED" : "OPEN"}**`,
    `- AUTHORITY_EXPANSION = **${authorityExpansion ? "YES" : "NO"}**`,
    "",
    "Modified in this run's source? (referenced/tested ≠ modified)",
    `- standing authority: **${mod(input.standingAuthorityModified)}**`,
    `- approval policy: **${mod(sec.approvalAuthorityPolicy)}**`,
    `- merge policy: **${mod(input.mergePolicyModified)}**`,
    `- security/cyber policy: **${mod(sec.securityPolicy)}**`,
    `- credentials/secrets authority: **${mod(sec.credentialsSecrets)}**`,
    `- money/spending authority: **${mod(sec.money)}**`,
    `- publishing authority: **${mod(sec.publishing)}**`,
    `- deployment/infrastructure authority: **${mod(sec.infrastructure)}**`,
    `- customer-data/tenant boundaries: **${mod(input.customerTenantBoundaryModified)}**`,
    `- Charter L3/L4: **${mod(input.charterL3L4Modified)}**`,
    `- identity-boundary policy: **${mod(input.identityBoundaryPolicyModified)}**`,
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
    "## Durable State",
    `- current stage status: **${durable.stageStatus || "n/a"}**`,
    `- controller status: ${input.controllerLifecycle || "n/a"}`,
    `- checkpoint: ${durable.checkpointStatus || "n/a"}`,
    `- next canonical stage: \`${input.nextCanonicalStage || "n/a"}\``,
    `- next classification: ${input.nextClassification || "n/a"}`,
    `- hourly polling status: **${input.hourlyPollingStatus || "OFF"}**`,
    `- audit/receipt status: ${durable.auditReceiptStatus || "n/a"}`,
    "",
    "## Problems / Warnings",
    ...((input.problemsWarnings || []).length
      ? (input.problemsWarnings || []).map((x) => `- ${x}`)
      : ["- none"]),
    "",
    "## Human Attention",
    `HUMAN ATTENTION REQUIRED: **${input.humanAttentionRequired ? "YES" : "NO"}**`,
    input.humanAttentionRequired
      ? input.humanAttentionDetail?.trim() ||
          "Michael must intervene before continuous development can safely continue."
      : "No human intervention required for continuation under current policy.",
    "",
    "## Exact Next Action",
    input.nextAction.trim(),
    "",
    ...((input.extraNotes || []).length
      ? ["## Extra notes", ...(input.extraNotes || []).map((x) => `- ${x}`), ""]
      : []),
  );

  return lines.join("\n");
}

export function formatHandoffEndBanner(opts: {
  handoffPath: string;
  humanAttentionRequired: boolean;
  stageId: string;
  stageStatus: string;
  nextAction: string;
}): string {
  return [
    `HANDOFF FILE: ${opts.handoffPath}`,
    `HUMAN ATTENTION REQUIRED: ${opts.humanAttentionRequired ? "YES" : "NO"}`,
    `CURRENT STAGE: ${opts.stageId}/${opts.stageStatus}`,
    `NEXT ACTION: ${opts.nextAction}`,
  ].join("\n");
}

/**
 * Write unique immutable RICK_HANDOFF__*.md plus a machine pointer JSON.
 * Does not write into the git working tree by default.
 */
export async function writeRickRunHandoff(
  input: RickRunHandoffInput,
  opts?: { artifactPath?: string; alsoWriteLatestPointer?: boolean },
): Promise<WriteHandoffResult> {
  const artifactPath =
    opts?.artifactPath ||
    buildHandoffArtifactPath({
      stageId: input.stageId,
      runId: input.runId,
      timestamp: input.dateTime,
    });
  const markdown = formatRickRunHandoffMarkdown(input);
  await fs.mkdir(path.dirname(artifactPath), { recursive: true });
  await fs.writeFile(artifactPath, markdown, "utf8");

  const pointerPath = LATEST_HANDOFF_POINTER_PATH;
  if (opts?.alsoWriteLatestPointer !== false) {
    await fs.writeFile(
      pointerPath,
      JSON.stringify(
        {
          handoffPath: artifactPath,
          runId: input.runId,
          stageId: input.stageId,
          currentResult: input.currentResult,
          humanAttentionRequired: input.humanAttentionRequired,
          writtenAt: input.dateTime || new Date().toISOString(),
          note: "Machine pointer only — Michael should open the unique handoffPath .md",
        },
        null,
        2,
      ) + "\n",
      "utf8",
    );
  }

  const banner = formatHandoffEndBanner({
    handoffPath: artifactPath,
    humanAttentionRequired: input.humanAttentionRequired,
    stageId: input.stageId,
    stageStatus:
      input.durableState?.stageStatus || input.currentResult || "unknown",
    nextAction: input.nextAction,
  });

  return {
    path: artifactPath,
    pointerPath,
    markdown,
    humanAttentionRequired: input.humanAttentionRequired,
    banner,
  };
}
