/**
 * Major-stage audit writer — JSON + Markdown under .hermes/development/audits/<stageId>/.
 * Idempotent: same stageId+mergeCommit+reviewId does not duplicate.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import {
  summarizeUsageForAudit,
  type UsageAuditSummary,
} from "@/lib/rick-dev-orchestrator/usage-efficiency";
import { rickRepoRoot } from "../rick-repo-root";

export const AUDITS_ROOT = path.join(
  rickRepoRoot(),
  ".hermes",
  "development",
  "audits",
);

export type MajorStageAudit = {
  schemaVersion: 1;
  auditId: string;
  stageId: string;
  title: string;
  startedAt: string | null;
  completedAt: string;
  sourceBaseline: string | null;
  pr: number | string | null;
  mergeCommit: string | null;
  changedFiles: string[];
  testResults: Record<string, string>;
  openAIReviewIds: string[];
  revisionCycles: Array<{
    cycle: number;
    decision: string;
    reviewId: string;
    diffHash: string;
  }>;
  issuesFound: string[];
  repairsMade: string[];
  reviewedDiffHash: string | null;
  finalDiffHash: string | null;
  securityImpact: string[];
  authorityImpact: string[];
  knownLimitations: string[];
  receipts: string[];
  usageTelemetry: Record<string, number | string | boolean | null>;
  usageSummary?: UsageAuditSummary;
  finalPassEvidence: string[];
  nextStageId: string | null;
  nextStageOutcome: string | null;
};

function auditIdFor(opts: {
  stageId: string;
  mergeCommit: string | null;
  reviewId: string | null;
}): string {
  return createHash("sha256")
    .update(
      [opts.stageId, opts.mergeCommit || "", opts.reviewId || ""].join("|"),
    )
    .digest("hex")
    .slice(0, 16);
}

export function auditDir(stageId: string): string {
  const safe = stageId.replace(/[^a-zA-Z0-9._-]+/g, "_");
  return path.join(AUDITS_ROOT, safe);
}

export async function loadMajorStageAudit(
  stageId: string,
): Promise<MajorStageAudit | null> {
  try {
    const raw = await fs.readFile(
      path.join(auditDir(stageId), "AUDIT.json"),
      "utf8",
    );
    return JSON.parse(raw) as MajorStageAudit;
  } catch {
    return null;
  }
}

export function formatAuditMarkdown(a: MajorStageAudit): string {
  return [
    `# Major-stage audit — ${a.title}`,
    "",
    `- stageId: \`${a.stageId}\``,
    `- auditId: \`${a.auditId}\``,
    `- completedAt: ${a.completedAt}`,
    `- PR: ${a.pr ?? "n/a"}`,
    `- mergeCommit: \`${a.mergeCommit ?? "n/a"}\``,
    `- OpenAI reviews: ${(a.openAIReviewIds || []).map((x) => `\`${x}\``).join(", ") || "none"}`,
    `- reviewedDiffHash: \`${a.reviewedDiffHash ?? "n/a"}\``,
    `- finalDiffHash: \`${a.finalDiffHash ?? "n/a"}\``,
    `- nextStage: ${a.nextStageId ?? a.nextStageOutcome ?? "n/a"}`,
    "",
    "## Tests",
    ...Object.entries(a.testResults || {}).map(([k, v]) => `- ${k}: **${v}**`),
    "",
    "## Revision cycles",
    ...(a.revisionCycles || []).map(
      (c) =>
        `- cycle ${c.cycle}: ${c.decision} \`${c.reviewId}\` hash \`${c.diffHash.slice(0, 16)}\``,
    ),
    "",
    "## Issues found",
    ...(a.issuesFound || []).map((x) => `- ${x}`),
    "",
    "## Repairs",
    ...(a.repairsMade || []).map((x) => `- ${x}`),
    "",
    "## Security impact",
    ...(a.securityImpact || []).map((x) => `- ${x}`),
    "",
    "## Authority impact",
    ...(a.authorityImpact || []).map((x) => `- ${x}`),
    "",
    "## Known limitations",
    ...(a.knownLimitations || []).map((x) => `- ${x}`),
    "",
    "## Usage summary",
    ...Object.entries(a.usageSummary || summarizeUsageForAudit(a.usageTelemetry))
      .map(([key, value]) => `- ${key}: ${value}`),
    "",
    "## Final PASS evidence",
    ...(a.finalPassEvidence || []).map((x) => `- ${x}`),
    "",
  ].join("\n");
}

/**
 * Persist major-stage audit. Returns created=false when identical audit exists.
 */
export async function writeMajorStageAudit(
  input: Omit<MajorStageAudit, "schemaVersion" | "auditId"> & {
    auditId?: string;
  },
): Promise<{ audit: MajorStageAudit; created: boolean; paths: string[] }> {
  const id =
    input.auditId ||
    auditIdFor({
      stageId: input.stageId,
      mergeCommit: input.mergeCommit,
      reviewId: input.openAIReviewIds?.[0] || null,
    });
  const audit: MajorStageAudit = {
    schemaVersion: 1,
    auditId: id,
    ...input,
    usageSummary:
      input.usageSummary || summarizeUsageForAudit(input.usageTelemetry),
  };
  const dir = auditDir(audit.stageId);
  await fs.mkdir(dir, { recursive: true });
  const jsonPath = path.join(dir, "AUDIT.json");
  const mdPath = path.join(dir, "AUDIT.md");
  const existing = await loadMajorStageAudit(audit.stageId);
  if (
    existing &&
    existing.auditId === audit.auditId &&
    existing.mergeCommit === audit.mergeCommit &&
    existing.finalDiffHash === audit.finalDiffHash
  ) {
    return { audit: existing, created: false, paths: [jsonPath, mdPath] };
  }
  await writeAtomicJson(jsonPath, audit);
  await fs.writeFile(mdPath, formatAuditMarkdown(audit), "utf8");
  return { audit, created: true, paths: [jsonPath, mdPath] };
}

export async function listMajorStageAudits(): Promise<
  Array<{ stageId: string; auditId: string; completedAt: string; title: string }>
> {
  let dirs: string[] = [];
  try {
    dirs = await fs.readdir(AUDITS_ROOT);
  } catch {
    return [];
  }
  const out: Array<{
    stageId: string;
    auditId: string;
    completedAt: string;
    title: string;
  }> = [];
  for (const d of dirs) {
    const a = await loadMajorStageAudit(d);
    if (a) {
      out.push({
        stageId: a.stageId,
        auditId: a.auditId,
        completedAt: a.completedAt,
        title: a.title,
      });
    }
  }
  return out.sort((x, y) => y.completedAt.localeCompare(x.completedAt));
}
