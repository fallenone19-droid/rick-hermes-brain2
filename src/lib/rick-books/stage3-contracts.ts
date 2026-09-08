/**
 * Rick Books Stage 3 — Book Bible & Long-Form Continuity contracts.
 * Continuity memory only. No chapter/scene prose · no manuscript · no KDP.
 */

import type {
  ConfidenceBand,
  EvidenceClass,
  ProvenanceRef,
} from "./contracts";

export type CanonEntryType =
  | "CHARACTER"
  | "RELATIONSHIP"
  | "LOCATION"
  | "WORLD_RULE"
  | "TIMELINE"
  | "PLOT_FACT"
  | "KNOWLEDGE_FACT"
  | "CLUE"
  | "RED_HERRING"
  | "SETUP"
  | "PAYOFF"
  | "THEME"
  | "TERMINOLOGY"
  | "STYLE_RULE"
  | "RESEARCH_FACT"
  | "SERIES_FACT"
  | string;

export type CanonFactStatus =
  | "CONFIRMED"
  | "INFERRED"
  | "UNKNOWN"
  | "CONFLICTED"
  | "SUPERSEDED";

export type CanonOrigin =
  | "BLUEPRINT"
  | "MICHAEL_DECISION"
  | "RESEARCH"
  | "CHAPTER_ACCEPTANCE"
  | "SCENE_ACCEPTANCE"
  | "RETCON"
  | "DERIVED"
  | "EDITORIAL_ACCEPTANCE";

export type BookBibleStatus =
  | "DRAFT"
  | "VERIFYING"
  | "NEEDS_INPUT"
  | "READY_FOR_REVIEW"
  | "APPROVED"
  | "READY_FOR_DRAFTING_FACTORY";

export type ContinuityScore =
  | "STRONG"
  | "ACCEPTABLE"
  | "NEEDS_WORK"
  | "BLOCKED";

export type IssueSeverity = "INFO" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type IssueStatus =
  | "OPEN"
  | "ACKNOWLEDGED"
  | "RESOLVED"
  | "INTENTIONAL_EXCEPTION"
  | "DEFERRED";

export type PlotThreadStatus =
  | "OPEN"
  | "ACTIVE"
  | "DORMANT"
  | "RESOLVED"
  | "ABANDONED_INTENTIONALLY"
  | "BROKEN";

export type SetupPayoffStatus =
  | "PLANNED"
  | "SET_UP"
  | "PAID_OFF"
  | "MISSED"
  | "BROKEN";

export type RetconStatus =
  | "PROPOSED"
  | "APPROVED"
  | "REJECTED"
  | "APPLIED";

export type OpenQuestionStatus =
  | "OPEN"
  | "NEEDS_MICHAEL"
  | "NEEDS_RESEARCH"
  | "PLANNED_LATER"
  | "RESOLVED";

export type FactDomain = "STORY_CANON" | "REAL_WORLD_FACT";

export type DraftCanonGate =
  | "DRAFT_PROPOSAL"
  | "VERIFIED_DRAFT"
  | "ACCEPTED_CANON";

export type ContextPriority =
  | "MUST_INCLUDE"
  | "SHOULD_INCLUDE"
  | "OPTIONAL"
  | "OMIT";

export type AliveStatus = "ALIVE" | "DEAD" | "UNKNOWN";

export type QualitativeBand =
  | "NONE"
  | "LOW"
  | "MODERATE"
  | "HIGH"
  | "EXTREME"
  | "UNKNOWN";

export type ContinuityIssueCode =
  | "CHARACTER_FACT_CONFLICT"
  | "KNOWLEDGE_LEAK"
  | "TIMELINE_CONFLICT"
  | "DEAD_CHARACTER_APPEARANCE"
  | "POTENTIAL_DROPPED_THREAD"
  | "MISSED_PAYOFF"
  | "WORLD_RULE_VIOLATION"
  | "POV_KNOWLEDGE_VIOLATION"
  | "TERMINOLOGY_CONFLICT"
  | "RELATIONSHIP_CONFLICT"
  | "LOCATION_CONFLICT"
  | "STYLE_DRIFT"
  | "RESEARCH_UNVERIFIED"
  | "HIGH_STAKES_UNVERIFIED"
  | "CLUE_FAIRNESS_FAIL"
  | "CANON_CONFLICT"
  | string;

/** Shared identity + provenance envelope for Stage 3 objects */
export type ContinuityMeta = {
  id: string;
  bookId: string;
  blueprintId: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  source: EvidenceClass;
  status: string;
  confidence: ConfidenceBand;
  provenance: ProvenanceRef[];
  affectedChapters: number[];
  affectedScenes: string[];
  michaelDecisions: string[];
  unknowns: string[];
};

export type CanonProvenance = {
  origin: CanonOrigin;
  sourceRef: string;
  timestamp: string;
};

export type CanonFact = ContinuityMeta & {
  entryType: CanonEntryType;
  key: string;
  value: string;
  factStatus: CanonFactStatus;
  domain: FactDomain;
  canonProvenance: CanonProvenance;
  supersededBy?: string;
};

export type CanonEntry = ContinuityMeta & {
  entryType: CanonEntryType;
  label: string;
  summary: string;
  factIds: string[];
  domain: FactDomain;
};

export type CharacterStateChange = {
  id: string;
  before: string;
  event: string;
  after: string;
  chapter?: number;
  sceneId?: string;
  source: CanonOrigin;
  at: string;
};

export type CharacterState = ContinuityMeta & {
  characterKey: string;
  workingName: string;
  aliases: string[];
  age?: string;
  appearance: string;
  role: string;
  goals: string[];
  motivations: string[];
  fears: string[];
  needs: string[];
  wounds: string[];
  strengths: string[];
  flaws: string[];
  secrets: string[];
  relationships: string[];
  location?: string;
  physicalCondition: string;
  emotionalState: string;
  resources: string[];
  possessions: string[];
  knowledge: string[];
  beliefs: string[];
  misbeliefs: string[];
  alive: AliveStatus;
  arcState: string;
  voiceMarkers: string[];
  history: CharacterStateChange[];
};

export type CharacterKnowledgeState = ContinuityMeta & {
  characterKey: string;
  factKey: string;
  fact: string;
  knows: boolean;
  believes: boolean;
  suspects: boolean;
  learnedAt?: string;
  learnedChapter?: number;
  knowledgeConfidence: ConfidenceBand;
};

export type RelationshipState = ContinuityMeta & {
  participantA: string;
  participantB: string;
  relationshipType: string;
  trust: QualitativeBand;
  conflict: QualitativeBand;
  attraction: QualitativeBand;
  powerBalance: string;
  sharedHistory: string[];
  currentState: string;
  lastChange: string;
  futurePlannedBeats: string[];
};

export type LocationState = ContinuityMeta & {
  name: string;
  locationType: string;
  descriptionCanon: string;
  geography: string;
  travelConstraints: string[];
  accessWho: string[];
  objectsPresent: string[];
  storySignificance: string;
  knownChanges: string[];
  firstAppearanceChapter?: number;
  lastAppearanceChapter?: number;
};

export type WorldRuleState = ContinuityMeta & {
  rule: string;
  scope: string;
  exceptions: string[];
  cost: string;
  confirmed: boolean;
  knownViolations: string[];
};

export type RelativeTime =
  | { kind: "ABSOLUTE"; value: string }
  | { kind: "RELATIVE"; anchor: string; offset: string }
  | { kind: "STORY_DAY"; day: number }
  | { kind: "LABEL"; label: string };

export type TimelineEventState = ContinuityMeta & {
  event: string;
  when: RelativeTime;
  duration?: string;
  location?: string;
  participants: string[];
  preconditions: string[];
  consequences: string[];
  chapter?: number;
  sceneId?: string;
};

export type PlotThread = ContinuityMeta & {
  threadId: string;
  description: string;
  threadType: "MAJOR" | "MINOR" | "SERIES" | "INCIDENTAL";
  openedAtChapter?: number;
  currentState: string;
  lastAdvancedChapter?: number;
  requiredResolution: string;
  plannedResolution?: string;
  plannedResolutionChapter?: number;
  resolvedAtChapter?: number;
  threadStatus: PlotThreadStatus;
};

export type SetupPayoffLink = ContinuityMeta & {
  setup: string;
  setupChapter?: number;
  intendedPayoff: string;
  plannedPayoffChapter?: number;
  actualPayoffChapter?: number;
  subtlety: string;
  foreshadowKind: "EXPLICIT" | "SUBTLE";
  linkStatus: SetupPayoffStatus;
};

export type ClueState = ContinuityMeta & {
  clue: string;
  introducedChapter?: number;
  observable: boolean;
  requiredForSolution: boolean;
  readerExposed: boolean;
};

export type RedHerringState = ContinuityMeta & {
  redHerring: string;
  whoBelieves: string[];
  readerExposure: boolean;
  plausibilityReason: string;
  plannedResolution: string;
  actualResolution?: string;
};

export type MysteryTruth = ContinuityMeta & {
  centralTruth: string;
  suspects: string[];
  motives: string[];
  alibis: string[];
  revealOrder: string[];
  fairPlayEvidence: string[];
  readerKnowledge: string[];
  investigatorKnowledge: string[];
};

export type SceneState = ContinuityMeta & {
  sceneId: string;
  chapterId: string;
  chapterNumber: number;
  pov: string;
  location: string;
  startTime: string;
  endTime: string;
  participants: string[];
  sceneGoal: string;
  conflict: string;
  turn: string;
  newFacts: string[];
  characterChanges: string[];
  relationshipChanges: string[];
  knowledgeChanges: string[];
  threadChanges: string[];
  setupChanges: string[];
  payoffChanges: string[];
  objectsMoved: string[];
  openQuestions: string[];
  continuityRisks: string[];
  /** Stage 3: plan/state shell only — never prose */
  prose: "DISABLED";
  /** Stage 4 acceptance note only — manuscript lives in stage4 store */
  proseNote?: string;
};

export type ChapterMemory = ContinuityMeta & {
  chapterNumber: number;
  chapterPlanRef: string;
  summary: string;
  acceptedFacts: string[];
  characterChanges: string[];
  knowledgeChanges: string[];
  relationshipChanges: string[];
  timelineEvents: string[];
  threadChanges: string[];
  setupPayoffChanges: string[];
  newTerminology: string[];
  researchFactsUsed: string[];
  styleNotes: string[];
  unresolvedItems: string[];
  continuityWarnings: string[];
  draftGate: DraftCanonGate;
};

export type ContinuityIssue = ContinuityMeta & {
  code: ContinuityIssueCode;
  severity: IssueSeverity;
  issueStatus: IssueStatus;
  title: string;
  explanation: string;
  proposedFix: string;
  requiresApproval: boolean;
  /** Never silently autofix */
  autoFixed: false;
};

export type ContinuityCheck = {
  id: string;
  checkId: string;
  ok: boolean;
  detail: string;
  severity?: IssueSeverity;
  code?: ContinuityIssueCode;
};

export type ContinuityVerification = ContinuityMeta & {
  ok: boolean;
  checks: ContinuityCheck[];
  redTeam: Array<{
    id: string;
    severity: IssueSeverity;
    concern: string;
    whyMightFail: string;
  }>;
  continuityScore: ContinuityScore;
  chapterProsePresent: false;
  sceneProsePresent: false;
  manuscriptPathReached: false;
  publishPathReached: false;
  verificationStatus: "PASS" | "FAIL" | "NEEDS_REVISION";
};

export type CharacterVoiceMemory = {
  characterKey: string;
  cadence: string;
  vocabulary: string;
  formality: string;
  slang: string;
  sentenceLength: string;
  verbalHabits: string[];
  topicsAvoided: string[];
  humor: string;
  emotionalExpression: string;
};

export type StyleMemory = ContinuityMeta & {
  narrativeVoice: string;
  povRules: string[];
  tense: string;
  tone: string;
  sentenceTendencies: string;
  dialogueRules: string[];
  descriptionDensity: string;
  humorLevel: string;
  violenceLevel: string;
  romanceLevel: string;
  profanity: string;
  readingLevel: string;
  characterVoices: CharacterVoiceMemory[];
  forbiddenHabits: string[];
  antiAiRules: string[];
};

export type TerminologyEntry = ContinuityMeta & {
  term: string;
  canonicalSpelling: string;
  category: string;
  capitalization: string;
  hyphenation: string;
  aliasesForbidden: string[];
};

export type ResearchFact = ContinuityMeta & {
  claim: string;
  evidence: string;
  credibility: ConfidenceBand;
  verification: "UNVERIFIED" | "EYES_PASSED" | "VERIFIED" | "REJECTED";
  usedWhere: string[];
  highStake: boolean;
  freshness?: string;
  domain: "REAL_WORLD_FACT";
};

export type OpenQuestion = ContinuityMeta & {
  question: string;
  questionStatus: OpenQuestionStatus;
  whyMatters: string;
  plannedResolution?: string;
};

export type RetconImpact = {
  chapters: number[];
  scenes: string[];
  characterKnowledge: string[];
  timeline: string[];
  threads: string[];
  setupsPayoffs: string[];
  worldRules: string[];
  futurePlannedBeats: string[];
};

export type RetconProposal = ContinuityMeta & {
  targetFactId: string;
  oldValue: string;
  newValue: string;
  reason: string;
  risk: IssueSeverity;
  retconStatus: RetconStatus;
  impact: RetconImpact;
};

export type BookBibleVersion = {
  bibleId: string;
  version: number;
  createdAt: string;
  parentVersion?: number;
  changeSummary: string;
  diffNotes: string[];
};

export type ContextItem = {
  priority: ContextPriority;
  kind: string;
  ref: string;
  summary: string;
  immutableCanon?: boolean;
};

export type DraftingContextPackage = {
  bookId: string;
  bibleId: string;
  chapterId: string;
  sceneId?: string;
  chapterPlan: string;
  relevantCanon: ContextItem[];
  characterStates: ContextItem[];
  knowledgeStates: ContextItem[];
  relationshipStates: ContextItem[];
  location: ContextItem[];
  timeline: ContextItem[];
  threads: ContextItem[];
  setupsPayoffs: ContextItem[];
  styleRules: ContextItem[];
  voiceRules: ContextItem[];
  researchFacts: ContextItem[];
  openQuestions: ContextItem[];
  continuityWarnings: ContextItem[];
  tokenBudget: {
    mustInclude: number;
    shouldInclude: number;
    optional: number;
    omitted: number;
    note: string;
  };
  chapterProse: "DISABLED";
  sceneProse: "DISABLED";
};

export type BookBible = {
  id: string;
  bookId: string;
  bookConceptId: string;
  blueprintId: string;
  blueprintVersion: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  status: BookBibleStatus;
  workingTitle: string;
  characters: CharacterState[];
  relationships: RelationshipState[];
  locations: LocationState[];
  worldRules: WorldRuleState[];
  timeline: TimelineEventState[];
  threads: PlotThread[];
  setupsPayoffs: SetupPayoffLink[];
  clues: ClueState[];
  redHerrings: RedHerringState[];
  mystery?: MysteryTruth;
  scenes: SceneState[];
  chapterMemories: ChapterMemory[];
  style: StyleMemory;
  terminology: TerminologyEntry[];
  researchFacts: ResearchFact[];
  openQuestions: OpenQuestion[];
  canonFacts: CanonFact[];
  canonEntries: CanonEntry[];
  issues: ContinuityIssue[];
  retcons: RetconProposal[];
  versions: BookBibleVersion[];
  verification?: ContinuityVerification;
  continuityScore: ContinuityScore;
  source: EvidenceClass;
  provenance: ProvenanceRef[];
  unknowns: string[];
  assumptions: string[];
  michaelDecisions: string[];
  /** Draft proposals never mutate canon until ACCEPTED_CANON */
  draftCanonPolicy: {
    rawProseMayMutateCanon: false;
    acceptedDraftRequired: true;
    gates: DraftCanonGate[];
  };
  handoff: {
    nextStage: "DRAFTING_FACTORY";
    /** Stage 4 factory may enable drafting tools; publish/kdp stay DISABLED */
    chapterDrafting: "DISABLED" | "ENABLED";
    sceneDrafting: "DISABLED" | "ENABLED";
    manuscript: "DISABLED";
    kdp: "DISABLED";
    publish: "DISABLED";
  };
};
