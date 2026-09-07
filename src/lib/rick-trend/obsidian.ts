/**
 * Obsidian projection for TrendProfiles — rebuildable from canonical JSON.
 */
import type { TrendProfile } from "./types";
import { formatTrendProfile } from "./profile";

export function trendNoteRelPath(profile: TrendProfile): string {
  const slug = profile.topicName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  return `RICK/Research/Trends/${slug || profile.topicId}.md`;
}

export function projectTrendProfile(profile: TrendProfile): {
  relPath: string;
  content: string;
} {
  const relPath = trendNoteRelPath(profile);
  const content = [
    `# Trend: ${profile.topicName}`,
    "",
    `- **Direction:** ${profile.direction}`,
    `- **Momentum:** ${profile.momentum}`,
    `- **Confidence:** ${profile.confidence}`,
    `- **Readiness:** ${profile.readiness}`,
    `- **Period:** ${profile.period.label}`,
    `- **Analysis kind:** ${profile.analysisKind}`,
    `- **Mode:** ${profile.mode}${profile.mode === "fixture" ? " (NOT current market)" : ""}`,
    `- **Last updated:** ${profile.updatedAt}`,
    `- **ResearchRuns:** ${profile.researchRunIds.join(", ") || "none"}`,
    "",
    "## Summary",
    "```",
    formatTrendProfile(profile),
    "```",
    "",
    "## Supporting evidence IDs",
    ...profile.supportingEvidenceIds.map((id) => `- ${id}`),
    "",
    "## Limitations",
    ...profile.limitations.map((l) => `- ${l}`),
    "",
    "## What would invalidate",
    ...profile.whatWouldInvalidate.map((w) => `- ${w}`),
    "",
    "_Projection rebuildable from `.hermes/memory/trends/`. No secrets._",
    "",
  ].join("\n");
  return { relPath, content };
}

/** Rebuild all projections from loaded profiles. */
export function rebuildTrendProjections(profiles: TrendProfile[]): Array<{
  relPath: string;
  content: string;
}> {
  return profiles.map(projectTrendProfile);
}
