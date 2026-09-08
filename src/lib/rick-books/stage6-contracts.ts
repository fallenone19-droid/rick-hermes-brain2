/**
 * Rick Books Stage 6 — Publishing Prep contracts.
 * PUBLISHING PREP != PUBLISHING.
 * May create manuscripts, metadata, retailer-ready packages, checklists.
 * May NOT log into KDP, upload, publish, spend, or deploy.
 */
import type { ProvenanceRef } from "./contracts";

export type PublishingReadiness =
  | "NOT_READY"
  | "NEEDS_REPAIR"
  | "READY_FOR_HUMAN_REVIEW"
  | "READY_FOR_RETAILER_UPLOAD";

export type PublishingIssueSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type PublishingIssue = {
  id: string;
  code: string;
  severity: PublishingIssueSeverity;
  blocking: boolean;
  status: "OPEN" | "RESOLVED";
  message: string;
  evidence?: string[];
};

export type PublishingSafetyFlags = {
  autonomousPublishing: "DISABLED";
  kdpRetailerWrites: "DISABLED";
  autonomousSpending: "DISABLED";
  productionDeployment: "DISABLED";
  liveUpload: "DISABLED";
};

export const PUBLISHING_SAFETY_FLAGS: PublishingSafetyFlags = {
  autonomousPublishing: "DISABLED",
  kdpRetailerWrites: "DISABLED",
  autonomousSpending: "DISABLED",
  productionDeployment: "DISABLED",
  liveUpload: "DISABLED",
};

export type FormatTarget = "EPUB" | "DOCX" | "PDF_PROOF" | "MARKDOWN";

export type ChapterArtifact = {
  number: number;
  title: string;
  body: string;
  wordCount: number;
};

export type FrontMatter = {
  titlePage: string;
  copyright: string;
  dedication?: string;
  acknowledgments?: string;
  toc: Array<{ number: number; title: string; href: string }>;
};

export type BackMatter = {
  aboutAuthor: string;
  alsoBy?: string;
  notes?: string;
};

export type PricingRecommendation = {
  currency: "USD";
  ebookSuggested: number;
  paperbackSuggested?: number;
  rationale: string;
  recommendationOnly: true;
  notAnOffer: true;
  notExecuted: true;
};

export type CoverBrief = {
  title: string;
  subtitle?: string;
  genre: string;
  mood: string[];
  mustInclude: string[];
  avoid: string[];
  seriesLook?: string;
};

export type PublicationChecklistItem = {
  id: string;
  label: string;
  done: boolean;
  required: boolean;
};

export type ManuscriptInput = {
  bookId: string;
  title: string;
  subtitle?: string;
  authorName: string;
  penName?: string;
  genre: string;
  audience?: string;
  ageRange?: string;
  chapters: ChapterArtifact[];
  dedication?: string;
  acknowledgments?: string;
  aboutAuthor?: string;
  bookBibleVersion?: string;
  editorialRunVersion?: string;
  unresolvedContinuityIssues?: string[];
  unresolvedHighStakesIssues?: string[];
  styleNotes?: string[];
};

export type PublishingPackage = {
  id: string;
  bookId: string;
  manuscriptVersion: string;
  bookBibleVersion: string;
  editorialRunVersion: string;
  title: string;
  subtitle?: string;
  authorName: string;
  penName?: string;
  formatTargets: FormatTarget[];
  manuscriptArtifacts: {
    markdownPath?: string;
    epubStructurePath?: string;
    docxStructurePath?: string;
    pdfProofPath?: string;
    chapters: ChapterArtifact[];
  };
  frontMatter: FrontMatter;
  backMatter: BackMatter;
  toc: FrontMatter["toc"];
  metadata: {
    description: string;
    keywords: string[];
    categories: string[];
    audience?: string;
    ageRange?: string;
    language: "en";
    edition: string;
    keywordProvenance: string;
    categoryProvenance: string;
  };
  description: string;
  keywords: string[];
  categories: string[];
  pricingRecommendation: PricingRecommendation;
  coverBrief: CoverBrief;
  checklist: PublicationChecklistItem[];
  verificationSummary: {
    manuscriptComplete: boolean;
    frontMatterOk: boolean;
    chapterOrderOk: boolean;
    tocOk: boolean;
    continuityOk: boolean;
    highStakesOk: boolean;
    metadataComplete: boolean;
    hashesValid: boolean;
    styleSweepDone: boolean;
    typoSweepDone: boolean;
  };
  unresolvedIssues: PublishingIssue[];
  readiness: PublishingReadiness;
  provenance: ProvenanceRef[];
  hashes: {
    packageHash: string;
    manuscriptHash: string;
    metadataHash: string;
  };
  safety: PublishingSafetyFlags;
  createdAt: string;
  updatedAt: string;
  status: "DRAFT" | "VERIFIED" | "READY" | "BLOCKED";
};

export type PublishingPrepRun = {
  id: string;
  bookId: string;
  packageId: string | null;
  status: "RUNNING" | "PASS" | "NEEDS_REPAIR" | "BLOCKED" | "REVIEW_REQUIRED";
  startedAt: string;
  completedAt: string | null;
  notes: string[];
};
