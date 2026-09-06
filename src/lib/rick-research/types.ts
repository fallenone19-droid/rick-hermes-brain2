/** Phase 2 — Research & Market Intelligence types */

export type CredibilityTier = "high" | "medium" | "low" | "unknown";

export type ResearchSource = {
  id: string;
  name: string;
  url?: string;
  kind: "fixture" | "web" | "manual" | "queue";
  credibility: CredibilityTier;
  notes?: string;
};

export type CollectedDoc = {
  sourceId: string;
  title: string;
  url?: string;
  text: string;
  collectedAt: string;
  ok: boolean;
  error?: string;
};

export type ExtractedSignal = {
  key: string;
  value: string;
  sourceId: string;
  confidence: number; // 0-1
};

export type ScoreDimension =
  | "demand"
  | "competition"
  | "production_cost"
  | "rpm_potential"
  | "repeatability"
  | "ip_potential"
  | "merchandising"
  | "book_spinoff";

export type DimensionScore = {
  dimension: ScoreDimension;
  label: string; // High / Medium / Low / Very High / etc.
  score: number; // 0-10
  rationale: string;
  evidenceSourceIds: string[];
};

export type OpportunityCard = {
  niche: string;
  lane?: string;
  dimensions: DimensionScore[];
  longTermScore: number; // 0-10
  recommendation: string;
  confidence: "high" | "medium" | "low";
  sources: ResearchSource[];
  warnings: string[];
  createdAt: string;
};

export type ResearchRun = {
  id: string;
  question: string;
  lane?: string;
  mode: "fixture" | "live" | "mixed";
  docs: CollectedDoc[];
  signals: ExtractedSignal[];
  card: OpportunityCard;
  queueId?: string;
};
