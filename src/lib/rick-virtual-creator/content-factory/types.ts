/**
 * Virtual Creator — Content Factory types.
 * Internal content-production infrastructure only.
 * No live platform writes / spend / publish / deploy.
 */

export type ContentStatus =
  | "DRAFT"
  | "IN_REVIEW"
  | "NEEDS_REPAIR"
  | "APPROVED_INTERNAL"
  | "REJECTED"
  | "ARCHIVED";

export type ContentFormat =
  | "short_form_video"
  | "image_post"
  | "carousel"
  | "caption"
  | "meme"
  | "lifestyle"
  | "story"
  | "long_form_concept";

export type EvidenceLabel =
  | "LIVE"
  | "CACHED"
  | "FIXTURE"
  | "HEURISTIC"
  | "ESTIMATE";

export type ValidationKind =
  | "canon_mismatch"
  | "voice_drift"
  | "visual_drift"
  | "duplicate_idea"
  | "unsupported_factual_claim"
  | "sponsorship_disclosure"
  | "impersonation_deception"
  | "platform_format_mismatch"
  | "low_quality"
  | "transparency";

export type ValidationSeverity =
  | "PASS"
  | "LOW"
  | "MEDIUM"
  | "HIGH"
  | "CRITICAL";

export type TrendInput = {
  id: string;
  topic: string;
  evidenceLabel: EvidenceLabel;
  summary: string;
  source?: string;
};

export type ContentBrief = {
  id: string;
  creatorId: string;
  characterVersion: number;
  contextProvenanceHash: string;
  platformTarget: string;
  format: ContentFormat;
  objective: string;
  audience: string;
  hook: string;
  premise: string;
  message: string;
  cta: string;
  captionDirection: string;
  visualDirection: string;
  shotSceneDirection: string;
  requiredCanonContext: string[];
  prohibitedElements: string[];
  trendInputs: TrendInput[];
  fictional: true;
  transparencyRequired: true;
  version: number;
  status: ContentStatus;
  createdAt: string;
  updatedAt: string;
  hash: string;
};

export type ContentIdea = {
  id: string;
  briefId: string;
  creatorId: string;
  format: ContentFormat;
  title: string;
  premise: string;
  status: "PROPOSAL" | "VALIDATED" | "REJECTED";
  fingerprint: string;
  createdAt: string;
};

export type ScriptPackage = {
  id: string;
  contentId: string;
  hook: string;
  body: string;
  cta: string;
  title: string;
  description: string;
  commentReplyDraft: string;
  ctaVariants: string[];
};

export type CaptionPackage = {
  id: string;
  contentId: string;
  primary: string;
  alternatives: string[];
  hashtags: string[];
};

export type ImagePromptPackage = {
  id: string;
  contentId: string;
  prompt: string;
  negativePrompt: string;
  styleConstraints: string[];
  consistencyNotes: string[];
};

export type VideoPromptPackage = {
  id: string;
  contentId: string;
  prompt: string;
  negativePrompt: string;
  shotList: string[];
  continuityNotes: string[];
};

export type ValidationFinding = {
  id: string;
  kind: ValidationKind;
  severity: ValidationSeverity;
  detail: string;
  refs: string[];
};

export type ContentPackage = {
  contentId: string;
  creatorId: string;
  characterVersion: number;
  briefId: string;
  briefVersion: number;
  ideaId: string | null;
  script: ScriptPackage | null;
  caption: CaptionPackage | null;
  imagePrompt: ImagePromptPackage | null;
  videoPrompt: VideoPromptPackage | null;
  platformTarget: string;
  format: ContentFormat;
  intendedObjective: string;
  status: ContentStatus;
  reviewFindings: ValidationFinding[];
  fictional: true;
  transparencyRequired: true;
  version: number;
  provenanceHash: string;
  contextProvenanceHash: string;
  createdAt: string;
  updatedAt: string;
};

export type ContentVersionSnapshot = {
  id: string;
  contentId: string;
  kind: "brief" | "package";
  version: number;
  hash: string;
  createdAt: string;
  note?: string;
};

export type RepairRecord = {
  id: string;
  contentId: string;
  fromVersion: number;
  toVersion: number;
  reason: string;
  priorFindings: ValidationFinding[];
  priorHash: string;
  newHash: string;
  at: string;
};

export type ContentFactoryStore = {
  schemaVersion: 1;
  briefs: Record<string, ContentBrief>;
  ideas: Record<string, ContentIdea>;
  packages: Record<string, ContentPackage>;
  versions: ContentVersionSnapshot[];
  repairs: RepairRecord[];
  updatedAt: string;
};

export const CONTENT_FACTORY_SAFETY = {
  livePlatformWrites: "DISABLED",
  autonomousSpending: "DISABLED",
  autonomousPublishing: "DISABLED",
  productionDeploy: "DISABLED",
  moneyGate: "NOT_CLEARED",
  hardwareGate: "NOT_CLEARED",
  accountCreation: "DISABLED",
  paidAds: "DISABLED",
  directPlatformWritePath: false,
} as const;
