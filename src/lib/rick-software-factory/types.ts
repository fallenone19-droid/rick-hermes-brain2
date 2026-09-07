/**
 * Software Factory Stage 1 — canonical contracts.
 * Local product build only. No production deploy / spend / publish.
 */

export type SoftwareProjectType =
  | "WEB_APP"
  | "API"
  | "CLI"
  | "DESKTOP_APP"
  | "AUTOMATION_TOOL"
  | "MICRO_SAAS"
  | "LIBRARY"
  | "OTHER";

export type SoftwareProjectStatus =
  | "DISCOVERY"
  | "SPECIFYING"
  | "PLANNING"
  | "BUILDING"
  | "VERIFYING"
  | "READY_LOCAL"
  | "READY_WITH_WARNINGS"
  | "BLOCKED"
  | "FAILED"
  | "CANCELLED";

export type MaturityLabel = "PROTOTYPE" | "MVP_LOCAL" | "PRODUCTION_READY";

export type ReadyGate =
  | "SOFTWARE_READY_LOCAL"
  | "SOFTWARE_READY_WITH_WARNINGS"
  | "SOFTWARE_NOT_READY"
  | "UI_VERIFICATION_REQUIRED"
  | "SOFTWARE_VERIFIED_LOCAL"
  | "SOFTWARE_VERIFIED_WITH_WARNINGS"
  | "SOFTWARE_NOT_VERIFIED"
  | "STALE_VERIFICATION";

export type RequirementKind =
  | "FUNCTIONAL"
  | "NON_FUNCTIONAL"
  | "SECURITY"
  | "PERFORMANCE"
  | "USABILITY"
  | "OPERABILITY";

export type RequirementRecord = {
  id: string;
  kind: RequirementKind;
  text: string;
  priority: "must" | "should" | "could";
  acceptanceCriteria: string[];
};

export type AssumptionRecord = {
  id: string;
  text: string;
  rationale: string;
};

export type ArchitecturePlan = {
  stack: string[];
  components: string[];
  dataModel: string[];
  routesOrApis: string[];
  storage: string;
  testStrategy: string;
  buildCommand: string;
  runCommand: string;
  securityConsiderations: string[];
};

export type MilestoneStatus =
  | "PLANNED"
  | "RUNNING"
  | "VERIFYING"
  | "COMPLETED"
  | "FAILED"
  | "BLOCKED";

export type Milestone = {
  id: string;
  projectId: string;
  title: string;
  description: string;
  order: number;
  status: MilestoneStatus;
  acceptanceChecks: string[];
  taskIds: string[];
  verifiedAt?: string;
};

export type AcceptanceRow = {
  requirementId: string;
  requirement: string;
  verification: string;
  result: "PASS" | "FAIL" | "SKIP" | "PENDING";
  detail?: string;
};

export type TechnicalFeasibility =
  | "FEASIBLE"
  | "PARTIALLY_FEASIBLE"
  | "BLOCKED"
  | "UNKNOWN";

export type FactoryFailureClass =
  | "REQUIREMENT_ERROR"
  | "REQUIREMENT_MISMATCH"
  | "DESIGN_ERROR"
  | "CODE_ERROR"
  | "TEST_ERROR"
  | "DEPENDENCY_ERROR"
  | "ENVIRONMENT_ERROR"
  | "BUILD_ERROR"
  | "VERIFICATION_ERROR"
  | "BLOCKED_DEPENDENCY"
  | "UNKNOWN";

export type SoftwareProject = {
  id: string;
  name: string;
  description: string;
  idea: string;
  projectType: SoftwareProjectType;
  status: SoftwareProjectStatus;
  maturity: MaturityLabel;
  readyGate: ReadyGate;
  rootPath: string;
  requirements: RequirementRecord[];
  assumptions: AssumptionRecord[];
  architecture?: ArchitecturePlan;
  milestoneIds: string[];
  taskIds: string[];
  artifactIds: string[];
  acceptanceMatrix: AcceptanceRow[];
  technicalFeasibility: TechnicalFeasibility;
  marketValidated: false;
  technicallyValidated: boolean;
  progress: {
    method: "verified_milestones";
    completedMilestones: number;
    totalMilestones: number;
    ratio: number;
  };
  warnings: string[];
  blockers: string[];
  runCommand?: string;
  testCommand?: string;
  buildCommand?: string;
  summary?: string;
  parentWorkTaskId?: string;
  codingProjectId?: string;
  opportunityId?: string;
  scoutRunId?: string;
  createdAt: string;
  updatedAt: string;
  resumeCursor?: {
    milestoneId?: string;
    phase: string;
  };
};

export type FactoryEventKind =
  | "SOFTWARE_PROJECT_CREATED"
  | "SOFTWARE_SPEC_COMPLETED"
  | "MILESTONE_STARTED"
  | "CODING_TASK_STARTED"
  | "FILE_PATCHED"
  | "TEST_FAILED"
  | "REPAIR_STARTED"
  | "TEST_PASSED"
  | "MILESTONE_COMPLETED"
  | "BUILD_STARTED"
  | "BUILD_PASSED"
  | "ACCEPTANCE_FAILED"
  | "PROJECT_READY_LOCAL"
  | "PROJECT_BLOCKED"
  | "PROJECT_RESUMED";

export type FactoryEvent = {
  id: string;
  kind: FactoryEventKind;
  at: string;
  projectId?: string;
  milestoneId?: string;
  message: string;
  significance: "routine" | "notable" | "important";
};

export type FactoryBudget = {
  maxPrototypeProjectsPerScoutRun: number;
  maxExecutionTasksPerProject: number;
  maxRepairCyclesPerTask: number;
  maxProjectRuntimeMs: number;
  maxFactoryRunsPerDay: number;
};

export const DEFAULT_FACTORY_BUDGET: FactoryBudget = {
  maxPrototypeProjectsPerScoutRun: 1,
  maxExecutionTasksPerProject: 40,
  maxRepairCyclesPerTask: 3,
  maxProjectRuntimeMs: 180_000,
  maxFactoryRunsPerDay: 10,
};

export type FactoryRunResult = {
  project: SoftwareProject;
  text: string;
  events: FactoryEvent[];
};
