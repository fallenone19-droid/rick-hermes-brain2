export type {
  BookStage,
  DiscoveryAnswer,
  BookConceptScore,
  ChapterOutlineItem,
  BookBlueprint,
  StoryBible,
  ChapterDraft,
  EditorialReport,
  PublishingPackage,
  ComplianceChecklist,
  BookProject,
} from "@/lib/rick-books/types";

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
} from "@/lib/rick-books/blueprint";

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
} from "@/lib/rick-books/pipeline";
