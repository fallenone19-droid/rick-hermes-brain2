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
  /** Only steps that really ran. Empty when nothing recorded which model was used. */
  modelSteps: {
    step: string;
    model: string;
    location: "local" | "cloud";
    /** null = not known (never filled in from a guess) */
    costTier: CostTier | null;
    premiumRequested: boolean | null;
  }[];
  pipelineId: string | null;
  /** These four are null unless a person or a real record said so; a missing flag is "not recorded", not "no". */
  oneOffScript: boolean | null;
  usedFreeTools: string[] | null;
  promptCacheReuse: boolean | null;
  scheduledNightBatch: boolean | null;
  /** Where the line came from: a real worker job record, a real inspection, or typed in by a person. */
  source?: "worker_job" | "inspector" | "manual";
  /** Real minutes the worker run took (finished_at minus started_at). */
  workerMinutes?: number | null;
  /** Final state of the worker job (SUCCEEDED, CANCELLED, FAILED_TERMINAL, ...). */
  jobState?: string;
  /** Real Claude usage of an inspection, at list price (the plan is flat-rate, so this is not a bill). */
  inspectorUsd?: number | null;
  inspectorTokens?: number | null;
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
  /** Totals read from real records (worker job times, inspection usage). Null parts are left out, never estimated. */
  realTotals: { workerRuns: number; workerMinutes: number; failedOrCancelledRuns: number; failedOrCancelledMinutes: number; inspections: number; inspectorUsdListPrice: number; inspectorTokens: number };
  proposals: SavingsProposal[];
  note: string;
};

/** ADVICE ONLY: nothing in routing calls this; it answers "what would be the cheapest adequate model for this step". */
export type StepModelRecommendation = {
  advisoryOnly: true;
  model: string;
  modelId: string;
  location: "local" | "cloud";
  costTier: CostTier;
  lane: string;
  reason: string;
  premiumEscalation: boolean;
};
