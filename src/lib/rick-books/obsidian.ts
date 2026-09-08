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

export function projectInterviewNote(interview: {
  id: string;
  bookConceptId: string;
  status: string;
  version: number;
  remainingUnknowns: string[];
  decisions: Array<{ decision: string; authority: string }>;
  questionsAsked: Array<{ area: string; question: string }>;
}): { relPath: string; content: string } {
  const content = [
    `# Author Interview — ${interview.id}`,
    "",
    `> Canonical: \`.hermes/memory/books/interviews/\``,
    "",
    `- Concept: ${interview.bookConceptId}`,
    `- Status: ${interview.status}`,
    `- Version: ${interview.version}`,
    "",
    "## Decisions",
    ...(interview.decisions.length
      ? interview.decisions.map((d) => `- ${d.decision} (${d.authority})`)
      : ["- none"]),
    "",
    "## Remaining unknowns",
    ...interview.remainingUnknowns.map((u) => `- ${u}`),
  ].join("\n");
  return {
    relPath: `RICK/Books/Interviews/${interview.id}.md`,
    content,
  };
}

export function projectBlueprintNote(bp: {
  id: string;
  version: number;
  status: string;
  workingTitle: string;
  bookType: string;
  genre: string;
  targetWordMin: number;
  targetWordMax: number;
  pov: string;
  structure: { kind: string };
  chapters: unknown[];
  verification?: { status: string; redTeam: unknown[] };
  commercialAlignment: string;
}): { relPath: string; content: string } {
  const content = [
    `# Blueprint — ${bp.workingTitle}`,
    "",
    `> Canonical: \`.hermes/memory/books/blueprints/\` — vault edits are not source of truth.`,
    "",
    `- Id: ${bp.id} v${bp.version}`,
    `- Status: ${bp.status}`,
    `- Type: ${bp.bookType}/${bp.genre}`,
    `- Words: ${bp.targetWordMin}–${bp.targetWordMax}`,
    `- POV: ${bp.pov}`,
    `- Structure: ${bp.structure.kind}`,
    `- Chapters: ${bp.chapters.length}`,
    `- Alignment: ${bp.commercialAlignment}`,
    `- Verification: ${bp.verification?.status || "n/a"}`,
    `- Red-team findings: ${bp.verification?.redTeam.length || 0}`,
    "",
    "MANUSCRIPT DRAFTING: DISABLED",
    "CHAPTER DRAFTING: DISABLED",
  ].join("\n");
  return {
    relPath: `RICK/Books/Blueprints/${bp.id}_v${bp.version}.md`,
    content,
  };
}

export function projectBibleNote(bible: {
  id: string;
  version: number;
  status: string;
  workingTitle: string;
  continuityScore: string;
  characters: unknown[];
  threads: unknown[];
  issues: Array<{ issueStatus: string; severity: string; title: string }>;
  openQuestions: unknown[];
  verification?: { verificationStatus: string };
}): { relPath: string; content: string } {
  const openIssues = bible.issues.filter((i) => i.issueStatus === "OPEN");
  const content = [
    `# Book Bible — ${bible.workingTitle}`,
    "",
    `> Canonical: \`.hermes/memory/books/bibles/\` — vault edits are not source of truth.`,
    "",
    `- Id: ${bible.id} v${bible.version}`,
    `- Status: ${bible.status}`,
    `- Continuity: ${bible.continuityScore}`,
    `- Characters: ${bible.characters.length}`,
    `- Threads: ${bible.threads.length}`,
    `- Open questions: ${bible.openQuestions.length}`,
    `- Verification: ${bible.verification?.verificationStatus || "n/a"}`,
    "",
    "## Open issues",
    ...(openIssues.length
      ? openIssues
          .slice(0, 20)
          .map((i) => `- [${i.severity}] ${i.title}`)
      : ["- none"]),
    "",
    "CHAPTER DRAFTING: DISABLED",
    "SCENE DRAFTING: DISABLED",
  ].join("\n");
  return {
    relPath: `RICK/Books/Bibles/${bible.id}_v${bible.version}.md`,
    content,
  };
}

export function projectContinuityNote(bible: {
  id: string;
  continuityScore: string;
  issues: Array<{ severity: string; title: string; issueStatus: string }>;
}): { relPath: string; content: string } {
  return {
    relPath: `RICK/Books/Continuity/${bible.id}.md`,
    content: [
      `# Continuity — ${bible.id}`,
      "",
      `> Canonical store wins over this projection.`,
      "",
      `- Score: ${bible.continuityScore}`,
      "",
      "## Issues",
      ...bible.issues
        .filter((i) => i.issueStatus === "OPEN")
        .map((i) => `- [${i.severity}] ${i.title}`),
    ].join("\n"),
  };
}

export function projectTimelineNote(bible: {
  id: string;
  timeline: Array<{ event: string; when: unknown }>;
}): { relPath: string; content: string } {
  return {
    relPath: `RICK/Books/Timelines/${bible.id}.md`,
    content: [
      `# Timeline — ${bible.id}`,
      "",
      ...bible.timeline.map(
        (t) => `- ${t.event} — ${JSON.stringify(t.when)}`,
      ),
    ].join("\n"),
  };
}

export function projectThreadsNote(bible: {
  id: string;
  threads: Array<{ threadId: string; threadStatus: string; description: string }>;
}): { relPath: string; content: string } {
  return {
    relPath: `RICK/Books/Threads/${bible.id}.md`,
    content: [
      `# Threads — ${bible.id}`,
      "",
      ...bible.threads.map(
        (t) => `- [${t.threadStatus}] ${t.threadId}: ${t.description}`,
      ),
    ].join("\n"),
  };
}
