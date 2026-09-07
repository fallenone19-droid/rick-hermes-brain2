/**
 * Obsidian projection for Scout runs — rebuildable from canonical state.
 */
import type { ScoutRun } from "./types";
import { proposeVaultWrite, applyVaultWrite } from "@/lib/rick-core/obsidian";

export function scoutRunNoteRelPath(run: ScoutRun): string {
  return `RICK/Opportunities/Scout Runs/${run.id}.md`;
}

export function formatScoutRunNote(run: ScoutRun): string {
  return [
    `# Scout Run ${run.id}`,
    "",
    `- Started: ${run.startedAt}`,
    `- Completed: ${run.completedAt ?? "—"}`,
    `- Trigger: ${run.trigger}`,
    `- Mode: ${run.mode}`,
    `- Status: ${run.status}`,
    `- Candidates found: ${run.candidatesFound}`,
    `- Rejected: ${run.candidatesRejected}`,
    `- Promoted: ${run.candidatesPromoted}`,
    `- Searches used: ${run.usage.searchesUsed}`,
    "",
    "## Top opportunities",
    ...(run.topOpportunities.length
      ? run.topOpportunities.map(
          (t) =>
            `- ${t.title} (${t.novelty}, score=${t.rankScore ?? "?"}, ${t.scoreBasis})`,
        )
      : ["- (none)"]),
    "",
    "## Rejected",
    ...(run.rejected.length
      ? run.rejected.map((r) => `- ${r.title}: ${r.reason}`)
      : ["- (none)"]),
    "",
    "## Warnings",
    ...(run.warnings.length ? run.warnings.map((w) => `- ${w}`) : ["- (none)"]),
    "",
    "## Summary",
    run.summary ?? "",
    "",
    "REAL MONEY ACTIONS: DISABLED",
    "AUTONOMOUS PUBLISHING: DISABLED",
    "",
    "_Canonical state: `.hermes/memory/scout-runs/` — this note is a projection._",
  ].join("\n");
}

export async function projectScoutRun(run: ScoutRun): Promise<{
  relPath: string;
  content: string;
}> {
  const relPath = scoutRunNoteRelPath(run);
  const content = formatScoutRunNote(run);
  const proposed = proposeVaultWrite({
    relPath,
    content,
    mode: "overwrite",
  });
  await applyVaultWrite(proposed, { approved: true });
  return { relPath, content };
}

export function rebuildScoutProjections(runs: ScoutRun[]): Array<{
  relPath: string;
  content: string;
}> {
  return runs.map((r) => ({
    relPath: scoutRunNoteRelPath(r),
    content: formatScoutRunNote(r),
  }));
}
