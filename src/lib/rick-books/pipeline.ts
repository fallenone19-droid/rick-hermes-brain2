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
  projectBibleNote,
  projectBlueprintNote,
  projectContinuityNote,
  projectInterviewNote,
  projectThreadsNote,
  projectTimelineNote,
} from "@/lib/rick-books/obsidian";
import {
  approveBookBible,
  approveRetcon,
  bookBibleStatus,
  generateBookBible,
  proposeRetcon,
  verifyBibleTool,
} from "@/lib/rick-books/book-bible";
import { getBible } from "@/lib/rick-books/continuity-persistence";
import { queryCanon } from "@/lib/rick-books/canon-store";
import { runAllContinuityChecks } from "@/lib/rick-books/continuity-checks";
import {
  buildDraftingContextPackage,
  formatContextPackage,
} from "@/lib/rick-books/continuity-read-model";
import { stage4PublishDisabledMessage } from "@/lib/rick-books/verification";
import { draftScene } from "@/lib/rick-books/scene-draft";
import { verifySceneDraft } from "@/lib/rick-books/draft-verify";
import { repairSceneDraft } from "@/lib/rick-books/draft-repair";
import {
  acceptSceneDraft,
  rejectSceneDraft,
} from "@/lib/rick-books/draft-accept";
import {
  draftChapter,
  assembleChapter,
  verifyChapter,
  repairChapter,
  acceptChapter,
} from "@/lib/rick-books/chapter-draft";
import {
  getDraftingStatus,
  getDraftingContext,
  projectSceneDraftNote,
  projectChapterDraftNote,
} from "@/lib/rick-books/drafting-factory";
import { startEditorialRun, getEditorialStatus } from "@/lib/rick-books/editorial-run";
import { proposeEdit } from "@/lib/rick-books/edit-propose";
import { verifyEdit } from "@/lib/rick-books/edit-verify";
import { acceptEdit } from "@/lib/rick-books/edit-accept";
import { rejectEdit } from "@/lib/rick-books/edit-reject";
import {
  bookChapterEdit,
  bookSceneEdit,
  bookLineEdit,
  bookCopyEdit,
  bookDialogueEdit,
  bookPacingReview,
} from "@/lib/rick-books/editorial-ops";
import type { CanonImpact, EditType } from "@/lib/rick-books/stage5-contracts";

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
  void _opts;
  throw new Error(
    "Use `book_blueprint_generate` (Stage 2). Legacy book_blueprint project path is retired.",
  );
}

export async function bookBible(_opts?: {
  projectId?: string;
}): Promise<{ text: string }> {
  void _opts;
  const status = await bookBibleStatus();
  return {
    text: [
      "Legacy `book_bible` → prefer `book_bible_generate` / `book_bible_status`.",
      status,
    ].join("\n"),
  };
}

export async function bookChapterDraft(opts: {
  projectId?: string;
  bibleId?: string;
  chapterNumber: number;
  sceneIds?: string[];
}): Promise<{ text: string }> {
  if (!opts.bibleId) {
    return {
      text: "BLOCKED: book_chapter_draft requires bible_id (Stage 4 Drafting Factory)",
    };
  }
  return bookChapterDraftTool({
    bibleId: opts.bibleId,
    chapterNumber: opts.chapterNumber,
    sceneIds: opts.sceneIds,
  });
}

/**
 * @deprecated Legacy Stage 1 `book_editorial` project path is retired.
 * Stage 5 Editorial System uses `book_editorial_run` / `book_editorial_status`
 * / `book_edit_propose` / `book_edit_verify` / `book_edit_accept` /
 * `book_edit_reject` / `book_chapter_edit` / `book_scene_edit` /
 * `book_line_edit` / `book_copy_edit` / `book_dialogue_edit` /
 * `book_pacing_review`.
 */
export async function bookEditorial(_opts: {
  projectId: string;
  chapterNumber?: number;
}): Promise<{ text: string }> {
  void _opts;
  return {
    text: [
      "Legacy `book_editorial` is retired — Books Stage 5 Editorial System is live.",
      "Use `book_editorial_run` to start an editorial run on a Book Bible, then:",
      "`book_edit_propose` / `book_chapter_edit` / `book_scene_edit` / `book_line_edit` / `book_copy_edit` / `book_dialogue_edit` / `book_pacing_review` → propose",
      "`book_edit_verify` → independent verification (no self-approve)",
      "`book_edit_accept` / `book_edit_reject` → Michael/operator gated canon update",
      "`book_editorial_status` → run/proposal status",
      "EDITORIAL CHANGES != CANON AUTOMATICALLY. AUTONOMOUS PUBLISHING: DISABLED · KDP: DISABLED",
    ].join("\n"),
  };
}

export async function bookPublishPackage(_opts: {
  projectId: string;
}): Promise<BookPipelineResult> {
  void _opts;
  throw new Error(stage4PublishDisabledMessage("book_publish_package"));
}

export async function bookCompliance(_opts: {
  projectId: string;
}): Promise<BookPipelineResult> {
  void _opts;
  throw new Error(stage4PublishDisabledMessage("book_compliance"));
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

export async function bookBibleGenerateTool(opts?: {
  blueprintId?: string;
}): Promise<{
  text: string;
  vaultNotes?: Array<{ relPath: string; content: string }>;
}> {
  const r = await generateBookBible({ blueprintId: opts?.blueprintId });
  if (!r.bible) return { text: r.text };
  return {
    text: r.text,
    vaultNotes: [
      projectBibleNote(r.bible),
      projectContinuityNote(r.bible),
      projectTimelineNote(r.bible),
      projectThreadsNote(r.bible),
    ],
  };
}

export async function bookBibleStatusTool(): Promise<{ text: string }> {
  return { text: await bookBibleStatus() };
}

export async function bookBibleVerifyTool(opts: {
  bibleId: string;
}): Promise<{ text: string }> {
  return verifyBibleTool(opts);
}

export async function bookBibleApproveTool(opts: {
  bibleId: string;
  reason?: string;
}): Promise<{ text: string }> {
  return approveBookBible(opts);
}

export async function bookCanonQueryTool(opts: {
  bibleId: string;
  query: string;
}): Promise<{ text: string }> {
  const bible = await getBible(opts.bibleId);
  if (!bible) return { text: `Book Bible not found: ${opts.bibleId}` };
  const r = queryCanon(bible, opts.query);
  return {
    text: [
      r.note,
      ...r.facts.map(
        (f) =>
          `- [${f.factStatus}/${f.canonProvenance.origin}] ${f.key}=${f.value}`,
      ),
    ].join("\n"),
  };
}

export async function bookContinuityCheckTool(opts: {
  bibleId: string;
}): Promise<{ text: string }> {
  const bible = await getBible(opts.bibleId);
  if (!bible) return { text: `Book Bible not found: ${opts.bibleId}` };
  const issues = runAllContinuityChecks(bible);
  return {
    text: [
      `Continuity check: ${issues.length} issues`,
      ...issues.map(
        (i) =>
          `- [${i.severity}/${i.code}] ${i.title}: ${i.explanation} → ${i.proposedFix}`,
      ),
      "No silent autofix.",
    ].join("\n"),
  };
}

export async function bookTimelineQueryTool(opts: {
  bibleId: string;
}): Promise<{ text: string }> {
  const bible = await getBible(opts.bibleId);
  if (!bible) return { text: `Book Bible not found: ${opts.bibleId}` };
  return {
    text: bible.timeline
      .map((e) => `- ${e.event} | ${JSON.stringify(e.when)} | ${e.location || ""}`)
      .join("\n"),
  };
}

export async function bookThreadQueryTool(opts: {
  bibleId: string;
}): Promise<{ text: string }> {
  const bible = await getBible(opts.bibleId);
  if (!bible) return { text: `Book Bible not found: ${opts.bibleId}` };
  return {
    text: [
      ...bible.threads.map(
        (t) => `- [${t.threadStatus}] ${t.threadId}: ${t.description}`,
      ),
      "",
      "Setups/payoffs:",
      ...bible.setupsPayoffs.map(
        (s) => `- [${s.linkStatus}] ${s.setup} → ${s.intendedPayoff}`,
      ),
    ].join("\n"),
  };
}

export async function bookRetconProposeTool(opts: {
  bibleId: string;
  targetFactId: string;
  newValue: string;
  reason: string;
}): Promise<{ text: string }> {
  return proposeRetcon(opts);
}

export async function bookRetconApproveTool(opts: {
  bibleId: string;
  retconId: string;
  approve?: boolean;
}): Promise<{ text: string }> {
  return approveRetcon({
    bibleId: opts.bibleId,
    retconId: opts.retconId,
    approve: opts.approve !== false,
  });
}

export async function bookContextBuildTool(opts: {
  bibleId: string;
  chapterNumber: number;
  sceneId?: string;
}): Promise<{ text: string }> {
  const bible = await getBible(opts.bibleId);
  if (!bible) return { text: `Book Bible not found: ${opts.bibleId}` };
  const pkg = buildDraftingContextPackage({
    bible,
    chapterNumber: opts.chapterNumber,
    sceneId: opts.sceneId,
  });
  return { text: formatContextPackage(pkg) };
}

// --- Stage 4 Drafting Factory tools ---

export async function bookSceneDraftTool(opts: {
  bibleId: string;
  chapterNumber: number;
  sceneId?: string;
  inject?: string[];
  idempotencyKey?: string;
  writerWorkerId?: string;
}): Promise<{ text: string; vaultNote?: { relPath: string; content: string } }> {
  const r = await draftScene(opts);
  return {
    text: r.text,
    vaultNote: r.sceneDraft ? projectSceneDraftNote(r.sceneDraft) : undefined,
  };
}

export async function bookSceneVerifyTool(opts: {
  sceneDraftId: string;
  verifierWorkerId?: string;
}): Promise<{ text: string }> {
  const r = await verifySceneDraft(opts);
  return { text: r.text };
}

export async function bookSceneRepairTool(opts: {
  sceneDraftId: string;
  writerWorkerId?: string;
  maxRepairs?: number;
}): Promise<{ text: string; vaultNote?: { relPath: string; content: string } }> {
  const r = await repairSceneDraft(opts);
  return {
    text: r.text,
    vaultNote: r.sceneDraft ? projectSceneDraftNote(r.sceneDraft) : undefined,
  };
}

export async function bookSceneAcceptTool(opts: {
  sceneDraftId: string;
  michaelApproval?: boolean;
}): Promise<{ text: string; vaultNote?: { relPath: string; content: string } }> {
  const r = await acceptSceneDraft({
    sceneDraftId: opts.sceneDraftId,
    michaelApproval: opts.michaelApproval !== false,
  });
  return {
    text: r.text,
    vaultNote: r.sceneDraft ? projectSceneDraftNote(r.sceneDraft) : undefined,
  };
}

export async function bookSceneRejectTool(opts: {
  sceneDraftId: string;
  reason?: string;
}): Promise<{ text: string; vaultNote?: { relPath: string; content: string } }> {
  const r = await rejectSceneDraft(opts);
  return {
    text: r.text,
    vaultNote: r.sceneDraft ? projectSceneDraftNote(r.sceneDraft) : undefined,
  };
}

export async function bookChapterDraftTool(opts: {
  bibleId: string;
  chapterNumber: number;
  sceneIds?: string[];
  writerWorkerId?: string;
  idempotencyKey?: string;
}): Promise<{ text: string; vaultNote?: { relPath: string; content: string } }> {
  if (!opts.bibleId) {
    return {
      text: [
        "BLOCKED_BY_STAGE_GATE: `book_chapter_draft` requires bible_id + READY_FOR_DRAFTING_FACTORY.",
        "DRAFT != CANON — Stage 4 Drafting Factory.",
        "AUTONOMOUS PUBLISHING: DISABLED",
        "KDP / RETAILER ACTIONS: DISABLED",
        "FULL-BOOK ONE-SHOT: DISABLED",
      ].join("\n"),
    };
  }
  const r = await draftChapter(opts);
  if (!r.ok || !r.chapterDraft) return { text: r.text };
  const a = await assembleChapter({ chapterDraftId: r.chapterDraft.id });
  const chapter = a.chapterDraft || r.chapterDraft;
  return {
    text: [r.text, a.text].filter(Boolean).join("\n"),
    vaultNote: projectChapterDraftNote(chapter),
  };
}

export async function bookChapterVerifyTool(opts: {
  chapterDraftId: string;
  verifierWorkerId?: string;
}): Promise<{ text: string }> {
  const r = await verifyChapter(opts);
  return { text: r.text };
}

export async function bookChapterRepairTool(opts: {
  chapterDraftId: string;
  writerWorkerId?: string;
}): Promise<{ text: string; vaultNote?: { relPath: string; content: string } }> {
  const r = await repairChapter(opts);
  return {
    text: r.text,
    vaultNote: r.chapterDraft
      ? projectChapterDraftNote(r.chapterDraft)
      : undefined,
  };
}

export async function bookChapterAcceptTool(opts: {
  chapterDraftId: string;
  michaelApproval?: boolean;
}): Promise<{ text: string; vaultNote?: { relPath: string; content: string } }> {
  const r = await acceptChapter({
    chapterDraftId: opts.chapterDraftId,
    michaelApproval: opts.michaelApproval !== false,
  });
  return {
    text: r.text,
    vaultNote: r.chapterDraft
      ? projectChapterDraftNote(r.chapterDraft)
      : undefined,
  };
}

export async function bookDraftingStatusTool(opts?: {
  bibleId?: string;
}): Promise<{ text: string }> {
  const r = await getDraftingStatus(opts);
  return { text: r.text };
}

export async function bookDraftingContextTool(opts: {
  bibleId: string;
  chapterNumber: number;
  sceneId?: string;
}): Promise<{ text: string }> {
  const r = await getDraftingContext(opts);
  return { text: r.text };
}

/** @deprecated use bookChapterDraftTool — legacy name kept for imports */
export async function bookChapterDraftBlocked(): Promise<{ text: string }> {
  return { text: stage4PublishDisabledMessage("full_book_one_shot") };
}

// --- Stage 5 Editorial System tools ---

export async function bookEditorialRunTool(opts: {
  bibleId: string;
  layers?: EditType[];
  manuscriptVersion?: number;
}): Promise<{ text: string }> {
  const r = await startEditorialRun(opts);
  return { text: r.text };
}

export async function bookEditorialStatusTool(opts: {
  runOrBibleId: string;
}): Promise<{ text: string }> {
  const r = await getEditorialStatus(opts.runOrBibleId);
  return { text: r.text };
}

export async function bookEditProposeTool(opts: {
  runId: string;
  type: EditType;
  reason: string;
  beforeText: string;
  afterText: string;
  chapterNumber?: number;
  sceneId?: string;
  sceneDraftId?: string;
  chapterDraftId?: string;
  editorWorkerId: string;
  canonImpact?: CanonImpact;
  confidence?: number;
}): Promise<{ text: string }> {
  const r = await proposeEdit(opts);
  return { text: r.text };
}

export async function bookEditVerifyTool(opts: {
  proposalId: string;
  verifierWorkerId: string;
}): Promise<{ text: string }> {
  const r = await verifyEdit(opts);
  return { text: r.text };
}

export async function bookEditAcceptTool(opts: {
  proposalId: string;
  michaelApproval?: boolean;
}): Promise<{ text: string }> {
  const r = await acceptEdit(opts);
  return { text: r.text };
}

export async function bookEditRejectTool(opts: {
  proposalId: string;
  reason: string;
}): Promise<{ text: string }> {
  const r = await rejectEdit(opts);
  return { text: r.text };
}

type BookEditOpsToolInput = {
  runId: string;
  reason: string;
  beforeText: string;
  afterText: string;
  chapterNumber?: number;
  sceneId?: string;
  sceneDraftId?: string;
  chapterDraftId?: string;
  editorWorkerId: string;
  canonImpact?: CanonImpact;
  confidence?: number;
};

export async function bookChapterEditTool(
  opts: BookEditOpsToolInput,
): Promise<{ text: string }> {
  const r = await bookChapterEdit(opts);
  return { text: r.text };
}

export async function bookSceneEditTool(
  opts: BookEditOpsToolInput,
): Promise<{ text: string }> {
  const r = await bookSceneEdit(opts);
  return { text: r.text };
}

export async function bookLineEditTool(
  opts: BookEditOpsToolInput,
): Promise<{ text: string }> {
  const r = await bookLineEdit(opts);
  return { text: r.text };
}

export async function bookCopyEditTool(
  opts: BookEditOpsToolInput,
): Promise<{ text: string }> {
  const r = await bookCopyEdit(opts);
  return { text: r.text };
}

export async function bookDialogueEditTool(
  opts: BookEditOpsToolInput,
): Promise<{ text: string }> {
  const r = await bookDialogueEdit(opts);
  return { text: r.text };
}

export async function bookPacingReviewTool(
  opts: BookEditOpsToolInput,
): Promise<{ text: string }> {
  const r = await bookPacingReview(opts);
  return { text: r.text };
}
