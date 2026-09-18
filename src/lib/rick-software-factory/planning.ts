/**
 * Requirements + architecture planning for Software Factory.
 */
import type {
  ArchitecturePlan,
  AssumptionRecord,
  RequirementRecord,
  SoftwareProjectType,
} from "./types";
import { newFactoryId } from "./persistence";

export function inferProjectType(idea: string): SoftwareProjectType {
  const t = idea.toLowerCase();
  if (/cli|command.?line/.test(t)) return "CLI";
  if (/api|backend|rest/.test(t)) return "API";
  if (/library|sdk|package/.test(t)) return "LIBRARY";
  if (/saas|subscription|web app|tracker|dashboard/.test(t)) return "WEB_APP";
  if (/automat/.test(t)) return "AUTOMATION_TOOL";
  return "OTHER";
}

export function generateRequirements(idea: string): {
  requirements: RequirementRecord[];
  assumptions: AssumptionRecord[];
  name: string;
} {
  const lower = idea.toLowerCase();
  const isTaskTracker =
    /task/.test(lower) && /(track|todo|list|complete|delete)/.test(lower);
  const isSubscription =
    /subscription/.test(lower) || /saas/.test(lower);

  const name = isTaskTracker
    ? "Local Task Tracker"
    : isSubscription
      ? "Subscription Tracker"
      : idea.slice(0, 60).trim() || "Software Project";

  const requirements: RequirementRecord[] = isTaskTracker
    ? [
        {
          id: "req_create",
          kind: "FUNCTIONAL",
          text: "User can create a task with a title",
          priority: "must",
          acceptanceCriteria: [
            "add(title) persists task with unique id",
            "new task appears in list()",
            "empty title is rejected",
          ],
        },
        {
          id: "req_complete",
          kind: "FUNCTIONAL",
          text: "User can complete a task",
          priority: "must",
          acceptanceCriteria: [
            "complete(id) marks task done",
            "completed task shows done=true in list",
          ],
        },
        {
          id: "req_delete",
          kind: "FUNCTIONAL",
          text: "User can delete a task",
          priority: "must",
          acceptanceCriteria: [
            "delete(id) removes task from list",
            "deleting unknown id is a no-op or clear error",
          ],
        },
        {
          id: "req_persist",
          kind: "FUNCTIONAL",
          text: "Data persists locally across reloads",
          priority: "must",
          acceptanceCriteria: [
            "save/load via local JSON file works",
            "reload restores prior tasks",
          ],
        },
        {
          id: "req_validate",
          kind: "SECURITY",
          text: "Input validation exists",
          priority: "must",
          acceptanceCriteria: [
            "empty titles rejected",
            "no secret hardcoding in source",
          ],
        },
        {
          id: "req_run",
          kind: "OPERABILITY",
          text: "App starts with documented command",
          priority: "must",
          acceptanceCriteria: [
            "README documents run/test/build",
            "node entrypoint exits 0 on smoke",
          ],
        },
        {
          id: "req_tests",
          kind: "NON_FUNCTIONAL",
          text: "Tests cover core behavior",
          priority: "must",
          acceptanceCriteria: [
            "unit/smoke tests for create/complete/delete/persist",
            "npm/node test command passes",
          ],
        },
      ]
    : [
        {
          id: "req_core",
          kind: "FUNCTIONAL",
          text: `Core behavior for: ${idea.slice(0, 120)}`,
          priority: "must",
          acceptanceCriteria: [
            "Primary workflow implemented locally",
            "Core tests pass",
          ],
        },
        {
          id: "req_run",
          kind: "OPERABILITY",
          text: "Documented run/test/build commands",
          priority: "must",
          acceptanceCriteria: ["README present", "test command passes"],
        },
        {
          id: "req_secure",
          kind: "SECURITY",
          text: "No hardcoded secrets; basic input validation",
          priority: "must",
          acceptanceCriteria: [
            "No API keys in source",
            ".env.example if config needed",
          ],
        },
      ];

  const assumptions: AssumptionRecord[] = [
    {
      id: newFactoryId("asm"),
      text: "Node.js local prototype without external DB or npm install",
      rationale: "Execution Engine Stage 1 package-install constraints",
    },
    {
      id: newFactoryId("asm"),
      text: "Bind only to local process (no public exposure)",
      rationale: "Stage 1 port/safety policy",
    },
    {
      id: newFactoryId("asm"),
      text: "Maturity label is PROTOTYPE / MVP_LOCAL — not PRODUCTION_READY",
      rationale: "No production hardening/deploy verification yet",
    },
  ];

  return { requirements, assumptions, name };
}

export function generateArchitecture(
  _projectType: SoftwareProjectType,
  _name: string,
): ArchitecturePlan {
  void _projectType;
  void _name;
  return {
    stack: ["Node.js", "CommonJS", "assert (built-in)", "local JSON file"],
    components: [
      "domain module (tracker/store)",
      "CLI/smoke entry",
      "persistence adapter",
      "test harness",
      "build copy to dist/",
    ],
    dataModel: ["Task { id, title, done, createdAt }", "Store { tasks[] }"],
    routesOrApis: [
      "add(title)",
      "list()",
      "complete(id)",
      "delete(id)",
      "save()/load()",
    ],
    storage: "project-local data/tasks.json (not production DB)",
    testStrategy: "node test.js — unit/smoke for CRUD + persistence",
    buildCommand: "node build.js",
    runCommand: "node src/cli.js",
    securityConsiderations: [
      "Validate non-empty titles",
      "No secrets in source",
      "Local file paths only under project root",
      "No outbound network in prototype",
    ],
  };
}

export function defaultMilestones(projectId: string): Array<{
  title: string;
  description: string;
  acceptanceChecks: string[];
  order: number;
  projectId: string;
}> {
  return [
    {
      title: "M1 — scaffold",
      description: "Create project tree, package.json, README",
      acceptanceChecks: ["package.json exists", "README exists", "src/ dir exists"],
      order: 1,
      projectId,
    },
    {
      title: "M2 — data model",
      description: "Implement Task store + local persistence",
      acceptanceChecks: ["tracker module exports add/list/complete/delete/save/load"],
      order: 2,
      projectId,
    },
    {
      title: "M3 — core behavior",
      description: "CRUD + validation working",
      acceptanceChecks: ["empty title rejected", "complete/delete work"],
      order: 3,
      projectId,
    },
    {
      title: "M4 — tests",
      description: "Add and run core tests",
      acceptanceChecks: ["test.js exists", "tests pass"],
      order: 4,
      projectId,
    },
    {
      title: "M5 — build + package",
      description: "Build dist artifact + local run smoke",
      acceptanceChecks: ["build passes", "dist artifact exists", "cli smoke exits 0"],
      order: 5,
      projectId,
    },
    {
      title: "M6 — acceptance",
      description: "Acceptance matrix + READY_LOCAL gate",
      acceptanceChecks: ["all must requirements PASS", "no secrets", "summary written"],
      order: 6,
      projectId,
    },
  ];
}
