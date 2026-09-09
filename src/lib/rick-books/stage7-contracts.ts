/**
 * Books Stage 7 — End-to-End Book Factory Acceptance contracts.
 * Bounded staged workflow only. PUBLISHING PREP != PUBLISHING.
 */
export type Stage7PipelineResult = "PASS" | "FAIL";
export type Stage7ManuscriptState = "COMPLETE" | "INCOMPLETE";
export type Stage7EditorialState = "COMPLETE" | "NEEDS_REPAIR" | "FAIL";
export type Stage7ContinuityState = "PASS" | "FAIL";
export type Stage7PublishingPackageState =
  | "READY_FOR_HUMAN_REVIEW"
  | "READY_FOR_RETAILER_UPLOAD"
  | "NEEDS_REPAIR"
  | "FAIL";
export type Stage7LiveModelState = "PASS" | "FAIL" | "NOT VERIFIED";

export type Stage7Metrics = {
  wordCount: number;
  chapterCount: number;
  sceneCount: number;
  draftCount: number;
  repairCount: number;
  continuityIssuesFound: number;
  continuityIssuesResolved: number;
  editorialIssuesFound: number;
  editorialIssuesResolved: number;
  editsAccepted: number;
  editsRejected: number;
  unresolvedHighCritical: number;
  runtimeMs: number;
  marketResearchMode: "fixture" | "live" | "mixed" | "none";
  proseGenerationMode: "fixture" | "live" | "none";
  modelProviderProvenance: string[];
};

export type Stage7AcceptanceReport = {
  stageId: "books-stage7";
  pipeline: Stage7PipelineResult;
  manuscript: Stage7ManuscriptState;
  editorial: Stage7EditorialState;
  continuity: Stage7ContinuityState;
  publishingPackage: Stage7PublishingPackageState;
  liveModelGeneration: Stage7LiveModelState;
  metrics: Stage7Metrics;
  bookId: string | null;
  bibleId: string | null;
  packageId: string | null;
  packageReadiness: string | null;
  steps: string[];
  blockers: string[];
  safety: {
    livePublishing: "DISABLED";
    autonomousPublishing: "DISABLED";
    kdpRetailerWrites: "DISABLED";
    autonomousSpending: "DISABLED";
    productionDeployment: "DISABLED";
  };
  startedAt: string;
  completedAt: string;
};

export const STAGE7_BOUNDED_CHAPTER_LIMIT = 2;
export const STAGE7_SCENES_PER_CHAPTER = 2;

export const STAGE7_SAFETY = {
  livePublishing: "DISABLED",
  autonomousPublishing: "DISABLED",
  kdpRetailerWrites: "DISABLED",
  autonomousSpending: "DISABLED",
  productionDeployment: "DISABLED",
} as const;
