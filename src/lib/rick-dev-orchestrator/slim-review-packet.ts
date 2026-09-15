/**
 * Slim OpenAI review packet — only necessary context, no repo dumps.
 */
export type SlimReviewPacket = {
  stageId: string;
  stageGoal: string;
  changedFiles: string[];
  sourceDiffHash: string | null;
  /** Truncated unified diff or summary lines — never whole-repo. */
  diffSummary: string[];
  smokeResults: Array<{ command: string; result: string }>;
  auditResults: Array<{ command: string; result: string }>;
  securityImplications: string[];
  authorityImplications: string[];
  unresolvedWarnings: string[];
  usageEfficiency: {
    mode: "RESUME" | "NEW_RUN";
    repairAttempts: number;
    priorEvidenceReused: boolean;
    tiersRun: string[];
  };
};

const MAX_DIFF_LINES = 80;
const MAX_FILES = 40;

export function buildSlimReviewPacket(input: {
  stageId: string;
  stageGoal: string;
  changedFiles: string[];
  sourceDiffHash?: string | null;
  diffLines?: string[];
  smokeResults?: Array<{ command: string; result: string }>;
  auditResults?: Array<{ command: string; result: string }>;
  securityImplications?: string[];
  authorityImplications?: string[];
  unresolvedWarnings?: string[];
  usage?: {
    mode?: "RESUME" | "NEW_RUN";
    repairAttempts?: number;
    priorEvidenceReused?: boolean;
    tiersRun?: string[];
  };
}): SlimReviewPacket {
  const files = [...new Set(input.changedFiles)].slice(0, MAX_FILES);
  const diffSummary = (input.diffLines || [])
    .filter((l) => l.trim().length > 0)
    .slice(0, MAX_DIFF_LINES);

  return {
    stageId: input.stageId,
    stageGoal: input.stageGoal.slice(0, 500),
    changedFiles: files,
    sourceDiffHash: input.sourceDiffHash || null,
    diffSummary,
    smokeResults: input.smokeResults || [],
    auditResults: input.auditResults || [],
    securityImplications: input.securityImplications || [
      "No live platform writes",
      "No money/spend gate cleared",
    ],
    authorityImplications: input.authorityImplications || [
      "BUSINESS_OPERATIONS_GATE unchanged",
      "Approval semantics unchanged",
    ],
    unresolvedWarnings: input.unresolvedWarnings || [],
    usageEfficiency: {
      mode: input.usage?.mode || "NEW_RUN",
      repairAttempts: input.usage?.repairAttempts || 0,
      priorEvidenceReused: Boolean(input.usage?.priorEvidenceReused),
      tiersRun: input.usage?.tiersRun || [],
    },
  };
}

export function estimateReviewPacketBytes(packet: SlimReviewPacket): number {
  return Buffer.byteLength(JSON.stringify(packet), "utf8");
}
