/**
 * Rick Books Stage 4 — Drafting Factory contracts.
 * DRAFT != CANON. Only ACCEPTED_CANON may mutate Stage 3 bible/canon.
 */

import type { IssueSeverity, IssueStatus } from "./stage3-contracts";
import type { EvidenceClass, ProvenanceRef } from "./contracts";

export type DraftLifecycle =
  | "PLANNED_SCENE"
  | "DRAFTING"
  | "DRAFT_PROPOSAL"
  | "VERIFYING"
  | "REPAIR_REQUIRED"
  | "VERIFIED_DRAFT"
  | "ACCEPTED_CANON"
  | "REJECTED";

export type DraftIssueCode =
  | "CHARACTER_FACT_CONFLICT"
  | "KNOWLEDGE_LEAK"
  | "POV_VIOLATION"
  | "TIMELINE_CONFLICT"
  | "DEAD_CHARACTER_APPEARANCE"
  | "WORLD_RULE_VIOLATION"
  | "DROPPED_THREAD"
  | "MISSED_PAYOFF"
  | "TERMINOLOGY_DRIFT"
  | "STYLE_DRIFT"
  | "CHARACTER_VOICE_DRIFT"
  | "RESEARCH_CONTRADICTION"
  | "HIGH_STAKES_UNVERIFIED"
  | "REPEATED_EXPOSITION"
  | "REPEATED_DESCRIPTION"
  | "REPEATED_EMOTIONAL_BEAT"
  | "REPETITIVE_DIALOGUE"
  | "FILLER"
  | "ABRUPT_PACING"
  | "SCENE_OBJECTIVE_FAILURE"
  | "CHAPTER_OBJECTIVE_FAILURE"
  | "CLUE_FAIRNESS_FAIL"
  | string;

export type DraftWorkerRole = "WRITER" | "VERIFIER";

export type DraftSafetyFlags = {
  autonomousPublishing: "DISABLED";
  kdp: "DISABLED";
  spend: "DISABLED";
  deploy: "DISABLED";
  fullBookOneShot: "DISABLED";
};

export const DRAFT_SAFETY_FLAGS: DraftSafetyFlags = {
  autonomousPublishing: "DISABLED",
  kdp: "DISABLED",
  spend: "DISABLED",
  deploy: "DISABLED",
  fullBookOneShot: "DISABLED",
};

export type DraftCanonSeparation = {
  proposalMutatesCanon: false;
  verifiedMutatesCanon: false;
  acceptedMayMutateCanon: true;
};

export const DRAFT_CANON_SEPARATION: DraftCanonSeparation = {
  proposalMutatesCanon: false,
  verifiedMutatesCanon: false,
  acceptedMayMutateCanon: true,
};

export type DraftInjectFlags = {
  leak?: boolean;
  pov?: boolean;
  dead?: boolean;
  timeline?: boolean;
  world?: boolean;
  term?: boolean;
  style?: boolean;
  voice?: boolean;
  research?: boolean;
  highStakes?: boolean;
  repeatExpo?: boolean;
  repeatDesc?: boolean;
  repeatEmo?: boolean;
  repeatDialogue?: boolean;
  filler?: boolean;
  abrupt?: boolean;
  noObjective?: boolean;
  droppedThread?: boolean;
  missedPayoff?: boolean;
  clueUnfair?: boolean;
  /** Temporarily mutate a bible copy for runAllContinuityChecks — never persist */
  continuityMutateCopy?: boolean;
};

export type ScenePlan = {
  id: string;
  bibleId: string;
  bookId: string;
  chapterNumber: number;
  sceneId: string;
  objective: string;
  beats: string[];
  characters: string[];
  location: string;
  pov: string;
  constraints: string[];
  version: number;
  createdAt: string;
  updatedAt: string;
  provenance: ProvenanceRef[];
};

export type DraftIssue = {
  id: string;
  code: DraftIssueCode;
  severity: IssueSeverity;
  status: IssueStatus;
  title: string;
  explanation: string;
  proposedFix: string;
  blocking: boolean;
};

export type DraftProposal = {
  id: string;
  sceneDraftId: string;
  prose: string;
  version: number;
  createdAt: string;
  writerWorkerId: string;
  provenance: ProvenanceRef[];
};

export type DraftVerification = {
  id: string;
  sceneDraftId?: string;
  chapterDraftId?: string;
  ok: boolean;
  lifecycle: DraftLifecycle;
  issues: DraftIssue[];
  blocking: boolean;
  verifierWorkerId: string;
  writerWorkerId: string;
  createdAt: string;
  checks: Array<{ id: string; ok: boolean; detail: string; code?: DraftIssueCode }>;
};

export type RepairAttempt = {
  id: string;
  sceneDraftId?: string;
  chapterDraftId?: string;
  attemptNumber: number;
  beforeProse: string;
  afterProse: string;
  createdAt: string;
  writerWorkerId: string;
  bounded: boolean;
};

export type SceneDraft = {
  id: string;
  bibleId: string;
  bookId: string;
  chapterNumber: number;
  sceneId: string;
  planId: string;
  lifecycle: DraftLifecycle;
  prose: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  provenance: ProvenanceRef[];
  idempotencyKey: string;
  writerWorkerId: string;
  verifierWorkerId?: string;
  workerRole: DraftWorkerRole;
  repairCount: number;
  maxRepairs: number;
  draftRunId: string;
  proposal?: DraftProposal;
  verification?: DraftVerification;
  repairs: RepairAttempt[];
  issues: DraftIssue[];
  inject?: DraftInjectFlags;
  source: EvidenceClass;
  safety: DraftSafetyFlags;
  canonSeparation: DraftCanonSeparation;
};

export type ChapterDraft = {
  id: string;
  bibleId: string;
  bookId: string;
  chapterNumber: number;
  sceneDraftIds: string[];
  sceneIds: string[];
  lifecycle: DraftLifecycle;
  manuscriptText: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  provenance: ProvenanceRef[];
  idempotencyKey: string;
  writerWorkerId: string;
  verifierWorkerId?: string;
  workerRole: DraftWorkerRole;
  repairCount: number;
  maxRepairs: number;
  draftRunId: string;
  verification?: DraftVerification;
  repairs: RepairAttempt[];
  issues: DraftIssue[];
  source: EvidenceClass;
  safety: DraftSafetyFlags;
  canonSeparation: DraftCanonSeparation;
};

export type DraftRun = {
  id: string;
  bibleId: string;
  bookId: string;
  chapterNumber?: number;
  sceneId?: string;
  kind: "SCENE" | "CHAPTER";
  lifecycle: DraftLifecycle;
  sceneDraftIds: string[];
  chapterDraftIds: string[];
  version: number;
  createdAt: string;
  updatedAt: string;
  provenance: ProvenanceRef[];
  idempotencyKey: string;
  writerWorkerId: string;
  verifierWorkerId?: string;
  workerRole: DraftWorkerRole;
  repairCount: number;
  maxRepairs: number;
  safety: DraftSafetyFlags;
  canonSeparation: DraftCanonSeparation;
  notes: string[];
};

/** Stage 4 context view — prose flags ENABLED for factory tools only */
export type Stage4DraftingContext = {
  bookId: string;
  bibleId: string;
  chapterId: string;
  sceneId?: string;
  chapterPlan: string;
  relevantCanon: import("./stage3-contracts").ContextItem[];
  characterStates: import("./stage3-contracts").ContextItem[];
  knowledgeStates: import("./stage3-contracts").ContextItem[];
  relationshipStates: import("./stage3-contracts").ContextItem[];
  location: import("./stage3-contracts").ContextItem[];
  timeline: import("./stage3-contracts").ContextItem[];
  threads: import("./stage3-contracts").ContextItem[];
  setupsPayoffs: import("./stage3-contracts").ContextItem[];
  styleRules: import("./stage3-contracts").ContextItem[];
  voiceRules: import("./stage3-contracts").ContextItem[];
  researchFacts: import("./stage3-contracts").ContextItem[];
  openQuestions: import("./stage3-contracts").ContextItem[];
  continuityWarnings: import("./stage3-contracts").ContextItem[];
  tokenBudget: import("./stage3-contracts").DraftingContextPackage["tokenBudget"];
  chapterProse: "ENABLED";
  sceneProse: "ENABLED";
  stage: 4;
};
