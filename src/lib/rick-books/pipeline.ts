import type { BookProject } from "@/lib/rick-books/legacy-types";
import {
  answerDiscovery,
  formatDiscoveryStatus,
  nextDiscoveryQuestion,
} from "@/lib/rick-books/discovery";
import {
  formatConcepts,
  runBookMarket,
  scoreBookOpportunities,
} from "@/lib/rick-books/opportunity";
import {
  challengeBookIdea,
} from "@/lib/rick-books/legacy-blueprint";
import {
  createBookProject,
  listBookProjects,
  requireBookProject,
  saveBookProject,
} from "@/lib/rick-books/store";
import {
  compareBookConcepts,
  decideConcept,
  refineConcept,
} from "@/lib/rick-books/concept-engine";
import { inferBookIntent, runBookMarketResearch } from "@/lib/rick-books/market-research";
import { getBooksDashboard } from "@/lib/rick-books/read-model";
import { listConcepts, getSelected } from "@/lib/rick-books/persistence";
import {
  projectConceptNote,
  projectMarketRunNote,
  projectSelectedNote,
} from "@/lib/rick-books/obsidian";
import { stage1DisabledMessage } from "@/lib/rick-books/verification";
import type { MichaelBookPreferences } from "@/lib/rick-books/contracts";
import {
  answerAuthorInterview,
  startAuthorInterview,
} from "@/lib/rick-books/author-interview";
import { brainstormOptions } from "@/lib/rick-books/brainstorm";
import {
  approveBlueprint,
  generateBlueprint,
  refineBlueprint,
} from "@/lib/rick-books/blueprint";
import { verifyBlueprint } from "@/lib/rick-books/blueprint-verification";
import {
  getBlueprint,
  listBlueprints,
  listInterviews,
} from "@/lib/rick-books/blueprint-persistence";
import {
  projectBlueprintNote,
  projectInterviewNote,
} from "@/lib/rick-books/obsidian";

export type BookPipelineResult = {
  project: BookProject;
  text: string;
  vaultNote?: { relPath: string; content: string };
};

export async function bookDiscoverStart(opts: {
  seedIdea: string;
  lane?: string;
}): Promise<BookPipelineResult> {
  const project = await saveBookProject(
    createBookProject({ seedIdea: opts.seedIdea, lane: opts.lane }),
  );
  return { project, text: formatDiscoveryStatus(project) };
}

export async function bookDiscoverAnswer(opts: {
  projectId: string;
  questionId: string;
  answer: string;
}): Promise<BookPipelineResult> {
  let project = await requireBookProject(opts.projectId);
  project = await saveBookProject(
    answerDiscovery(project, opts.questionId, opts.answer),
  );
  return { project, text: formatDiscoveryStatus(project) };
}

export async function bookMarket(opts: {
  projectId: string;
  mode?: "fixture" | "live" | "mixed";
  manualNotes?: string;
}): Promise<BookPipelineResult> {
  let project = await requireBookProject(opts.projectId);
  project = await saveBookProject(
    await runBookMarket(project, {
      mode: opts.mode,
      manualNotes: opts.manualNotes,
    }),
  );
  return {
    project,
    text: [
      `Market complete · long-term ${project.longTermScore ?? "?"}/10`,
      "",
      project.marketSummary ?? "",
      "",
      "Next: `book_opportunity`",
    ].join("\n"),
  };
}

export async function bookOpportunity(opts: {
  projectId: string;
}): Promise<BookPipelineResult> {
  let project = await requireBookProject(opts.projectId);
  project = await saveBookProject(scoreBookOpportunities(project));
  return {
    project,
    text: [
      "Opportunity concepts (Book Intelligence — not a factory dump):",
      "",
      formatConcepts(project.concepts),
      "",
      "Next: `book_challenge`",
    ].join("\n"),
  };
}

export async function bookChallenge(opts: {
  projectId: string;
}): Promise<BookPipelineResult> {
  let project = await requireBookProject(opts.projectId);
  project = await saveBookProject(challengeBookIdea(project));
  return {
    project,
    text: `${project.challengeNotes}\n\nNext: \`book_blueprint\``,
  };
}

export async function bookBlueprint(_opts: {
  projectId: string;
}): Promise<BookPipelineResult> {
  throw new Error(
    "Use `book_blueprint_generate` (Stage 2). Legacy book_blueprint project path is retired.\n" +
      stage1DisabledMessage("book_chapter_draft"),
  );
}

export async function bookBible(_opts: {
  projectId: string;
}): Promise<BookPipelineResult> {
  throw new Error(stage1DisabledMessage("book_bible"));
}

export async function bookChapterDraft(_opts: {
  projectId: string;
  chapterNumber: number;
}): Promise<BookPipelineResult> {
  throw new Error(stage1DisabledMessage("book_chapter_draft"));
}

export async function bookEditorial(_opts: {
  projectId: string;
  chapterNumber?: number;
}): Promise<BookPipelineResult> {
  throw new Error(stage1DisabledMessage("book_editorial"));
}

export async function bookPublishPackage(_opts: {
  projectId: string;
}): Promise<BookPipelineResult> {
  throw new Error(stage1DisabledMessage("book_publish_package"));
}

export async function bookCompliance(_opts: {
  projectId: string;
}): Promise<BookPipelineResult> {
  throw new Error(stage1DisabledMessage("book_compliance"));
}

export async function bookStatus(opts?: {
  projectId?: string;
}): Promise<string> {
  if (opts?.projectId) {
    const p = await requireBookProject(opts.projectId);
    const next = nextDiscoveryQuestion(p);
    return [
      `Project ${p.id}`,
      `Stage: ${p.stage}`,
      `Seed: ${p.seedIdea}`,
      `Discovery answers: ${p.discovery.length}`,
      `Concepts: ${p.concepts.length}`,
      `Chapters drafted: DISABLED (Stage 1)`,
      `Bible: DISABLED (Stage 1)`,
      next ? `Next discovery Q: ${next.id}` : "Discovery complete",
      "",
      "Prefer book_market_research / book_concept_* Stage 1 tools.",
    ].join("\n");
  }
  const dash = await getBooksDashboard();
  const legacy = await listBookProjects();
  return [
    "=== Books Stage 1 status ===",
    `Latest market run: ${dash.latestRunId || "none"}`,
    `Concepts (active buckets): ${dash.buckets.concepts.length}`,
    `Selected: ${dash.buckets.selectedConcept?.conceptId || "none"}`,
    `Ready for author interview: ${dash.buckets.readyForAuthorInterview.length}`,
    `MANUSCRIPT DRAFTING: ${dash.safety.manuscriptDrafting}`,
    `KDP ACTIONS: ${dash.safety.kdpRetailerActions}`,
    "",
    legacy.length
      ? `Legacy projects: ${legacy.length}`
      : "No legacy discovery projects",
  ].join("\n");
}

export async function bookMarketResearchTool(opts: {
  intent: string;
  seedIdea?: string;
  mode?: "fixture" | "live" | "mixed";
  count?: number;
  prefs?: MichaelBookPreferences;
}): Promise<{ text: string; vaultNote?: { relPath: string; content: string } }> {
  const inferred = inferBookIntent(opts.intent);
  const result = await runBookMarketResearch({
    intent: opts.intent,
    seedIdea: opts.seedIdea || inferred.seedIdea,
    mode: opts.mode ?? "fixture",
    count: opts.count,
    prefs: { ...inferred.prefs, ...opts.prefs },
  });
  const vaultNote = projectMarketRunNote(result.run);
  return { text: result.conversational, vaultNote };
}

export async function bookConceptGenerateTool(opts: {
  intent: string;
  seedIdea?: string;
  count?: number;
  mode?: "fixture" | "live" | "mixed";
}): Promise<{ text: string }> {
  const result = await runBookMarketResearch({
    intent: opts.intent,
    seedIdea: opts.seedIdea,
    count: opts.count ?? 5,
    mode: opts.mode ?? "fixture",
  });
  const lines = result.concepts.map(
    (c, i) =>
      `${i + 1}. [${c.score.overall}] ${c.workingTitle} (${c.bookType}/${c.genre}) — ${c.oneSentenceHook}`,
  );
  return {
    text: ["Generated concepts:", ...lines, "", result.comparison].join("\n"),
  };
}

export async function bookConceptCompareTool(opts?: {
  conceptIds?: string[];
}): Promise<{ text: string }> {
  let concepts = await listConcepts({ excludeRejected: true });
  if (opts?.conceptIds?.length) {
    concepts = concepts.filter((c) => opts.conceptIds!.includes(c.id));
  }
  return { text: compareBookConcepts(concepts.slice(0, 7)) };
}

export async function bookConceptRefineTool(opts: {
  conceptId: string;
  feedback: string;
}): Promise<{ text: string; vaultNote?: { relPath: string; content: string } }> {
  const next = await refineConcept(opts);
  return {
    text: [
      `Refined ${next.id} → v${next.version}`,
      next.oneSentenceHook,
      next.shortPitch,
      `Series potential: ${next.seriesPotential}`,
      "Prior version preserved in decision history.",
    ].join("\n"),
    vaultNote: projectConceptNote(next),
  };
}

export async function bookConceptSelectTool(opts: {
  conceptId: string;
  decision?: "SELECTED" | "REJECTED" | "DEFERRED" | "APPROVED_FOR_AUTHOR_INTERVIEW";
  reason?: string;
  feedback?: string;
}): Promise<{ text: string; vaultNote?: { relPath: string; content: string } }> {
  const r = await decideConcept({
    conceptId: opts.conceptId,
    decision: opts.decision || "APPROVED_FOR_AUTHOR_INTERVIEW",
    reason: opts.reason,
    userFeedback: opts.feedback,
  });
  return {
    text: r.text,
    vaultNote: r.selected ? projectSelectedNote(r.selected) : undefined,
  };
}

export async function bookStage1StatusTool(): Promise<{ text: string }> {
  const selected = await getSelected();
  const text = await bookStatus();
  return {
    text: [
      text,
      selected
        ? `Handoff ready: ${selected.conceptId} → ${selected.handoff.nextStage}`
        : "No selected concept yet",
    ].join("\n"),
  };
}

export async function bookAuthorInterviewStartTool(opts?: {
  conceptId?: string;
}): Promise<{ text: string; vaultNote?: { relPath: string; content: string } }> {
  const r = await startAuthorInterview({ conceptId: opts?.conceptId });
  return {
    text: r.text,
    vaultNote: r.interview ? projectInterviewNote(r.interview) : undefined,
  };
}

export async function bookAuthorInterviewAnswerTool(opts: {
  interviewId?: string;
  conceptId?: string;
  text: string;
}): Promise<{ text: string; vaultNote?: { relPath: string; content: string } }> {
  const r = await answerAuthorInterview(opts);
  return {
    text: r.text,
    vaultNote: r.interview ? projectInterviewNote(r.interview) : undefined,
  };
}

export async function bookBrainstormTool(opts?: {
  conceptId?: string;
}): Promise<{ text: string }> {
  const interviews = await listInterviews();
  const interview =
    (opts?.conceptId
      ? interviews.find((i) => i.bookConceptId === opts.conceptId)
      : interviews[0]) || null;
  if (!interview) {
    return {
      text: "BLOCKED: Start author interview first.",
    };
  }
  return { text: brainstormOptions(interview).text };
}

export async function bookBlueprintGenerateTool(opts?: {
  interviewId?: string;
  conceptId?: string;
}): Promise<{ text: string; vaultNote?: { relPath: string; content: string } }> {
  const r = await generateBlueprint({
    interviewId: opts?.interviewId,
    conceptId: opts?.conceptId,
  });
  return {
    text: r.text,
    vaultNote: r.blueprint ? projectBlueprintNote(r.blueprint) : undefined,
  };
}

export async function bookBlueprintRefineTool(opts: {
  blueprintId: string;
  feedback: string;
}): Promise<{ text: string; vaultNote?: { relPath: string; content: string } }> {
  const r = await refineBlueprint(opts);
  return {
    text: r.text,
    vaultNote: r.blueprint ? projectBlueprintNote(r.blueprint) : undefined,
  };
}

export async function bookBlueprintVerifyTool(opts: {
  blueprintId: string;
}): Promise<{ text: string }> {
  const bp = await getBlueprint(opts.blueprintId);
  if (!bp) return { text: `Blueprint not found: ${opts.blueprintId}` };
  const v = verifyBlueprint(bp);
  return {
    text: [
      `Verification ${v.status}`,
      ...v.checks.map((c) => `- [${c.ok ? "ok" : "FAIL"}] ${c.id}: ${c.detail}`),
      "",
      "Red team:",
      ...v.redTeam.map((r) => `- (${r.severity}) ${r.concern}: ${r.whyMightFail}`),
      "",
      "Independent pass — generator does not self-certify.",
    ].join("\n"),
  };
}

export async function bookBlueprintApproveTool(opts: {
  blueprintId: string;
  reason?: string;
}): Promise<{ text: string }> {
  return approveBlueprint(opts);
}

export async function bookBlueprintStatusTool(): Promise<{ text: string }> {
  const bps = await listBlueprints();
  const interviews = await listInterviews();
  return {
    text: [
      "=== Books Stage 2 status ===",
      `Interviews: ${interviews.length}`,
      ...interviews
        .slice(0, 5)
        .map((i) => `- ${i.id} [${i.status}] concept=${i.bookConceptId}`),
      `Blueprints: ${bps.length}`,
      ...bps
        .slice(0, 5)
        .map(
          (b) =>
            `- ${b.id} v${b.version} [${b.status}] ${b.workingTitle.slice(0, 40)}`,
        ),
      "MANUSCRIPT DRAFTING: DISABLED",
      "CHAPTER DRAFTING: DISABLED",
      "KDP / RETAILER ACTIONS: DISABLED",
    ].join("\n"),
  };
}
