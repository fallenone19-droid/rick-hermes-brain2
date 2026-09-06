/** Phase 4 — Video Intelligence types (aligned to modules) */

export type VideoStage =
  | "discovery"
  | "research"
  | "niche"
  | "format"
  | "concept"
  | "script"
  | "characters"
  | "scenes"
  | "storyboard"
  | "assets"
  | "clips"
  | "audio"
  | "edit"
  | "qc"
  | "compliance"
  | "package";

export type DiscoveryAnswer = {
  questionId: string;
  question: string;
  answer: string;
};

export type NicheScore = {
  niche: string;
  demand: number;
  competition: number;
  seriesPotential: number;
  kidsPolicyRisk: number;
  monetization: number;
  overall: number;
  rationale: string;
  confidence: "high" | "medium" | "low";
};

export type VideoFormat = {
  id: string;
  label: string;
  targetSeconds: number;
  sceneCountHint: number;
  notes: string;
};

export type VideoConcept = {
  title: string;
  logline: string;
  hook: string;
  seriesAngle: string;
  whyNotOneShot: string;
};

export type ScriptBeat = {
  number: number;
  label: string;
  purpose: string;
  approxSeconds: number;
};

export type VideoCharacter = {
  name: string;
  role: string;
  look: string;
  voice: string;
  doNotCopy: string;
};

export type VideoScene = {
  number: number;
  title: string;
  goal: string;
  durationSeconds: number;
  visual: string;
  dialogue: string;
  camera: string;
  continuity: string[];
  status: "planned" | "boarded" | "clipped" | "approved";
};

export type StoryboardFrame = {
  sceneNumber: number;
  frame: number;
  description: string;
};

export type AssetItem = {
  id: string;
  kind: "character" | "bg" | "prop" | "sfx" | "music" | "vo";
  name: string;
  notes: string;
};

export type ClipPlan = {
  sceneNumber: number;
  clipId: string;
  durationSeconds: number;
  regenHint: string;
};

export type AudioPlan = {
  voiceStyle: string;
  musicMood: string;
  sfxCues: string[];
  kidsSafe: boolean;
};

export type EditPlan = {
  assemblyOrder: number[];
  longFormTargetSeconds: number;
  shortsCuts: Array<{ title: string; sceneNumbers: number[] }>;
};

export type QcReport = {
  projectId: string;
  checks: Array<{ id: string; ok: boolean; detail: string }>;
  ok: boolean;
};

export type ComplianceChecklist = {
  projectId: string;
  items: Array<{ id: string; label: string; done: boolean; required: boolean }>;
  readyToPublish: boolean;
};

export type VideoPackage = {
  projectId: string;
  title: string;
  description: string;
  tags: string[];
  thumbnailNotes: string[];
  longFormOutline: string;
  shortsOutline: string[];
  yppNotes: string[];
};

export type VideoProject = {
  id: string;
  stage: VideoStage;
  seedIdea: string;
  lane?: string;
  discovery: DiscoveryAnswer[];
  researchSummary?: string;
  longTermScore?: number;
  niches: NicheScore[];
  format?: VideoFormat;
  concept?: VideoConcept;
  scriptBeats: ScriptBeat[];
  characters: VideoCharacter[];
  scenes: VideoScene[];
  storyboard: StoryboardFrame[];
  assets: AssetItem[];
  clips: ClipPlan[];
  audio?: AudioPlan;
  edit?: EditPlan;
  qc?: QcReport;
  compliance?: ComplianceChecklist;
  package?: VideoPackage;
  createdAt: string;
  updatedAt: string;
};
