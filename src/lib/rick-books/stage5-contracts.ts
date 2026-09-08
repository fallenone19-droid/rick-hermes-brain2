/**
 * Rick Books Stage 5 — Editorial System contracts.
 * EDITORIAL CHANGES != CANON AUTOMATICALLY.
 * Flow: DRAFT -> EDIT PROPOSAL -> VERIFY -> ACCEPT -> CANON UPDATE.
 * No editor may silently change canonical facts. Writer drafts / Editor
 * proposes / Verification checks — no self-approve.
 */
import type { ProvenanceRef } from "./contracts";

export type EditorialLifecycle =
  | "PROPOSED"
  | "VERIFYING"
  | "REPAIR_REQUIRED"
  | "VERIFIED"
  | "ACCEPTED"
  | "REJECTED";

export type EditType =
  | "DEVELOPMENTAL"
  | "STRUCTURAL"
  | "SCENE"
  | "LINE"
  | "COPY"
  | "DIALOGUE"
  | "PACING"
  | "CONTINUITY"
  | "STYLE"
  | "FACTUAL";

export type CanonImpact = "NONE" | "LOW" | "MEDIUM" | "HIGH";

export type EditorialIssueCode =
  | "PLOT_HOLE"
  | "MOTIVATION_GAP"
  | "WEAK_SCENE_PURPOSE"
  | "CHAPTER_OBJECTIVE_FAILURE"
  | "PACING_DRAG"
  | "PACING_RUSH"
  | "REPEATED_EXPOSITION"
  | "REPEATED_EMOTIONAL_BEAT"
  | "REPEATED_DESCRIPTION"
  | "DIALOGUE_SAMENESS"
  | "VOICE_DRIFT"
  | "POV_SHIFT"
  | "KNOWLEDGE_LEAK"
  | "TIMELINE_CONTRADICTION"
  | "WORLD_RULE_VIOLATION"
  | "TERMINOLOGY_DRIFT"
  | "UNRESOLVED_SETUP_PAYOFF"
  | "DROPPED_THREAD"
  | "HIGH_STAKES_UNSUPPORTED_CLAIM"
  | "STYLE_HOMOGENIZATION"
  | "OVER_EDITING"
  | "SELF_APPROVAL_FORBIDDEN"
  | "EMPTY_AFTER_TEXT"
  | string;

export type EditorialWorkerRole = "EDITOR" | "VERIFIER";

export type EditorialSafetyFlags = {
  autonomousPublishing: "DISABLED";
  kdp: "DISABLED";
  spend: "DISABLED";
  deploy: "DISABLED";
  fullBookOneShot: "DISABLED";
};

export const EDITORIAL_SAFETY_FLAGS: EditorialSafetyFlags = {
  autonomousPublishing: "DISABLED",
  kdp: "DISABLED",
  spend: "DISABLED",
  deploy: "DISABLED",
  fullBookOneShot: "DISABLED",
};

export type EditorialCanonSeparation = {
  proposalMutatesCanon: false;
  verifiedMutatesCanon: false;
  acceptedMayMutateCanon: true;
};

export const EDITORIAL_CANON_SEPARATION: EditorialCanonSeparation = {
  proposalMutatesCanon: false,
  verifiedMutatesCanon: false,
  acceptedMayMutateCanon: true,
};

export type EditorialInjectFlags = {
  plotHole?: boolean;
  motivationGap?: boolean;
  weakScenePurpose?: boolean;
  chapterObjectiveFailure?: boolean;
  pacingDrag?: boolean;
  pacingRush?: boolean;
  repeatExpo?: boolean;
  repeatEmo?: boolean;
  repeatDesc?: boolean;
  dialogueSameness?: boolean;
  voiceDrift?: boolean;
  povShift?: boolean;
  knowledgeLeak?: boolean;
  timelineConflict?: boolean;
  worldRule?: boolean;
  termDrift?: boolean;
  missedPayoff?: boolean;
  droppedThread?: boolean;
  highStakes?: boolean;
  styleHomogenization?: boolean;
  overEdit?: boolean;
};

export type EditorialSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type EditorialIssueStatus = "OPEN" | "RESOLVED";

export type EditorialIssue = {
  id: string;
  code: EditorialIssueCode;
  severity: EditorialSeverity;
  blocking: boolean;
  status: EditorialIssueStatus;
  detail: string;
  evidence: string[];
};

export type EditDecision = {
  decision: "ACCEPTED" | "REJECTED";
  reason: string;
  at: string;
  actor: string;
};

export type EditorialVerification = {
  id: string;
  proposalId: string;
  pass: {
    continuity: boolean;
    style: boolean;
    factual: boolean;
  };
  issues: EditorialIssue[];
  verifiedAt: string;
  verifierWorkerId: string;
};

export type EditorialRepairAttempt = {
  id: string;
  attemptNumber: number;
  beforeText: string;
  afterText: string;
  createdAt: string;
  editorWorkerId: string;
  bounded: boolean;
};

export type EditProposal = {
  id: string;
  runId: string;
  bibleId: string;
  bookId: string;
  type: EditType;
  reason: string;
  beforeText: string;
  afterText: string;
  spanRef: string;
  chapterNumber?: number;
  sceneId?: string;
  sceneDraftId?: string;
  chapterDraftId?: string;
  canonImpact: CanonImpact;
  confidence: number;
  lifecycle: EditorialLifecycle;
  editorWorkerId: string;
  verifierWorkerId?: string;
  verification?: EditorialVerification;
  issues: EditorialIssue[];
  decision?: EditDecision;
  manuscriptVersion: number;
  bibleVersion: number;
  hashes: {
    before: string;
    after: string;
    proposal: string;
  };
  provenance: ProvenanceRef[];
  createdAt: string;
  updatedAt: string;
  repairHistory: EditorialRepairAttempt[];
  safety: EditorialSafetyFlags;
  canonSeparation: EditorialCanonSeparation;
};

export type EditorialRunStatus =
  | "PENDING"
  | "RUNNING"
  | "AWAITING_VERIFY"
  | "AWAITING_ACCEPT"
  | "COMPLETE"
  | "BLOCKED"
  | "FAILED";

export type EditorialRun = {
  id: string;
  bibleId: string;
  bookId: string;
  status: EditorialRunStatus;
  layersRequested: EditType[];
  proposalIds: string[];
  manuscriptVersion: number;
  bibleVersion: number;
  openIssueCount: number;
  acceptedCount: number;
  rejectedCount: number;
  createdAt: string;
  updatedAt: string;
  provenance: ProvenanceRef[];
  safety: EditorialSafetyFlags;
  canonSeparation: EditorialCanonSeparation;
  notes: string[];
};
