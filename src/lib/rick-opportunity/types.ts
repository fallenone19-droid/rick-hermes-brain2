/** Phase 9 — Passive-Income Discovery / Opportunity Engine types */

export type OppStage =
  | "scan"
  | "collect"
  | "score"
  | "rank"
  | "challenge"
  | "experiment"
  | "dashboard"
  | "track";

export type OppLane =
  | "books"
  | "video"
  | "etsy"
  | "apps"
  | "websites"
  | "ai_services"
  | "other";

export type OppCandidate = {
  id: string;
  title: string;
  lane: OppLane;
  thesis: string;
  whyNotRandomList: string;
};

export type OppEvidence = {
  id: string;
  claim: string;
  source: string;
  credibility: "high" | "medium" | "low";
};

export type OppScores = {
  demand: number;
  competition: number;
  costToStart: number;
  repeatability: number;
  ipUpside: number;
  merchOrSpinoff: number;
  longTermScore: number;
  confidence: "low" | "medium" | "high";
  notes: string[];
};

export type RankedOpp = {
  candidateId: string;
  rank: number;
  longTermScore: number;
  oneLiner: string;
};

export type OppChallenge = {
  risks: string[];
  alternatives: string[];
  killCriteria: string[];
};

export type OppExperiment = {
  hypothesis: string;
  steps: string[];
  measure: string[];
  stopRules: string[];
  requiresMichaelL3: true;
};

export type OppDashboard = {
  topIds: string[];
  watchIds: string[];
  killedIds: string[];
  summary: string;
};

export type OppTrackPlan = {
  cadence: string;
  metrics: string[];
  nextReview: string;
};

export type OpportunityProject = {
  id: string;
  stage: OppStage;
  seedQuestion: string;
  lane?: string;
  candidates?: OppCandidate[];
  evidence?: OppEvidence[];
  scoresByCandidate?: Record<string, OppScores>;
  ranked?: RankedOpp[];
  challenge?: OppChallenge;
  experiment?: OppExperiment;
  dashboard?: OppDashboard;
  track?: OppTrackPlan;
  createdAt: string;
  updatedAt: string;
};
