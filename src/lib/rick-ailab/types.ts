/** Phase 10 — AI Lab types */

export type AiLabStage =
  | "problem"
  | "research"
  | "requirements"
  | "model"
  | "data"
  | "approach"
  | "train_plan"
  | "evaluate"
  | "deploy_plan"
  | "monitor";

export type AiApproach = "rag" | "finetune" | "train" | "hybrid";

export type AiLabProblem = {
  title: string;
  problemStatement: string;
  users: string[];
  successLooksLike: string[];
  nonGoals: string[];
};

export type AiLabResearch = {
  questions: string[];
  findings: string[];
  confidence: "low" | "medium" | "high";
  notes: string[];
};

export type AiLabRequirements = {
  functional: string[];
  nonFunctional: string[];
  constraints: string[];
  acceptanceTests: string[];
};

export type AiLabModelChoice = {
  primary: string;
  fallbacks: string[];
  whereItRuns: "cloud" | "local" | "hybrid";
  rationale: string[];
  deferToPhase11Router: true;
};

export type AiLabDataPlan = {
  sources: string[];
  corpusNotes: string[];
  privacy: string[];
  vaultPath: string;
};

export type AiLabApproachPlan = {
  approach: AiApproach;
  why: string[];
  pipelineSteps: string[];
};

export type AiLabTrainPlan = {
  steps: string[];
  compute: string;
  fixtureMode: true;
  artifacts: string[];
  vaultPath: string;
};

export type AiLabEvaluation = {
  metrics: string[];
  fixtures: string[];
  passBar: string[];
  resultsSummary: string;
  vaultPath: string;
};

export type AiLabDeployPlan = {
  steps: string[];
  requiresMichaelL3: true;
  readyToDeploy: false;
  rollback: string[];
  vaultPath: string;
};

export type AiLabMonitorPlan = {
  signals: string[];
  driftChecks: string[];
  reviewCadence: string;
};

export type AiLabProject = {
  id: string;
  stage: AiLabStage;
  seed: string;
  domain?: string;
  problem?: AiLabProblem;
  research?: AiLabResearch;
  requirements?: AiLabRequirements;
  model?: AiLabModelChoice;
  data?: AiLabDataPlan;
  approachPlan?: AiLabApproachPlan;
  trainPlan?: AiLabTrainPlan;
  evaluation?: AiLabEvaluation;
  deployPlan?: AiLabDeployPlan;
  monitor?: AiLabMonitorPlan;
  createdAt: string;
  updatedAt: string;
};
