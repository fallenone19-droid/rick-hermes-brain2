import type { ROADMAP_ITEM } from "./contracts";

export type CostTier = "free" | "low" | "medium" | "high";

export type FinishedProductCostLine = {
  schemaVersion: 1;
  roadmapItem: typeof ROADMAP_ITEM;
  recordedAt: string;
  productId: string;
  productKind: string;
  title: string;
  units: number;
  /** null = unknown — never invent dollars */
  estimatedUsd: number | null;
  breakdown: {
    apiUsd: number | null;
    platformFeesUsd: number | null;
    humanMinutes: number | null;
    notes: string;
  };
  modelSteps: {
    step: string;
    model: string;
    location: "local" | "cloud";
    costTier: CostTier;
    premiumRequested: boolean;
  }[];
  pipelineId: string | null;
  oneOffScript: boolean;
  usedFreeTools: string[];
  promptCacheReuse: boolean;
  scheduledNightBatch: boolean;
};

export type SavingsProposal = {
  id: string;
  priority: "high" | "medium" | "low";
  title: string;
  detail: string;
  evidence: string;
};

export type MonthlyCostEfficiencyReport = {
  schemaVersion: 1;
  kind: "rick_cost_efficiency_monthly_v1";
  roadmapItem: typeof ROADMAP_ITEM;
  month: string;
  generatedAt: string;
  linesRead: number;
  productsTracked: number;
  estimatedUsdKnown: number | null;
  proposals: SavingsProposal[];
  note: string;
};

export type StepModelRecommendation = {
  model: string;
  modelId: string;
  location: "local" | "cloud";
  costTier: CostTier;
  lane: string;
  reason: string;
  premiumEscalation: boolean;
};
