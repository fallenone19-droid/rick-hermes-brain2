/**
 * Stage 5 Obsidian projections — editorial notes under RICK/Books/Editorial/
 * Projection only; Stage 5 store is canonical for edit proposals/runs.
 */
import type { EditorialRun, EditProposal } from "./stage5-contracts";

export function projectEditorialReport(run: EditorialRun, proposals: EditProposal[]): {
  relPath: string;
  content: string;
} {
  const byLifecycle: Record<string, number> = {};
  for (const p of proposals) {
    byLifecycle[p.lifecycle] = (byLifecycle[p.lifecycle] || 0) + 1;
  }
  return {
    relPath: `RICK/Books/Editorial/${run.bibleId}/run_${run.id}.md`,
    content: [
      "---",
      `bibleId: ${run.bibleId}`,
      `editorialRunId: ${run.id}`,
      `status: ${run.status}`,
      "canonical: false",
      "note: EDITORIAL CHANGES != CANON AUTOMATICALLY — Obsidian is projection only",
      "---",
      "",
      `# Editorial Run ${run.id}`,
      "",
      `Status: **${run.status}**`,
      `Manuscript version: ${run.manuscriptVersion} · Bible version: ${run.bibleVersion}`,
      `Accepted: ${run.acceptedCount} · Rejected: ${run.rejectedCount} · Open issues: ${run.openIssueCount}`,
      "",
      "## Proposals",
      ...Object.entries(byLifecycle).map(([k, v]) => `- ${k}: ${v}`),
      "",
      "## Flow",
      "DRAFT -> EDIT PROPOSAL -> VERIFY -> ACCEPT -> CANON UPDATE",
      "No editor may silently change canonical facts. No self-approve.",
      "",
      "_Projection only. Stage 5 editorial store is authoritative until ACCEPTED._",
      "",
      "AUTONOMOUS PUBLISHING: DISABLED",
      "KDP: DISABLED",
    ].join("\n"),
  };
}

export function projectChapterEditorialNote(opts: {
  bibleId: string;
  chapterNumber: number;
  proposals: EditProposal[];
}): { relPath: string; content: string } {
  return {
    relPath: `RICK/Books/Editorial/${opts.bibleId}/chapter_${opts.chapterNumber}.md`,
    content: [
      "---",
      `bibleId: ${opts.bibleId}`,
      `chapterNumber: ${opts.chapterNumber}`,
      "canonical: false",
      "note: EDITORIAL CHANGES != CANON AUTOMATICALLY",
      "---",
      "",
      `# Chapter ${opts.chapterNumber} — Editorial Notes`,
      "",
      ...opts.proposals.map(
        (p) =>
          `- [${p.lifecycle}] ${p.type} — ${p.reason} (proposal ${p.id})`,
      ),
      "",
      "_DRAFT/EDIT != CANON until ACCEPTED_",
      "",
      "AUTONOMOUS PUBLISHING: DISABLED",
      "KDP: DISABLED",
    ].join("\n"),
  };
}
