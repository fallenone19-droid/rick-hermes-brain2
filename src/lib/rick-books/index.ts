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
  STAGE4_DISABLED_TOOLS,
  STAGE4_PUBLISH_DISABLED_TOOLS,
  STAGE6_LIVE_PUBLISH_DISABLED_TOOLS,
  stage1DisabledMessage,
  stage2DisabledMessage,
  stage3DisabledMessage,
  stage4PublishDisabledMessage,
  stage6LivePublishDisabledMessage,
} from "@/lib/rick-books/verification";
export { __resetBooksStage1Store } from "@/lib/rick-books/persistence";
export { __resetBooksStage2Store } from "@/lib/rick-books/blueprint-persistence";
export { __resetBooksStage3Store } from "@/lib/rick-books/continuity-persistence";
export { __resetBooksStage4Store } from "@/lib/rick-books/drafting-persistence";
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
  buildStage4ContextPackage,
  formatContextPackage,
} from "@/lib/rick-books/continuity-read-model";
export * from "@/lib/rick-books/stage3-contracts";
export type {
  DraftLifecycle,
  DraftIssueCode,
  DraftWorkerRole,
  DraftSafetyFlags,
  DraftCanonSeparation,
  DraftInjectFlags,
  ScenePlan,
  DraftIssue,
  DraftProposal,
  DraftVerification,
  RepairAttempt,
  SceneDraft,
  ChapterDraft as Stage4ChapterDraft,
  DraftRun,
  Stage4DraftingContext,
} from "@/lib/rick-books/stage4-contracts";
export {
  DRAFT_SAFETY_FLAGS,
  DRAFT_CANON_SEPARATION,
} from "@/lib/rick-books/stage4-contracts";
export { buildScenePlan } from "@/lib/rick-books/scene-plan";
export { draftScene } from "@/lib/rick-books/scene-draft";
export { verifySceneDraft } from "@/lib/rick-books/draft-verify";
export { repairSceneDraft, stripInjectMarkers } from "@/lib/rick-books/draft-repair";
export { acceptSceneDraft, rejectSceneDraft } from "@/lib/rick-books/draft-accept";
export {
  draftChapter as draftChapterStage4,
  assembleChapter,
  verifyChapter,
  repairChapter,
  acceptChapter,
} from "@/lib/rick-books/chapter-draft";
export {
  getDraftingStatus,
  getDraftingContext,
  buildStage4Context,
  formatDraftingStatusLine,
  projectSceneDraftNote,
  projectChapterDraftNote,
} from "@/lib/rick-books/drafting-factory";
export {
  requireReadyBible,
  requireContextPackage,
  assertDraftDoesNotMutateCanon,
  assertProposalDoesNotMutateCanon,
  assertVerifiedDoesNotMutateCanon,
  assertAcceptedMayMutateCanon,
} from "@/lib/rick-books/drafting-gates";
export {
  loadStore as loadStage4Store,
  saveStore as saveStage4Store,
  getDraftRun,
  saveDraftRun,
  listDraftRuns,
  getSceneDraft,
  saveSceneDraft,
  listSceneDrafts,
  getChapterDraft,
  saveChapterDraft,
  listChapterDrafts,
} from "@/lib/rick-books/drafting-persistence";
export type {
  EditorialLifecycle,
  EditType,
  CanonImpact,
  EditorialIssueCode,
  EditorialWorkerRole,
  EditorialSafetyFlags,
  EditorialCanonSeparation,
  EditorialInjectFlags,
  EditorialSeverity,
  EditorialIssueStatus,
  EditorialIssue,
  EditDecision,
  EditorialVerification,
  EditorialRepairAttempt,
  EditProposal,
  EditorialRunStatus,
  EditorialRun,
} from "@/lib/rick-books/stage5-contracts";
export {
  EDITORIAL_SAFETY_FLAGS,
  EDITORIAL_CANON_SEPARATION,
} from "@/lib/rick-books/stage5-contracts";
export {
  loadStage5Store,
  saveStage5Store,
  getEditorialRun,
  saveEditorialRun,
  listRuns as listEditorialRuns,
  getEditProposal,
  saveEditProposal,
  listProposals as listEditProposals,
  __resetStage5Store,
} from "@/lib/rick-books/editorial-persistence";
export {
  assertProposalDoesNotMutateCanon as assertEditProposalDoesNotMutateCanon,
  assertVerifiedDoesNotMutateCanon as assertEditVerifiedDoesNotMutateCanon,
  assertAcceptedMayMutateCanon as assertEditAcceptedMayMutateCanon,
  assertWorkerSeparation,
  requireAcceptedDraftSource,
} from "@/lib/rick-books/editorial-gates";
export {
  detectMarkerIssues,
  detectOverEditing,
  detectEmptyAfterText,
  runEditorialDetectors,
} from "@/lib/rick-books/editorial-detectors";
export { startEditorialRun, getEditorialStatus } from "@/lib/rick-books/editorial-run";
export { proposeEdit, getEditProposalById } from "@/lib/rick-books/edit-propose";
export { verifyEdit } from "@/lib/rick-books/edit-verify";
export { acceptEdit } from "@/lib/rick-books/edit-accept";
export { rejectEdit } from "@/lib/rick-books/edit-reject";
export {
  bookChapterEdit,
  bookSceneEdit,
  bookLineEdit,
  bookCopyEdit,
  bookDialogueEdit,
  bookPacingReview,
} from "@/lib/rick-books/editorial-ops";
export {
  projectEditorialReport,
  projectChapterEditorialNote,
} from "@/lib/rick-books/editorial-obsidian";
export type {
  PublishingReadiness,
  PublishingIssue,
  PublishingSafetyFlags,
  FormatTarget,
  ChapterArtifact as PublishingChapterArtifact,
  FrontMatter,
  BackMatter,
  PricingRecommendation,
  CoverBrief,
  PublicationChecklistItem,
  ManuscriptInput,
  PublishingPackage as Stage6PublishingPackage,
  PublishingPrepRun,
} from "@/lib/rick-books/stage6-contracts";
export { PUBLISHING_SAFETY_FLAGS } from "@/lib/rick-books/stage6-contracts";
export {
  evaluatePublishingReadiness,
  assertNoLivePublishing,
} from "@/lib/rick-books/publishing-gates";
export {
  loadStage6Store,
  savePublishingPackage,
  getPublishingPackage,
  listPublishingPackages,
  savePublishingRun,
  listPublishingRuns,
  writeArtifact as writePublishingArtifact,
  __resetStage6Store,
} from "@/lib/rick-books/publishing-persistence";
export {
  assemblePublishingPackage,
  attemptLiveKdpUpload,
  resumePublishingPrep,
} from "@/lib/rick-books/publishing-prep";
export { projectPublishingPackageNote } from "@/lib/rick-books/publishing-obsidian";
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
  bookSceneDraftTool,
  bookSceneVerifyTool,
  bookSceneRepairTool,
  bookSceneAcceptTool,
  bookSceneRejectTool,
  bookChapterDraftTool,
  bookChapterVerifyTool,
  bookChapterRepairTool,
  bookChapterAcceptTool,
  bookDraftingStatusTool,
  bookDraftingContextTool,
  bookEditorialRunTool,
  bookEditorialStatusTool,
  bookEditProposeTool,
  bookEditVerifyTool,
  bookEditAcceptTool,
  bookEditRejectTool,
  bookChapterEditTool,
  bookSceneEditTool,
  bookLineEditTool,
  bookCopyEditTool,
  bookDialogueEditTool,
  bookPacingReviewTool,
} from "@/lib/rick-books/pipeline";
export {
  STAGE7_BOUNDED_CHAPTER_LIMIT,
  STAGE7_SCENES_PER_CHAPTER,
  STAGE7_SAFETY,
} from "@/lib/rick-books/stage7-contracts";
export type {
  Stage7AcceptanceReport,
  Stage7Metrics,
} from "@/lib/rick-books/stage7-contracts";
export {
  refuseWholeBookDump,
  runStage7Acceptance,
  formatStage7ReportBody,
  writeStage7ReportFiles,
} from "@/lib/rick-books/stage7-acceptance";
