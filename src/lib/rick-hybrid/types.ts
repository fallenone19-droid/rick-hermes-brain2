/** Phase 12 — Cloud / Local Hybrid types */

export type HybridSignal =
  | "private"
  | "cheap"
  | "offline"
  | "powerful"
  | "specialized";

export type HybridDestination = "local" | "cloud";

export type HybridClassification = {
  task: string;
  signals: HybridSignal[];
  primarySignal: HybridSignal;
  destination: HybridDestination;
  confidence: "low" | "medium" | "high";
  rationale: string[];
  resultsLandInSharedVault: true;
  createdAt: string;
};

export type HybridPolicy = {
  id: string;
  title: string;
  rules: string[];
};

export type HybridDecision = {
  id: string;
  classification: HybridClassification;
  /** Model Manager route summary after destination pick. */
  modelId?: string;
  model?: string;
  lane?: string;
  neverPermanentlyTied: true;
  createdAt: string;
};

export type HybridSnapshot = {
  decisionCount: number;
  localCount: number;
  cloudCount: number;
  policies: HybridPolicy[];
  resultsLandInSharedVault: true;
  lastDecisionAt?: string;
};
