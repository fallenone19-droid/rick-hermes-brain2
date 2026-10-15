/**
 * KDP activity / puzzle book pipeline — contracts.
 * Draft packages only — live KDP / publish remain DISABLED.
 */
export const ACTIVITY_BOOK_PIPELINE_SCHEMA = "rick_activity_book_pipeline_v1" as const;

export const ROADMAP_ITEM = "michael-income-activity-book-pipeline-a98beb" as const;

export const KDP_SAFETY = {
  livePublish: "DISABLED" as const,
  liveUpload: "DISABLED" as const,
  retailerWrites: "DISABLED" as const,
};

/** KDP common trim — 8.5×11 in, points at 72 dpi */
export const TRIM_POINTS = { width: 612, height: 792 } as const;

export type PuzzleKind =
  | "maze"
  | "word_search"
  | "sudoku"
  | "dot_to_dot"
  | "crossword";

export type ContentProvenance = "self_made" | "fixture";

export type BlockedContentProvider =
  | "openai"
  | "anthropic"
  | "ollama_cloud"
  | "premium_cloud"
  | "cursor_cloud";

export type PuzzlePageAsset = {
  pageNumber: number;
  puzzleKind: PuzzleKind;
  isAnswerKey: boolean;
  provenance: ContentProvenance;
  svgRelPath: string;
  contentSha256: string;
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

export type KdpAiDisclosure = {
  schemaVersion: 1;
  aiGeneratedImages: boolean;
  aiGeneratedText: boolean;
  humanEdited: boolean;
  productionContentPolicy: "procedural_code_only";
  disclosureStatement: string;
  recordedAt: string;
};

export type ActivityBookDraft = {
  schemaVersion: 1;
  draftId: string;
  theme: string;
  audience: "kids" | "adults" | "family";
  title: string;
  subtitle?: string | null;
  puzzleKinds: PuzzleKind[];
  pageCount: number;
  pages: PuzzlePageAsset[];
  interiorPdfRelPath: string;
  coverPdfRelPath: string;
  answerKeyPageCount: number;
  trademark: TrademarkCheck;
  aiDisclosure: KdpAiDisclosure;
  safety: typeof KDP_SAFETY;
  gateId: string;
  createdAt: string;
};

export type ActivityBookPipelineRun = {
  schemaVersion: 1;
  kind: typeof ACTIVITY_BOOK_PIPELINE_SCHEMA;
  runId: string;
  roadmapItem: typeof ROADMAP_ITEM;
  taskId?: string | null;
  draftCount: number;
  drafts: ActivityBookDraft[];
  batchId: string;
  batchMemberGateIds: string[];
  outputRootRel: string;
  safety: typeof KDP_SAFETY;
  publishAttempted: false;
  createdAt: string;
};

export type DefaultDraftSpec = {
  theme: string;
  title: string;
  subtitle?: string;
  audience: ActivityBookDraft["audience"];
  puzzleKinds: PuzzleKind[];
};

export const DEFAULT_DRAFT_SPECS: readonly DefaultDraftSpec[] = [
  {
    theme: "kids_playground",
    title: "Kids Puzzle Playground",
    subtitle: "Draft — mazes, word search & dot-to-dot",
    audience: "kids",
    puzzleKinds: ["maze", "word_search", "dot_to_dot"],
  },
  {
    theme: "adults_calm",
    title: "Adult Puzzle Break",
    subtitle: "Draft — sudoku & crosswords",
    audience: "adults",
    puzzleKinds: ["sudoku", "crossword", "word_search"],
  },
  {
    theme: "family_game_night",
    title: "Family Game Night Puzzles",
    subtitle: "Draft — all-ages sampler",
    audience: "family",
    puzzleKinds: ["maze", "sudoku", "crossword", "word_search", "dot_to_dot"],
  },
] as const;
