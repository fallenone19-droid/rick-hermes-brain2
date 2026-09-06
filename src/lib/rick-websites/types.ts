/** Phase 7 — Website Intelligence types */

export type WebsiteStage =
  | "brief"
  | "type"
  | "ia"
  | "ux"
  | "design"
  | "content"
  | "stack"
  | "api"
  | "auth"
  | "payments"
  | "admin"
  | "build"
  | "test"
  | "launch"
  | "maintain";

export type WebsiteKind =
  | "landing"
  | "saas"
  | "ecommerce"
  | "blog"
  | "portfolio"
  | "webapp"
  | "dashboard";

export type SiteBrief = {
  goal: string;
  audience: string;
  offer: string;
  constraints: string[];
};

export type SiteTypeChoice = {
  kind: WebsiteKind;
  rationale: string;
  mustHave: string[];
};

export type IaOutline = {
  pages: string[];
  nav: string[];
  seoTargets: string[];
};

export type SiteUx = {
  primaryFlows: string[];
  screens: string[];
  emptyStates: string[];
};

export type SiteDesign = {
  visualDirection: string;
  tokens: string[];
  components: string[];
};

export type SiteContent = {
  homepageHeadline: string;
  sections: string[];
  cta: string;
};

export type SiteStack = {
  frontend: string;
  backend: string;
  data: string;
  hosting: string;
  notes: string[];
};

export type ApiOutline = {
  resources: string[];
  endpoints: string[];
};

export type AuthOutline = {
  providers: string[];
  roles: string[];
  rules: string[];
};

export type PaymentsOutline = {
  provider: string;
  flows: string[];
  webhooks: string[];
};

export type AdminOutline = {
  panels: string[];
  opsJobs: string[];
};

export type BuildPlan = {
  milestones: string[];
  loopNote: string;
};

export type SiteTestPlan = {
  unit: string[];
  e2e: string[];
  a11y: string[];
};

export type LaunchPlan = {
  checklist: Array<{ id: string; label: string; done: boolean; required: boolean }>;
  readyToLaunch: boolean;
  requiresMichaelL3: true;
};

export type MaintainPlan = {
  cadence: string;
  tasks: string[];
  monitors: string[];
};

export type WebsiteProject = {
  id: string;
  stage: WebsiteStage;
  seedIdea: string;
  lane?: string;
  brief?: SiteBrief;
  typeChoice?: SiteTypeChoice;
  ia?: IaOutline;
  ux?: SiteUx;
  design?: SiteDesign;
  content?: SiteContent;
  stack?: SiteStack;
  api?: ApiOutline;
  auth?: AuthOutline;
  payments?: PaymentsOutline;
  admin?: AdminOutline;
  build?: BuildPlan;
  tests?: SiteTestPlan;
  launch?: LaunchPlan;
  maintain?: MaintainPlan;
  createdAt: string;
  updatedAt: string;
};
