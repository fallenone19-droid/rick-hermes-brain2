/** Phase 6 — Coding Engine types */

export type CodingStage =
  | "idea"
  | "requirements"
  | "market"
  | "competitors"
  | "spec"
  | "ux"
  | "architecture"
  | "db"
  | "backend"
  | "frontend"
  | "ai"
  | "test"
  | "security"
  | "deploy"
  | "monitor"
  | "loop";

export type CodingRequirement = {
  id: string;
  text: string;
  priority: "must" | "should" | "could";
};

export type CompetitorNote = {
  name: string;
  strength: string;
  gap: string;
};

export type CodingSpec = {
  title: string;
  problem: string;
  users: string;
  scopeIn: string[];
  scopeOut: string[];
  successMetrics: string[];
};

export type UxOutline = {
  primaryFlows: string[];
  screens: string[];
  emptyStates: string[];
};

export type ArchitectureOutline = {
  style: string;
  components: string[];
  boundaries: string[];
  risks: string[];
};

export type DbOutline = {
  entities: string[];
  relationships: string[];
  migrationsHint: string;
};

export type LayerPlan = {
  name: string;
  modules: string[];
  interfaces: string[];
  notes: string;
};

export type TestPlan = {
  unit: string[];
  integration: string[];
  e2e: string[];
  fixtures: string[];
};

export type SecurityChecklist = {
  items: Array<{ id: string; label: string; done: boolean; required: boolean }>;
  readyToShip: boolean;
};

export type DeployPlan = {
  targets: string[];
  steps: string[];
  rollback: string[];
  requiresMichaelL3: true;
};

export type MonitorPlan = {
  signals: string[];
  alerts: string[];
  reviewCadence: string;
};

/** Critical Phase 6 invariant: write → run → test → inspect → fix → retest */
export type CodingLoopReport = {
  cycles: Array<{
    cycle: number;
    wrote: string;
    ran: string;
    tested: string;
    inspected: string;
    fixed: string;
    retested: string;
  }>;
  ok: boolean;
};

export type CodingProject = {
  id: string;
  stage: CodingStage;
  seedIdea: string;
  lane?: string;
  requirements: CodingRequirement[];
  marketSummary?: string;
  longTermScore?: number;
  competitors: CompetitorNote[];
  spec?: CodingSpec;
  ux?: UxOutline;
  architecture?: ArchitectureOutline;
  db?: DbOutline;
  backend?: LayerPlan;
  frontend?: LayerPlan;
  aiLayer?: LayerPlan;
  tests?: TestPlan;
  security?: SecurityChecklist;
  deploy?: DeployPlan;
  monitor?: MonitorPlan;
  loop?: CodingLoopReport;
  createdAt: string;
  updatedAt: string;
};
