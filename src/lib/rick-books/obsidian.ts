/**
 * Obsidian projection for Books Stage 1 — projection only.
 * Manual vault edits must not corrupt canonical .hermes/memory/books store.
 */
import type { BookConcept, BookMarketRun, SelectedBookConcept } from "./contracts";

export function projectMarketRunNote(run: BookMarketRun): {
  relPath: string;
  content: string;
} {
  const content = [
    `# Book Market Run — ${run.id}`,
    "",
    `> Canonical: \`.hermes/memory/books/\` — do not treat vault edits as source of truth.`,
    "",
    `- Type: ${run.runType}`,
    `- Intent: ${run.intent}`,
    `- Mode: ${run.mode}`,
    `- Freshness: ${run.freshness}`,
    `- Seed: ${run.seedIdea || "(none)"}`,
    "",
    "## Safety",
    `- Manuscript: ${run.safety.manuscriptDrafting}`,
    `- Publishing: ${run.safety.autonomousPublishing}`,
    `- KDP: ${run.safety.kdpRetailerActions}`,
    "",
    "## Insufficient evidence",
    ...run.insufficientEvidence.map((x) => `- ${x}`),
    "",
    "## Conflicts",
    ...(run.conflicts.length ? run.conflicts.map((c) => `- ${c}`) : ["- none"]),
    "",
    "## Notes",
    ...run.notes.map((n) => `- ${n}`),
  ].join("\n");
  return {
    relPath: `RICK/Books/Market Research/${run.id}.md`,
    content,
  };
}

export function projectConceptNote(concept: BookConcept): {
  relPath: string;
  content: string;
} {
  const content = [
    `# ${concept.workingTitle} (WORKING_TITLE)`,
    "",
    `> Canonical concept \`${concept.id}\` v${concept.version}`,
    "",
    `- Status: ${concept.status}`,
    `- Type: ${concept.bookType} / ${concept.genre}`,
    `- Overall: ${concept.score.overall}`,
    `- Demand: ${concept.score.demand} · Competition: ${concept.score.competition}`,
    `- Differentiation: ${concept.score.differentiation}`,
    `- Originality: ${concept.originality}`,
    `- Title collision: ${concept.titleCollision}`,
    "",
    "## Hook",
    concept.oneSentenceHook,
    "",
    "## Pitch",
    concept.shortPitch,
    "",
    "## Unknowns",
    ...concept.unknowns.map((u) => `- ${u}`),
    "",
    "## Risks",
    ...concept.primaryRisks.map((r) => `- ${r}`),
    "",
    "MANUSCRIPT DRAFTING: DISABLED (Stage 1)",
  ].join("\n");
  return {
    relPath: `RICK/Books/Concepts/${concept.id}_v${concept.version}.md`,
    content,
  };
}

export function projectSelectedNote(selected: SelectedBookConcept): {
  relPath: string;
  content: string;
} {
  const content = [
    `# Selected Concept — ${selected.conceptId}`,
    "",
    `- Status: ${selected.status}`,
    `- Version: ${selected.selectedVersion}`,
    `- Genre: ${selected.genre}`,
    `- Hook: ${selected.hook}`,
    `- Handoff: ${selected.handoff.nextStage}`,
    `- Manuscript: ${selected.handoff.manuscript}`,
    "",
    "## Risks",
    ...selected.risks.map((r) => `- ${r}`),
    "",
    "## Unknowns",
    ...selected.unknowns.map((u) => `- ${u}`),
  ].join("\n");
  return {
    relPath: `RICK/Books/Selected/${selected.conceptId}.md`,
    content,
  };
}
