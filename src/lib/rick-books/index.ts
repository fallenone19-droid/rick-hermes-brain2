/** Phase 3 legacy + Books Stage 1 market intelligence */

export type {
  BookStage,
  DiscoveryAnswer,
  BookConceptScore as LegacyBookConceptScore,
  ChapterOutlineItem,
  BookBlueprint as LegacyBookBlueprint,
  StoryBible,
  ChapterDraft,
  EditorialReport,
  PublishingPackage,
  ComplianceChecklist,
  BookProject,
} from "@/lib/rick-books/legacy-types";

export * from "@/lib/rick-books/contracts";
export * from "@/lib/rick-books/stage2-contracts";

export {
  DISCOVERY_QUESTIONS,
  nextDiscoveryQuestion,
  answerDiscovery,
  formatDiscoveryStatus,
} from "@/lib/rick-books/discovery";

export {
  runBookMarket,
  scoreBookOpportunities,
  formatConcepts,
} from "@/lib/rick-books/opportunity";

export {
  challengeBookIdea,
  buildBlueprint,
  buildStoryBible,
  formatBlueprint,
  formatStoryBible,
  storyBibleToVaultNote,
} from "@/lib/rick-books/legacy-blueprint";

export {
  draftChapter,
  formatChapterDraft,
  runEditorial,
  formatEditorial,
  buildPublishingPackage,
  formatPublishingPackage,
  buildComplianceChecklist,
  formatCompliance,
  chapterDraftToVaultNote,
} from "@/lib/rick-books/chapter";

export {
  createBookProject,
  saveBookProject,
  getBookProject,
  listBookProjects,
  requireBookProject,
} from "@/lib/rick-books/store";

export {
  bookDiscoverStart,
  bookDiscoverAnswer,
  bookMarket,
  bookOpportunity,
  bookChallenge,
  bookBlueprint,
  bookBible,
  bookChapterDraft,
  bookEditorial,
  bookPublishPackage,
  bookCompliance,
  bookStatus,
  bookMarketResearchTool,
  bookConceptGenerateTool,
  bookConceptCompareTool,
  bookConceptRefineTool,
  bookConceptSelectTool,
  bookStage1StatusTool,
} from "@/lib/rick-books/pipeline";

export {
  runBookMarketResearch,
  inferBookIntent,
} from "@/lib/rick-books/market-research";
export {
  generateConcepts,
  compareBookConcepts,
  refineConcept,
  decideConcept,
} from "@/lib/rick-books/concept-engine";
export {
  getBooksDashboard,
  getBooksMarketView,
  getBooksConceptsView,
} from "@/lib/rick-books/read-model";
export {
  STAGE1_DISABLED_TOOLS,
  STAGE2_DISABLED_TOOLS,
  STAGE3_DISABLED_TOOLS,
  stage1DisabledMessage,
  stage2DisabledMessage,
  stage3DisabledMessage,
} from "@/lib/rick-books/verification";
export { __resetBooksStage1Store } from "@/lib/rick-books/persistence";
export { __resetBooksStage2Store } from "@/lib/rick-books/blueprint-persistence";
export { __resetBooksStage3Store } from "@/lib/rick-books/continuity-persistence";
export {
  startAuthorInterview,
  answerAuthorInterview,
} from "@/lib/rick-books/author-interview";
export {
  generateBlueprint,
  refineBlueprint,
  approveBlueprint,
  formatBlueprintSummary,
} from "@/lib/rick-books/blueprint";
export { brainstormOptions } from "@/lib/rick-books/brainstorm";
export { verifyBlueprint } from "@/lib/rick-books/blueprint-verification";
export { requireSelectedConcept } from "@/lib/rick-books/interview-state";
export {
  generateBookBible,
  approveBookBible,
  verifyBibleTool,
  proposeRetcon,
  approveRetcon,
  formatBibleSummary,
} from "@/lib/rick-books/book-bible";
export { verifyBookBible } from "@/lib/rick-books/continuity-verification";
export { runAllContinuityChecks } from "@/lib/rick-books/continuity-checks";
export {
  buildDraftingContextPackage,
  formatContextPackage,
} from "@/lib/rick-books/continuity-read-model";
export * from "@/lib/rick-books/stage3-contracts";
export {
  bookAuthorInterviewStartTool,
  bookAuthorInterviewAnswerTool,
  bookBrainstormTool,
  bookBlueprintGenerateTool,
  bookBlueprintRefineTool,
  bookBlueprintVerifyTool,
  bookBlueprintApproveTool,
  bookBlueprintStatusTool,
  bookBibleGenerateTool,
  bookBibleStatusTool,
  bookBibleVerifyTool,
  bookBibleApproveTool,
  bookCanonQueryTool,
  bookContinuityCheckTool,
  bookTimelineQueryTool,
  bookThreadQueryTool,
  bookRetconProposeTool,
  bookRetconApproveTool,
  bookContextBuildTool,
} from "@/lib/rick-books/pipeline";
