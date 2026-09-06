/** Phase 3 — Book Intelligence types */

export type BookStage =
  | "discovery"
  | "market"
  | "opportunity"
  | "challenge"
  | "blueprint"
  | "bible"
  | "drafting"
  | "editorial"
  | "publishing"
  | "compliance";

export type DiscoveryAnswer = {
  questionId: string;
  question: string;
  answer: string;
};

export type BookConceptScore = {
  concept: string;
  demand: number;
  competition: number;
  ipPotential: number;
  seriesPotential: number;
  merchPotential: number;
  productionCost: number;
  overall: number;
  rationale: string;
  confidence: "high" | "medium" | "low";
};

export type ChapterOutlineItem = {
  number: number;
  title: string;
  purpose: string;
  beats: string[];
};

export type BookBlueprint = {
  workingTitle: string;
  premise: string;
  audience: string;
  promise: string;
  tone: string;
  chapterOutline: ChapterOutlineItem[];
  constraints: string[];
};

export type StoryBible = {
  projectId: string;
  title: string;
  logline: string;
  audience: string;
  themes: string[];
  characters: Array<{
    name: string;
    role: string;
    want: string;
    flaw: string;
    voice: string;
  }>;
  setting: string;
  rules: string[];
  seriesHooks: string[];
  doNotCopy: string[];
  updatedAt: string;
};

export type ChapterDraft = {
  projectId: string;
  chapterNumber: number;
  title: string;
  status: "outline" | "draft" | "editorial" | "approved";
  wordTarget: number;
  outline: string[];
  body: string;
  continuityNotes: string[];
  createdAt: string;
};

export type EditorialReport = {
  projectId: string;
  chapterNumber?: number;
  checks: Array<{ id: string; ok: boolean; detail: string }>;
  ok: boolean;
};

export type PublishingPackage = {
  projectId: string;
  title: string;
  subtitle?: string;
  blurb: string;
  keywords: string[];
  categories: string[];
  seriesName?: string;
  aiDisclosureNotes: string[];
};

export type ComplianceChecklist = {
  projectId: string;
  items: Array<{ id: string; label: string; done: boolean; required: boolean }>;
  readyToPublish: boolean;
};

export type BookProject = {
  id: string;
  stage: BookStage;
  seedIdea: string;
  lane?: string;
  discovery: DiscoveryAnswer[];
  marketSummary?: string;
  longTermScore?: number;
  concepts: BookConceptScore[];
  challengeNotes?: string;
  blueprint?: BookBlueprint;
  bible?: StoryBible;
  chapters: ChapterDraft[];
  editorial?: EditorialReport;
  publishing?: PublishingPackage;
  compliance?: ComplianceChecklist;
  createdAt: string;
  updatedAt: string;
};
