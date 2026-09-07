/**
 * Obsidian projection for feedback summaries.
 */
import type { OpportunityFeedbackProfile } from "./types";
import { proposeVaultWrite, applyVaultWrite } from "@/lib/rick-core/obsidian";

export function feedbackNoteRelPath(opportunityId: string): string {
  return `RICK/Feedback/${opportunityId}.md`;
}

export function formatFeedbackNote(profile: OpportunityFeedbackProfile): string {
  return [
    `# Feedback — ${profile.opportunityTitle ?? profile.opportunityId}`,
    "",
    `- Current confidence: ${profile.currentConfidence}`,
    `- Validation status: ${profile.validationStatus}`,
    `- Latest action: ${profile.latestAction}`,
    `- Updated: ${profile.updatedAt}`,
    "",
    "## Latest",
    profile.validationResultSummary ?? "(no trend/validation note)",
    "",
    "## Lessons",
    ...(profile.lessons.length
      ? profile.lessons.map((l) => `- ${l}`)
      : ["- (none)"]),
    "",
    "## Kill criteria",
    ...(profile.killCriteria.length
      ? profile.killCriteria.map((k) => `- ${k}`)
      : ["- (none)"]),
    "",
    "## Revisit criteria",
    ...(profile.revisitCriteria.length
      ? profile.revisitCriteria.map((k) => `- ${k}`)
      : ["- (none)"]),
    "",
    "## Confidence history",
    ...(profile.confidenceHistory.length
      ? profile.confidenceHistory.map(
          (c) =>
            `- ${c.at}: ${c.oldConfidence} → ${c.newConfidence} (${c.change}) — ${c.reason}`,
        )
      : ["- (none)"]),
    "",
    "REAL MONEY ACTIONS: DISABLED",
    "AUTONOMOUS PUBLISHING: DISABLED",
    "",
    "_Canonical state: `.hermes/memory/feedback/`_",
  ].join("\n");
}

export async function projectFeedbackProfile(
  profile: OpportunityFeedbackProfile,
): Promise<{ relPath: string; content: string }> {
  const relPath = feedbackNoteRelPath(profile.opportunityId);
  const content = formatFeedbackNote(profile);
  const proposed = proposeVaultWrite({
    relPath,
    content,
    mode: "overwrite",
  });
  await applyVaultWrite(proposed, { approved: true });
  return { relPath, content };
}
