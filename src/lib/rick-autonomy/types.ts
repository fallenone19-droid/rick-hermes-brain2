/** Phase 13 — Autonomy System types */

export type AutonomyLevelId = 0 | 1 | 2 | 3 | 4 | 5;

export type AutonomyLevelName =
  | "Advisor"
  | "Assisted"
  | "Execute"
  | "Supervised"
  | "Bounded"
  | "Autonomous business operator";

export type AutonomyActionKind =
  | "advise"
  | "draft"
  | "reversible_local"
  | "consequential"
  | "business_loop"
  | "publish"
  | "spend"
  | "secrets"
  | "deploy";

export type AutonomyLevelDef = {
  level: AutonomyLevelId;
  name: AutonomyLevelName;
  summary: string;
  may: string[];
  forbidden: string[];
  escalateImportant: boolean;
};

export type AutonomyRecommendation = {
  task: string;
  recommendedLevel: AutonomyLevelId;
  recommendedName: AutonomyLevelName;
  actionKind: AutonomyActionKind;
  rationale: string[];
  escalateImportant: boolean;
  createdAt: string;
};

export type AutonomyGateResult = {
  action: string;
  actionKind: AutonomyActionKind;
  currentLevel: AutonomyLevelId;
  allowed: boolean;
  requiresEscalation: boolean;
  reason: string;
  createdAt: string;
};

export type AutonomyEscalation = {
  id: string;
  action: string;
  actionKind: AutonomyActionKind;
  fromLevel: AutonomyLevelId;
  reason: string;
  status: "open" | "resolved";
  createdAt: string;
};

export type AutonomyDecision = {
  id: string;
  kind: "set_level" | "recommend" | "gate" | "escalate";
  level: AutonomyLevelId;
  summary: string;
  createdAt: string;
};

export type AutonomyPolicy = {
  id: string;
  title: string;
  rules: string[];
};

export type AutonomySnapshot = {
  currentLevel: AutonomyLevelId;
  currentName: AutonomyLevelName;
  decisionCount: number;
  escalationOpenCount: number;
  escalateImportantAtL5: true;
  levels: AutonomyLevelDef[];
  lastDecisionAt?: string;
};
