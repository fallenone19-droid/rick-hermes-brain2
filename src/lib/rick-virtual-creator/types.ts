/**
 * Virtual Creator — Character Engine types.
 * Fictional character-system only. No live platform writes / spend / deploy.
 */

export type CharacterStatus =
  | "DRAFT"
  | "IN_REVIEW"
  | "CANONICAL"
  | "NEEDS_REPAIR"
  | "ARCHIVED";

export type ConsistencySeverity =
  | "PASS"
  | "LOW"
  | "MEDIUM"
  | "HIGH"
  | "CRITICAL";

export type ConsistencyKind =
  | "visual_drift"
  | "personality_drift"
  | "voice_drift"
  | "biography_contradiction"
  | "timeline_conflict";

export type CharacterIdentity = {
  id: string;
  name: string;
  fictional: true;
  transparencyRequired: boolean;
  ageBand: "adult";
  personality: string[];
  interests: string[];
  background: string;
  speakingStyle: string;
  humorStyle: string;
  values: string[];
  audience: string;
  contentThemes: string[];
  status: CharacterStatus;
  version: number;
  updatedAt: string;
};

export type VisualBible = {
  characterId: string;
  version: number;
  face: string;
  hair: string;
  clothing: string;
  makeupAccessories: string;
  bodyPose: string;
  motifs: string[];
  imageDescriptors: string[];
  negativeConstraints: string[];
  updatedAt: string;
};

export type VoiceBible = {
  characterId: string;
  version: number;
  vocabulary: string[];
  sentenceStyle: string;
  captionStyle: string;
  replyStyle: string;
  catchphrases: string[];
  toneBoundaries: string[];
  bannedBehaviors: string[];
  updatedAt: string;
};

export type CanonFact = {
  id: string;
  key: string;
  value: string;
  category:
    | "fact"
    | "relationship"
    | "location"
    | "preference"
    | "history"
    | "timeline";
  version: number;
  createdAt: string;
};

export type CharacterCanon = {
  characterId: string;
  version: number;
  facts: CanonFact[];
  contradictions: Array<{ factIdA: string; factIdB: string; detail: string }>;
  retcons: Array<{
    factId: string;
    priorValue: string;
    reason: string;
    at: string;
  }>;
  updatedAt: string;
};

export type ConsistencyFinding = {
  id: string;
  kind: ConsistencyKind;
  severity: ConsistencySeverity;
  detail: string;
  refs: string[];
};

export type ContentContextPackage = {
  characterId: string;
  purpose: string;
  includedCanonFactIds: string[];
  visualDescriptorSummary: string[];
  voiceBoundarySummary: string[];
  characterVersion: number;
  canonVersion: number;
  visualVersion: number;
  voiceVersion: number;
  provenanceHash: string;
  createdAt: string;
};

export type VersionSnapshot = {
  id: string;
  characterId: string;
  kind: "character" | "canon" | "visual" | "voice";
  version: number;
  hash: string;
  createdAt: string;
  note?: string;
};

export type CharacterStore = {
  schemaVersion: 1;
  characters: Record<string, CharacterIdentity>;
  visualBibles: Record<string, VisualBible>;
  voiceBibles: Record<string, VoiceBible>;
  canons: Record<string, CharacterCanon>;
  versions: VersionSnapshot[];
  updatedAt: string;
};

export const CHARACTER_ENGINE_SAFETY = {
  livePlatformWrites: "DISABLED",
  autonomousSpending: "DISABLED",
  autonomousPublishing: "DISABLED",
  productionDeploy: "DISABLED",
  moneyGate: "NOT_CLEARED",
  hardwareGate: "NOT_CLEARED",
  contentFactoryEnabled: false,
  accountCreation: "DISABLED",
  paidAds: "DISABLED",
} as const;
