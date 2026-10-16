/**
 * Teachers Pay Teachers sample products — draft packages only.
 * Three original educational SKUs per batch (worksheets, homeschool pack, flashcards).
 */
export const TPT_SAMPLES_PIPELINE_SCHEMA = "rick_tpt_samples_pipeline_v1" as const;

export const ROADMAP_ITEM = "income-tpt-samples" as const;

export const MARKETPLACE_SAFETY = {
  liveList: "DISABLED" as const,
  tptUpload: "DISABLED" as const,
  retailerWrites: "DISABLED" as const,
};

/** US Letter at 72 dpi */
export const PAGE_POINTS = { width: 612, height: 792 } as const;

export type ArtProvenance =
  | "self_made"
  | "licensed"
  | "ollama_local"
  | "fixture";

export type TptProductKind =
  | "worksheets"
  | "homeschool_pack"
  | "flashcards"
  | "teacher_organizer";

export type PageRole =
  | "cover"
  | "instruction"
  | "practice"
  | "planner"
  | "flashcard_sheet"
  | "form"
  | "answer_key";

export type TptPageAsset = {
  pageNumber: number;
  productKind: TptProductKind;
  role: PageRole;
  provenance: ArtProvenance;
  svgRelPath: string;
  contentSha256: string;
  verified: boolean;
  verification: string;
};

export type TrademarkCheckStatus = "PASS" | "REVIEW_REQUIRED" | "BLOCKED";

export type TrademarkCheck = {
  status: TrademarkCheckStatus;
  title: string;
  subtitle?: string | null;
  matchedTerms: string[];
  checkedAt: string;
  note: string;
};

export type QualityCheckStatus = "PASS" | "FAIL";

export type QualityCheck = {
  status: QualityCheckStatus;
  checks: { id: string; pass: boolean; detail: string }[];
  checkedAt: string;
};

export type MarketplaceAiDisclosure = {
  schemaVersion: 1;
  aiGeneratedImages: boolean;
  aiGeneratedText: boolean;
  humanEdited: boolean;
  productionArtPolicy: "local_or_licensed_only";
  tptStatement: string;
  recordedAt: string;
};

export type TptListingDraft = {
  schemaVersion: 1;
  platform: "teachers_pay_teachers";
  title: string;
  description: string;
  gradeBands: string[];
  subjectTags: string[];
  resourceType: string;
  suggestedPriceUsd: number;
  status: "DRAFT_NOT_LISTED";
};

export type TptSampleDraft = {
  schemaVersion: 1;
  draftId: string;
  productKind: TptProductKind;
  theme: string;
  title: string;
  subtitle?: string | null;
  contentPageCount: number;
  pages: TptPageAsset[];
  printablePdfRelPath: string;
  /** Worksheets only: the answer key is its own PDF so a teacher can print it separately. */
  answerKeyPdfRelPath: string | null;
  previewImageRelPaths: string[];
  coverPreviewPdfRelPath: string;
  tptListingRelPath: string;
  trademark: TrademarkCheck;
  quality: QualityCheck;
  aiDisclosure: MarketplaceAiDisclosure;
  safety: typeof MARKETPLACE_SAFETY;
  gateId: string;
  createdAt: string;
};

export type TptSamplesPipelineRun = {
  schemaVersion: 1;
  kind: typeof TPT_SAMPLES_PIPELINE_SCHEMA;
  runId: string;
  roadmapItem: typeof ROADMAP_ITEM;
  taskId?: string | null;
  draftCount: number;
  drafts: TptSampleDraft[];
  batchId: string;
  batchMemberGateIds: string[];
  outputRootRel: string;
  safety: typeof MARKETPLACE_SAFETY;
  uploadAttempted: false;
  createdAt: string;
};

/** Minimum printable pages (answer key counts for worksheets only). */
export const TPT_MIN_CONTENT_PAGES = 12 as const;

export type DefaultProductSpec = {
  productKind: TptProductKind;
  theme: string;
  title: string;
  subtitle?: string;
  contentPages: number;
};

export const DEFAULT_TPT_PRODUCTS: readonly DefaultProductSpec[] = [
  {
    productKind: "worksheets",
    theme: "equivalent_fractions",
    title: "Equivalent Fractions Practice Worksheets",
    subtitle: "Grades 3–5 — shade, compare, and number lines",
    contentPages: 14,
  },
  {
    productKind: "homeschool_pack",
    theme: "weekly_homeschool",
    title: "Weekly Homeschool Planner & Learning Log",
    subtitle: "Undated spreads for reading, science, and goals",
    contentPages: 14,
  },
  {
    productKind: "flashcards",
    theme: "prefix_suffix_vocab",
    title: "Prefix & Suffix Vocabulary Flashcards",
    subtitle: "Grades 4–6 — printable cut-and-fold cards",
    contentPages: 12,
  },
] as const;
