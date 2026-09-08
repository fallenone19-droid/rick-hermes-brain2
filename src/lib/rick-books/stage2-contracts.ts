/**
 * Rick Books Stage 2 — Author Interview & Book Blueprint contracts.
 * Planning only. No manuscript / chapter prose / KDP / publish.
 */

import type {
  BookType,
  ConfidenceBand,
  EvidenceClass,
  LengthFeasibility,
  ProvenanceRef,
  SelectedBookConcept,
  SeriesPotential,
} from "./contracts";

export type InterviewStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "WAITING_FOR_MICHAEL"
  | "SUFFICIENT_FOR_BLUEPRINT"
  | "BLOCKED"
  | "COMPLETE";

export type DecisionAuthority = "MICHAEL_CONFIRMED" | "RECOMMENDED" | "INFERRED";

export type CommercialAlignment =
  | "ALIGNED"
  | "PARTIALLY_ALIGNED"
  | "CREATIVE_OVERRIDE";

export type BlueprintStatus =
  | "DRAFT"
  | "NEEDS_INPUT"
  | "READY_FOR_REVIEW"
  | "APPROVED"
  | "READY_FOR_BOOK_BIBLE";

export type ResearchReqStatus =
  | "REQUIRED"
  | "OPTIONAL"
  | "HIGH_STAKES_REQUIRED";

export type StructureKind =
  | "3-act"
  | "4-act"
  | "5-act"
  | "save-the-cat-like"
  | "hero-journey"
  | "mystery"
  | "romance-arc"
  | "custom";

export type AuthorPreference = {
  id: string;
  bookConceptId: string;
  key: string;
  value: string;
  authority: DecisionAuthority;
  createdAt: string;
  updatedAt: string;
  source: EvidenceClass;
  unknowns: string[];
  assumptions: string[];
};

export type AuthorDecision = {
  id: string;
  bookConceptId: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  decision: string;
  reason: string;
  authority: DecisionAuthority;
  affectedAreas: string[];
  userFeedback?: string;
  source: EvidenceClass;
  status: string;
  unknowns: string[];
  assumptions: string[];
};

export type AuthorInterviewQuestion = {
  id: string;
  area: string;
  question: string;
  priority: number;
  why: string;
  alreadyKnown: boolean;
};

export type AuthorInterviewAnswer = {
  id: string;
  questionId: string;
  area: string;
  answer: string;
  createdAt: string;
  authority: DecisionAuthority;
};

export type AuthorInterview = {
  id: string;
  bookConceptId: string;
  selectedVersion: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  status: InterviewStatus;
  selected: SelectedBookConcept;
  questionsAsked: AuthorInterviewQuestion[];
  answers: AuthorInterviewAnswer[];
  remainingUnknowns: string[];
  decisions: AuthorDecision[];
  preferences: AuthorPreference[];
  conflicts: string[];
  brainstormNotes: string[];
  source: EvidenceClass;
  unknowns: string[];
  assumptions: string[];
  michaelDecisions: AuthorDecision[];
};

export type CharacterArc = {
  id: string;
  characterId: string;
  startingState: string;
  falseBelief: string;
  pressure: string;
  keyChoices: string[];
  midpointShift: string;
  lowestPoint: string;
  finalChoice: string;
  endingState: string;
  themeLink: string;
};

export type CharacterPlan = {
  id: string;
  bookConceptId: string;
  workingName: string;
  age?: string;
  role: string;
  goal: string;
  motivation: string;
  fear: string;
  need: string;
  wound: string;
  strength: string;
  flaw: string;
  contradiction: string;
  voiceMarkers: string[];
  secrets: string[];
  knowledgeState: string;
  physicalTraits?: string;
  arc: CharacterArc;
  createdAt: string;
  updatedAt: string;
};

export type RelationshipPlan = {
  id: string;
  characterA: string;
  characterB: string;
  relationshipType: string;
  initialState: string;
  conflict: string;
  change: string;
  keyBeats: string[];
  endingState: string;
};

export type SettingPlan = {
  id: string;
  location: string;
  timePeriod: string;
  importance: string;
  sensoryIdentity: string;
  socialRules: string[];
  constraints: string[];
  storyFunction: string;
  continuityFacts: string[];
};

export type WorldRule = {
  id: string;
  domain: string;
  rule: string;
  limitation: string;
  cost: string;
  exceptions: string[];
  knownUnknowns: string[];
};

export type ThemePlan = {
  id: string;
  primaryTheme: string;
  secondaryThemes: string[];
  questions: string[];
  contradictions: string[];
  howPlotTests: string;
  characterEmbodiments: string[];
};

export type SubplotPlan = {
  id: string;
  purpose: string;
  characters: string[];
  start: string;
  development: string;
  interactionWithMain: string;
  resolution: string;
  fillerRisk: boolean;
};

export type ForeshadowPlan = {
  id: string;
  setup: string;
  intendedPayoff: string;
  earliestChapter: number;
  latestPayoffChapter: number;
  subtlety: string;
  riskTooObvious: string;
};

export type TwistPlan = {
  id: string;
  truth: string;
  readerAssumption: string;
  characterAssumption: string;
  clues: string[];
  misdirection: string[];
  revealPoint: string;
  fairnessOk: boolean;
  fairnessNote: string;
};

export type TimelineEvent = {
  id: string;
  label: string;
  when: string;
  notes: string;
};

export type TimelinePlan = {
  id: string;
  storyStart: string;
  majorEvents: TimelineEvent[];
  timeGaps: string[];
  travelConstraints: string[];
  ageDateConstraints: string[];
  climaxTiming: string;
  endingTiming: string;
  inconsistencies: string[];
};

export type BookAct = {
  id: string;
  number: number;
  name: string;
  purpose: string;
  startState: string;
  endState: string;
  keyBeats: string[];
};

export type BookStructure = {
  id: string;
  kind: StructureKind;
  rationale: string;
  acts: BookAct[];
  majorBeats: Array<{ name: string; description: string; approxPercent?: string }>;
};

export type EndingPlan = {
  id: string;
  climaxResult: string;
  emotionalResolution: string;
  themeResolution: string;
  mainArcResolution: string;
  subplotResolution: string[];
  openThreads: string[];
  seriesHooks: string[];
  readerAftertaste: string;
  unresolvedCritical: string[];
};

export type PacingPlan = {
  id: string;
  overallPace: string;
  slowZones: string[];
  fastZones: string[];
  tensionCurve: string;
  revealCadence: string;
  chapterLengthTendency: string;
  breatherPlacement: string;
  climaxAcceleration: string;
};

export type ChapterPlan = {
  id: string;
  chapterNumber: number;
  workingTitle?: string;
  pov: string;
  timePlace: string;
  purpose: string;
  openingSituation: string;
  goal: string;
  conflict: string;
  turnChange: string;
  informationRevealed: string[];
  characterMovement: string;
  subplotMovement: string;
  setupPayoff: string[];
  endingHook: string;
  targetWordMin: number;
  targetWordMax: number;
  continuityNotes: string[];
  functions: string[];
  flags: Array<"FLAG_AS_PADDING" | "THIN_MIDDLE" | "OK">;
};

export type NonfictionFramework = {
  id: string;
  name: string;
  components: string[];
  sequence: string[];
  logic: string;
  readerJourney: string;
  evidenceBurden: string;
  novelty: string;
  risks: string[];
  inventedScience: boolean;
};

export type ChapterPromise = {
  id: string;
  chapterNumber: number;
  readerQuestion: string;
  chapterPromise: string;
  coreIdea: string;
  support: string[];
  example: string;
  action: string;
  transition: string;
  targetLength: string;
  researchRequirements: string[];
};

export type ResearchRequirement = {
  id: string;
  claimOrTopic: string;
  whyNeeded: string;
  preferredSourceType: string;
  risk: string;
  status: ResearchReqStatus;
  mustVerifyBeforeDraft: boolean;
};

export type StyleGuide = {
  id: string;
  tone: string;
  sentenceTendencies: string;
  paragraphStyle: string;
  dialogueStyle: string;
  descriptionDensity: string;
  humor: string;
  violenceLevel: string;
  romanceLevel: string;
  profanityLevel: string;
  technicality: string;
  readingLevel: string;
  thingsToAvoid: string[];
  antiAiRules: string[];
};

export type VoiceGuide = {
  id: string;
  narrativeVoice: string;
  povDifferences: string[];
  speechPatterns: string[];
  lexicalTendencies: string[];
  tabooPhrases: string[];
  overusedToAvoid: string[];
  nonfictionPersona?: string;
  formality?: string;
  jargonLevel?: string;
};

export type ContentBoundaries = {
  violence: string;
  sexualContent: string;
  language: string;
  religion: string;
  politics: string;
  trauma: string;
  substanceUse: string;
  other: string[];
  michaelControls: true;
};

export type MysteryPlan = {
  crimeOrQuestion: string;
  truth: string;
  suspects: string[];
  motives: string[];
  clues: string[];
  redHerrings: string[];
  revealSequence: string[];
  fairPlayOk: boolean;
  investigationProgression: string;
};

export type SeriesPlan = {
  bookLevelArc: string;
  seriesLevelArc: string;
  resolvesNow: string[];
  remainsOpen: string[];
  recurringCast: string[];
  storyEngine: string;
  futureHooks: string[];
  book1FeelsComplete: boolean;
};

export type KnowledgeStateEntry = {
  who: string;
  knows: string[];
  wronglyBelieves: string[];
  learnedWhen: string;
};

export type RedTeamFinding = {
  id: string;
  severity: "HIGH" | "MEDIUM" | "LOW";
  concern: string;
  whyMightFail: string;
};

export type BlueprintVerification = {
  id: string;
  createdAt: string;
  updatedAt: string;
  ok: boolean;
  checks: Array<{ id: string; ok: boolean; detail: string }>;
  redTeam: RedTeamFinding[];
  manuscriptPathReached: false;
  chapterProsePresent: false;
  publishPathReached: false;
  status: "PASS" | "FAIL" | "NEEDS_REVISION";
};

export type BlueprintDecision = {
  id: string;
  blueprintId: string;
  version: number;
  decision: "APPROVED" | "REJECTED" | "REFINED" | "DEFERRED";
  reason: string;
  createdAt: string;
  executed: false;
  authority: DecisionAuthority;
};

export type BookBlueprint = {
  id: string;
  bookConceptId: string;
  version: number;
  parentBlueprintId?: string;
  createdAt: string;
  updatedAt: string;
  status: BlueprintStatus;
  workingTitle: string;
  bookType: BookType;
  genre: string;
  subgenre?: string;
  targetAudience: string;
  targetWordMin: number;
  targetWordIdeal: number;
  targetWordMax: number;
  tone: string;
  pov: string;
  tense: string;
  premise: string;
  hook: string;
  centralDramaticQuestion: string;
  emotionalPromise: string;
  commercialAlignment: CommercialAlignment;
  structure: BookStructure;
  characters: CharacterPlan[];
  relationships: RelationshipPlan[];
  settings: SettingPlan[];
  worldRules: WorldRule[];
  theme: ThemePlan;
  timeline: TimelinePlan;
  subplots: SubplotPlan[];
  foreshadow: ForeshadowPlan[];
  twists: TwistPlan[];
  ending: EndingPlan;
  pacing: PacingPlan;
  chapters: ChapterPlan[];
  nonfictionFramework?: NonfictionFramework;
  nonfictionChapterPromises?: ChapterPromise[];
  researchRequirements: ResearchRequirement[];
  style: StyleGuide;
  voice: VoiceGuide;
  contentBoundaries: ContentBoundaries;
  mystery?: MysteryPlan;
  series?: SeriesPlan;
  knowledgeState: KnowledgeStateEntry[];
  continuityRisks: string[];
  interviewId: string;
  michaelDecisions: AuthorDecision[];
  verification?: BlueprintVerification;
  source: EvidenceClass;
  provenance: ProvenanceRef[];
  unknowns: string[];
  assumptions: string[];
  lengthFeasibilityNote: string;
  lengthMathOk: boolean;
  chapterWordSumMin: number;
  chapterWordSumMax: number;
  handoff: {
    nextStage: "BOOK_BIBLE_AND_LONG_FORM_CONTINUITY";
    manuscript: "DISABLED";
    chapterDrafting: "DISABLED";
    bookBible: "NOT_YET";
  };
};

export type Stage2HandoffGate = {
  ok: boolean;
  blockedReason?: string;
  selected: SelectedBookConcept | null;
};
