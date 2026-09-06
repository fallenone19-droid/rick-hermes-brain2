/** Phase 5 — Content Repurposing types */

export type RepurposeStage =
  | "ingest"
  | "analyze"
  | "shorts"
  | "tiktok"
  | "facebook"
  | "quotes"
  | "blog"
  | "email"
  | "pinterest"
  | "package"
  | "compliance";

export type SourceRef = {
  kind: "video_project" | "manual";
  videoProjectId?: string;
  title: string;
  summary: string;
  audience?: string;
  kidsSafe: boolean;
};

export type SourceAnalysis = {
  hooks: string[];
  beats: string[];
  quotableLines: string[];
  cta: string;
  keywords: string[];
};

export type ShortCut = {
  id: string;
  title: string;
  beat: string;
  targetSeconds: number;
  hook: string;
  caption: string;
};

export type SocialPost = {
  id: string;
  platform: "tiktok" | "facebook";
  title: string;
  body: string;
  hashtags: string[];
  targetSeconds?: number;
};

export type QuoteCard = {
  id: string;
  text: string;
  visualNote: string;
};

export type BlogOutline = {
  title: string;
  slug: string;
  sections: string[];
  cta: string;
};

export type EmailOutline = {
  subject: string;
  preview: string;
  bodyBeats: string[];
  cta: string;
};

export type PinterestPin = {
  id: string;
  title: string;
  description: string;
  boardHint: string;
};

export type RepurposePackage = {
  projectId: string;
  sourceTitle: string;
  channels: string[];
  summary: string;
};

export type RepurposeCompliance = {
  projectId: string;
  items: Array<{ id: string; label: string; done: boolean; required: boolean }>;
  readyToPost: boolean;
};

export type RepurposeProject = {
  id: string;
  stage: RepurposeStage;
  source: SourceRef;
  analysis?: SourceAnalysis;
  shorts: ShortCut[];
  tiktok: SocialPost[];
  facebook: SocialPost[];
  quotes: QuoteCard[];
  blog?: BlogOutline;
  email?: EmailOutline;
  pinterest: PinterestPin[];
  package?: RepurposePackage;
  compliance?: RepurposeCompliance;
  createdAt: string;
  updatedAt: string;
};
