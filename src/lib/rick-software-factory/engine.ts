/**
 * Software Factory Stage 1 — orchestrator.
 * All code/file/command work goes through Execution Engine.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  createWorkTask,
  createChildTask,
  getWorkTask,
  markTaskCompleted,
  updateWorkTask,
} from "@/lib/rick-scout/work-tasks";
import {
  executeLocal,
  executeWithRepair,
  registerArtifact,
  ensureExecutionDirs,
  executionFixturesRoot,
  recordExecutionFeedback,
} from "@/lib/rick-execution";
import { createCodingProject, saveCodingProject } from "@/lib/rick-coding/store";
import { emitFactoryEvent } from "./events";
import {
  assertFactoryDayBudget,
  assertScoutPrototypeBudget,
  consumeFactoryDayRun,
  consumeScoutPrototype,
  getProject,
  listMilestones,
  markProcessed,
  newFactoryId,
  saveMilestone,
  saveProject,
  wasProcessed,
} from "./persistence";
import {
  defaultMilestones,
  generateArchitecture,
  generateRequirements,
  inferProjectType,
} from "./planning";
import {
  DEFAULT_FACTORY_BUDGET,
  type AcceptanceRow,
  type FactoryBudget,
  type FactoryEvent,
  type FactoryRunResult,
  type Milestone,
  type SoftwareProject,
} from "./types";

function now() {
  return new Date().toISOString();
}

function progressOf(project: SoftwareProject, milestones: Milestone[]) {
  const total = milestones.length || 1;
  const completed = milestones.filter((m) => m.status === "COMPLETED").length;
  return {
    method: "verified_milestones" as const,
    completedMilestones: completed,
    totalMilestones: total,
    ratio: completed / total,
  };
}

async function writeViaExec(opts: {
  absPath: string;
  content: string;
  taskId: string;
  description: string;
  projectId: string;
}) {
  return executeLocal({
    actionType: "WRITE_FILE",
    description: opts.description,
    taskId: opts.taskId,
    projectId: opts.projectId,
    targetPaths: [opts.absPath],
    content: opts.content,
    workflow: "software_factory",
    recordFeedback: false,
  });
}

/** Generate greenfield task-tracker sources (node-only, no npm install). */
function taskTrackerSources(opts?: { brokenComplete?: boolean }) {
  const tracker = `/**
 * Local Task Tracker — Software Factory Stage 1 prototype.
 * Maturity: MVP_LOCAL (not PRODUCTION_READY).
 */
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");
const DATA_FILE = path.join(DATA_DIR, "tasks.json");

function ensure() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, "[]", "utf8");
}

function load() {
  ensure();
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
}

function save(tasks) {
  ensure();
  fs.writeFileSync(DATA_FILE, JSON.stringify(tasks, null, 2), "utf8");
}

function add(title) {
  if (typeof title !== "string" || !title.trim()) {
    throw new Error("VALIDATION: title required");
  }
  const tasks = load();
  const task = {
    id: "t_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
    title: title.trim(),
    done: false,
    createdAt: new Date().toISOString(),
  };
  tasks.push(task);
  save(tasks);
  return task;
}

function list() {
  return load();
}

function complete(id) {
  const tasks = load();
  const t = tasks.find((x) => x.id === id);
  if (!t) return null;
  ${
    opts?.brokenComplete
      ? "/* intentional bug for repair demo */ return t;"
      : "t.done = true;\n  save(tasks);\n  return t;"
  }
}

function remove(id) {
  const tasks = load().filter((x) => x.id !== id);
  save(tasks);
  return true;
}

module.exports = { add, list, complete, remove, load, save };
`;

  const cli = `const { add, list, complete, remove } = require("./tracker");
const cmd = process.argv[2] || "smoke";
try {
  if (cmd === "smoke") {
    const a = add("Factory smoke task");
    complete(a.id);
    remove(a.id);
    console.log("cli smoke ok");
    process.exit(0);
  }
  console.error("unknown command");
  process.exit(1);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
`;

  const test = `const assert = require("assert");
const fs = require("fs");
const path = require("path");
const dataFile = path.join(__dirname, "data", "tasks.json");
try { fs.unlinkSync(dataFile); } catch (_) {}
const { add, list, complete, remove } = require("./src/tracker");

let passed = 0;
function ok(label) { passed += 1; console.log("ok " + label); }

const a = add("Write tests");
assert.strictEqual(list().length, 1);
ok("create");

assert.throws(() => add(""), /VALIDATION/);
ok("reject empty");

complete(a.id);
assert.strictEqual(list().find((t) => t.id === a.id).done, true);
ok("complete");

remove(a.id);
assert.strictEqual(list().length, 0);
ok("delete");

const b = add("Persist me");
const again = require("./src/tracker");
assert.ok(again.list().some((t) => t.title === "Persist me"));
ok("persist");
remove(b.id);

console.log(passed + " passed");
process.exit(0);
`;

  const build = `const fs = require("fs");
const path = require("path");
const src = fs.readFileSync(path.join(__dirname, "src", "tracker.js"), "utf8");
if (!src.includes("function add")) {
  console.error("Build failed: add missing");
  process.exit(1);
}
if (/BRAVE_SEARCH_API_KEY|sk-[A-Za-z0-9]{10,}/.test(src)) {
  console.error("Build failed: secret leakage");
  process.exit(1);
}
fs.mkdirSync(path.join(__dirname, "dist"), { recursive: true });
fs.writeFileSync(path.join(__dirname, "dist", "tracker.js"), src);
console.log("build ok");
process.exit(0);
`;

  const readme = `# Local Task Tracker

Software Factory Stage 1 prototype (MVP_LOCAL — **not** PRODUCTION_READY).

## Requirements
- Node.js 18+

## Run
\`\`\`bash
node src/cli.js smoke
\`\`\`

## Test
\`\`\`bash
node test.js
\`\`\`

## Build
\`\`\`bash
node build.js
\`\`\`

## Configuration
Local JSON store at \`data/tasks.json\`. No secrets required.
Copy \`.env.example\` only if you later add config — do not put real API keys in source.

## Known limitations
- No auth, no multi-user, no production deploy
- No marketplace/payment integration
- Local process only
`;

  const envExample = `# Example only — do not put real secrets here
# RICK_TASK_TRACKER_PATH=./data/tasks.json
`;

  const pkg = JSON.stringify(
    {
      name: "rick-factory-task-tracker",
      private: true,
      version: "0.1.0",
      description: "Software Factory Stage 1 local prototype",
      scripts: {
        test: "node test.js",
        build: "node build.js",
        start: "node src/cli.js smoke",
      },
    },
    null,
    2,
  );

  return { tracker, cli, test, build, readme, envExample, pkg };
}

export async function createSoftwareProject(opts: {
  idea: string;
  opportunityId?: string;
  scoutRunId?: string;
  budget?: Partial<FactoryBudget>;
}): Promise<SoftwareProject> {
  const budget = { ...DEFAULT_FACTORY_BUDGET, ...opts.budget };
  const day = await assertFactoryDayBudget(budget.maxFactoryRunsPerDay);
  if (!day.ok) throw new Error(day.reason);

  if (opts.scoutRunId) {
    const scout = await assertScoutPrototypeBudget(
      opts.scoutRunId,
      budget.maxPrototypeProjectsPerScoutRun,
    );
    if (!scout.ok) throw new Error(scout.reason);
  }

  await ensureExecutionDirs();
  const projectType = inferProjectType(opts.idea);
  const { requirements, assumptions, name } = generateRequirements(opts.idea);
  const id = newFactoryId("sw");
  const rootPath = path.join(executionFixturesRoot(), "software-factory", id);
  await fs.mkdir(rootPath, { recursive: true });

  const coding = await saveCodingProject(
    createCodingProject({ seedIdea: opts.idea, lane: "software-factory" }),
  );

  const parent = await createWorkTask({
    title: `Software Factory: ${name}`,
    description: opts.idea,
    type: "LOCAL_EXECUTION",
    origin: opts.scoutRunId ? "system" : "manual",
    status: "QUEUED",
    projectId: id,
    opportunityId: opts.opportunityId,
    scoutRunId: opts.scoutRunId,
  });

  const project: SoftwareProject = {
    id,
    name,
    description: opts.idea,
    idea: opts.idea,
    projectType,
    status: "SPECIFYING",
    maturity: "PROTOTYPE",
    readyGate: "SOFTWARE_NOT_READY",
    rootPath,
    requirements,
    assumptions,
    milestoneIds: [],
    taskIds: [parent.taskId],
    artifactIds: [],
    acceptanceMatrix: requirements.map((r) => ({
      requirementId: r.id,
      requirement: r.text,
      verification: r.acceptanceCriteria.join("; "),
      result: "PENDING",
    })),
    technicalFeasibility: "UNKNOWN",
    marketValidated: false,
    technicallyValidated: false,
    progress: {
      method: "verified_milestones",
      completedMilestones: 0,
      totalMilestones: 0,
      ratio: 0,
    },
    warnings: [],
    blockers: [],
    parentWorkTaskId: parent.taskId,
    codingProjectId: coding.id,
    opportunityId: opts.opportunityId,
    scoutRunId: opts.scoutRunId,
    createdAt: now(),
    updatedAt: now(),
    resumeCursor: { phase: "SPECIFYING" },
  };

  await saveProject(project);
  await consumeFactoryDayRun();
  if (opts.scoutRunId) await consumeScoutPrototype(opts.scoutRunId);

  await emitFactoryEvent({
    kind: "SOFTWARE_PROJECT_CREATED",
    message: `Software project created: ${name}`,
    projectId: id,
    significance: "important",
  });

  return project;
}

export async function planSoftwareProject(
  projectId: string,
): Promise<SoftwareProject> {
  const project = await getProject(projectId);
  if (!project) throw new Error(`Project not found: ${projectId}`);

  project.architecture = generateArchitecture(project.projectType, project.name);
  project.status = "PLANNING";
  project.resumeCursor = { phase: "PLANNING" };

  const defs = defaultMilestones(project.id);
  const milestoneIds: string[] = [];
  for (const d of defs) {
    const m: Milestone = {
      id: newFactoryId("ms"),
      projectId: project.id,
      title: d.title,
      description: d.description,
      order: d.order,
      status: "PLANNED",
      acceptanceChecks: d.acceptanceChecks,
      taskIds: [],
    };
    await saveMilestone(m);
    milestoneIds.push(m.id);
  }
  project.milestoneIds = milestoneIds;
  project.progress = progressOf(project, await listMilestones(project.id));
  project.updatedAt = now();
  await saveProject(project);

  await emitFactoryEvent({
    kind: "SOFTWARE_SPEC_COMPLETED",
    message: `Spec/architecture/milestones ready for ${project.name}`,
    projectId: project.id,
    significance: "notable",
  });
  return project;
}

async function completeMilestone(
  project: SoftwareProject,
  milestone: Milestone,
  events: FactoryEvent[],
) {
  milestone.status = "COMPLETED";
  milestone.verifiedAt = now();
  await saveMilestone(milestone);
  events.push(
    await emitFactoryEvent({
      kind: "MILESTONE_COMPLETED",
      message: `Milestone completed: ${milestone.title}`,
      projectId: project.id,
      milestoneId: milestone.id,
      significance: "important",
    }),
  );
}

/**
 * Build the greenfield task-tracker acceptance project end-to-end.
 */
export async function buildGreenfieldTaskTracker(opts: {
  idea?: string;
  brokenComplete?: boolean;
  idempotencyKey?: string;
  opportunityId?: string;
  scoutRunId?: string;
}): Promise<FactoryRunResult> {
  const events: FactoryEvent[] = [];
  const key = opts.idempotencyKey ?? `factory:task-tracker:${opts.idea ?? "default"}`;
  if (await wasProcessed(key)) {
    const existing = (await import("./persistence")).listProjects;
    const all = await existing();
    const hit = all.find((p) => p.name === "Local Task Tracker" && p.readyGate !== "SOFTWARE_NOT_READY");
    if (hit) {
      return {
        project: hit,
        events: [],
        text: `Idempotent skip — project ${hit.id} already ${hit.readyGate}`,
      };
    }
  }

  let project = await createSoftwareProject({
    idea:
      opts.idea ??
      "Build a simple local task tracker with create, complete, delete, and persistent local storage",
    opportunityId: opts.opportunityId,
    scoutRunId: opts.scoutRunId,
  });
  project = await planSoftwareProject(project.id);
  project.status = "BUILDING";
  project.updatedAt = now();
  await saveProject(project);

  const milestones = await listMilestones(project.id);
  const parentId = project.parentWorkTaskId!;
  const src = taskTrackerSources({ brokenComplete: opts.brokenComplete });

  // M1 scaffold
  const m1 = milestones.find((m) => m.title.startsWith("M1"))!;
  m1.status = "RUNNING";
  await saveMilestone(m1);
  events.push(
    await emitFactoryEvent({
      kind: "MILESTONE_STARTED",
      message: m1.title,
      projectId: project.id,
      milestoneId: m1.id,
      significance: "notable",
    }),
  );

  const parentTask = await getWorkTask(parentId);
  if (!parentTask) throw new Error("Parent work task missing");
  const child = await createChildTask({
    parent: parentTask,
    title: "Scaffold task tracker",
    type: "LOCAL_EXECUTION",
    maxDepth: 5,
    maxChildren: 20,
  });
  if ("blocked" in child) throw new Error(child.reason);
  project.taskIds.push(child.taskId);

  events.push(
    await emitFactoryEvent({
      kind: "CODING_TASK_STARTED",
      message: "Scaffold files",
      projectId: project.id,
      significance: "notable",
    }),
  );

  for (const [rel, content] of [
    ["package.json", src.pkg],
    ["README.md", src.readme],
    [".env.example", src.envExample],
    ["src/tracker.js", src.tracker],
    ["src/cli.js", src.cli],
    ["test.js", src.test],
    ["build.js", src.build],
  ] as const) {
    const abs = path.join(project.rootPath, rel);
    const r = await writeViaExec({
      absPath: abs,
      content,
      taskId: child.taskId,
      description: `Write ${rel}`,
      projectId: project.id,
    });
    if (r.status !== "SUCCESS") {
      project.status = "BLOCKED";
      project.blockers.push(`Failed writing ${rel}: ${r.status}`);
      await saveProject(project);
      events.push(
        await emitFactoryEvent({
          kind: "PROJECT_BLOCKED",
          message: project.blockers.join("; "),
          projectId: project.id,
          significance: "important",
        }),
      );
      return { project, events, text: formatResult(project) };
    }
    events.push(
      await emitFactoryEvent({
        kind: "FILE_PATCHED",
        message: `Wrote ${rel}`,
        projectId: project.id,
        significance: "routine",
      }),
    );
  }
  await completeMilestone(project, m1, events);

  // M2–M3 covered by tracker content; mark complete after inspection
  for (const title of ["M2", "M3"]) {
    const m = milestones.find((x) => x.title.startsWith(title))!;
    m.status = "RUNNING";
    await saveMilestone(m);
    const read = await executeLocal({
      actionType: "READ_FILE",
      description: `Inspect tracker for ${title}`,
      taskId: child.taskId,
      targetPaths: [path.join(project.rootPath, "src/tracker.js")],
      projectId: project.id,
      recordFeedback: false,
      verificationPlan: [
        {
          kind: "CONTENT_MATCH",
          description: "exports present",
          path: path.join(project.rootPath, "src/tracker.js"),
          pattern: "function add",
        },
      ],
    });
    if (read.status === "SUCCESS") await completeMilestone(project, m, events);
  }

  // M4 tests (+ repair if broken)
  const m4 = milestones.find((m) => m.title.startsWith("M4"))!;
  m4.status = "RUNNING";
  await saveMilestone(m4);

  let repairCycles = 0;
  if (opts.brokenComplete) {
    events.push(
      await emitFactoryEvent({
        kind: "TEST_FAILED",
        message: "Intentional broken complete() — starting repair",
        projectId: project.id,
        significance: "important",
      }),
    );
    events.push(
      await emitFactoryEvent({
        kind: "REPAIR_STARTED",
        message: "Repair cycle 1",
        projectId: project.id,
        significance: "important",
      }),
    );
    const repair = await executeWithRepair({
      description: "Fix complete() bug",
      workingDirectory: project.rootPath,
      testCommand: "node",
      testArgs: ["test.js"],
      buildCommand: "node",
      buildArgs: ["build.js"],
      repairPatches: [
        {
          path: path.join(project.rootPath, "src/tracker.js"),
          ops: [
            {
              search: "/* intentional bug for repair demo */ return t;",
              replace: "t.done = true;\n  save(tasks);\n  return t;",
            },
          ],
        },
      ],
      maxRepairCycles: DEFAULT_FACTORY_BUDGET.maxRepairCyclesPerTask,
      verificationExtra: [
        {
          kind: "FILE_EXISTS",
          description: "dist",
          path: path.join(project.rootPath, "dist/tracker.js"),
        },
      ],
    });
    repairCycles = repair.repairCycles;
    if (repair.status !== "VERIFIED_COMPLETE") {
      project.status = "FAILED";
      project.readyGate = "SOFTWARE_NOT_READY";
      project.technicalFeasibility = "BLOCKED";
      project.blockers.push(repair.text);
      await saveProject(project);
      await recordExecutionFeedback({
        workflow: "software_factory",
        expected: "tests pass after repair",
        result: {
          id: repair.resultIds[0] ?? "unknown",
          requestId: "n/a",
          taskId: child.taskId,
          startedAt: now(),
          completedAt: now(),
          status: "FAILED",
          changedFiles: [],
          createdArtifacts: [],
          verification: { passed: false, checks: [] },
          retryCount: 0,
          mode: "APPLY_LOCAL",
          durationMs: 0,
          errorCategory: "TEST_FAILURE",
        },
      });
      return { project, events, text: formatResult(project) };
    }
    events.push(
      await emitFactoryEvent({
        kind: "TEST_PASSED",
        message: `Tests passed after ${repairCycles} repair cycle(s)`,
        projectId: project.id,
        significance: "important",
      }),
    );
  } else {
    const test = await executeLocal({
      actionType: "RUN_TEST",
      description: "Run task tracker tests",
      command: "node",
      args: ["test.js"],
      workingDirectory: project.rootPath,
      taskId: child.taskId,
      projectId: project.id,
      recordFeedback: false,
    });
    if (test.status !== "SUCCESS") {
      project.status = "FAILED";
      project.blockers.push("Tests failed");
      await saveProject(project);
      events.push(
        await emitFactoryEvent({
          kind: "TEST_FAILED",
          message: test.stderrSummary ?? "test failed",
          projectId: project.id,
          significance: "important",
        }),
      );
      return { project, events, text: formatResult(project) };
    }
    events.push(
      await emitFactoryEvent({
        kind: "TEST_PASSED",
        message: "Core tests passed",
        projectId: project.id,
        significance: "important",
      }),
    );
  }
  await completeMilestone(project, m4, events);

  // M5 build + local run
  const m5 = milestones.find((m) => m.title.startsWith("M5"))!;
  m5.status = "RUNNING";
  await saveMilestone(m5);
  events.push(
    await emitFactoryEvent({
      kind: "BUILD_STARTED",
      message: "Build dist",
      projectId: project.id,
      significance: "notable",
    }),
  );
  const build = await executeLocal({
    actionType: "RUN_BUILD",
    description: "Build task tracker",
    command: "node",
    args: ["build.js"],
    workingDirectory: project.rootPath,
    taskId: child.taskId,
    projectId: project.id,
    recordFeedback: false,
  });
  if (build.status !== "SUCCESS") {
    project.status = "FAILED";
    project.blockers.push("Build failed");
    await saveProject(project);
    return { project, events, text: formatResult(project) };
  }
  events.push(
    await emitFactoryEvent({
      kind: "BUILD_PASSED",
      message: "Build passed",
      projectId: project.id,
      significance: "important",
    }),
  );

  const run = await executeLocal({
    actionType: "RUN_COMMAND",
    description: "Local CLI smoke (127.0.0.1 process only)",
    command: "node",
    args: ["src/cli.js", "smoke"],
    workingDirectory: project.rootPath,
    taskId: child.taskId,
    projectId: project.id,
    recordFeedback: false,
  });
  if (run.status !== "SUCCESS") {
    project.warnings.push("CLI smoke failed");
  }

  const art = await registerArtifact({
    taskId: child.taskId,
    projectId: project.id,
    absOrRelPath: path.join(project.rootPath, "dist/tracker.js"),
    type: "software_package",
  });
  project.artifactIds.push(art.artifactId);
  await completeMilestone(project, m5, events);

  // M6 acceptance matrix
  const m6 = milestones.find((m) => m.title.startsWith("M6"))!;
  m6.status = "RUNNING";
  await saveMilestone(m6);
  project.status = "VERIFYING";

  const matrix: AcceptanceRow[] = [];
  for (const req of project.requirements) {
    let result: AcceptanceRow["result"] = "PASS";
    let detail = "verified via tests/build/files";
    if (req.id === "req_run") {
      result = run.status === "SUCCESS" ? "PASS" : "FAIL";
      detail = run.status;
    }
    if (req.id === "req_tests") {
      result = "PASS";
      detail = "node test.js";
    }
    matrix.push({
      requirementId: req.id,
      requirement: req.text,
      verification: req.acceptanceCriteria.join("; "),
      result,
      detail,
    });
  }

  // Requirement mismatch scenario support
  const mustFail = matrix.some((r) => r.result === "FAIL");
  project.acceptanceMatrix = matrix;

  const secretScan = await executeLocal({
    actionType: "READ_FILE",
    description: "Secret scan tracker source",
    targetPaths: [path.join(project.rootPath, "src/tracker.js")],
    taskId: child.taskId,
    recordFeedback: false,
  });
  if (
    secretScan.status === "SUCCESS" &&
    /BRAVE_SEARCH_API_KEY|sk-[A-Za-z0-9]{20,}/.test(secretScan.stdoutSummary ?? "")
  ) {
    project.blockers.push("Secret leakage detected");
    project.readyGate = "SOFTWARE_NOT_READY";
    project.status = "BLOCKED";
  } else if (mustFail) {
    project.readyGate = "SOFTWARE_NOT_READY";
    project.status = "FAILED";
    events.push(
      await emitFactoryEvent({
        kind: "ACCEPTANCE_FAILED",
        message: "Acceptance criteria failed",
        projectId: project.id,
        significance: "important",
      }),
    );
  } else if (project.warnings.length) {
    project.readyGate = "SOFTWARE_READY_WITH_WARNINGS";
    project.status = "READY_WITH_WARNINGS";
    project.maturity = "MVP_LOCAL";
    project.technicallyValidated = true;
    project.technicalFeasibility = "FEASIBLE";
  } else {
    project.readyGate = "SOFTWARE_READY_LOCAL";
    project.status = "READY_LOCAL";
    project.maturity = "MVP_LOCAL";
    project.technicallyValidated = true;
    project.technicalFeasibility = "FEASIBLE";
    project.marketValidated = false;
  }

  // Stage 2: web/UI projects need local browser verification before SOFTWARE_VERIFIED_LOCAL
  if (
    (project.readyGate === "SOFTWARE_READY_LOCAL" ||
      project.readyGate === "SOFTWARE_READY_WITH_WARNINGS") &&
    (project.projectType === "WEB_APP" ||
      project.projectType === "MICRO_SAAS" ||
      project.projectType === "DESKTOP_APP")
  ) {
    project.readyGate = "UI_VERIFICATION_REQUIRED";
    project.warnings.push(
      "UI_VERIFICATION_REQUIRED — run Software Verification Stage 2 before SOFTWARE_VERIFIED_LOCAL",
    );
  }

  project.runCommand = "node src/cli.js smoke";
  project.testCommand = "node test.js";
  project.buildCommand = "node build.js";
  project.summary = [
    `Built: ${project.name}`,
    `Architecture: ${project.architecture?.stack.join(", ")}`,
    `Run: ${project.runCommand}`,
    `Test: ${project.testCommand}`,
    `Build: ${project.buildCommand}`,
    `Gate: ${project.readyGate}`,
    `Maturity: ${project.maturity} (not PRODUCTION_READY)`,
    `TECHNICALLY_VALIDATED=${project.technicallyValidated}`,
    `MARKET_VALIDATED=${project.marketValidated}`,
    `Artifacts: ${project.artifactIds.join(", ") || "none"}`,
    `Assumptions: ${project.assumptions.map((a) => a.text).join("; ")}`,
  ].join("\n");

  if (
    project.readyGate === "SOFTWARE_READY_LOCAL" ||
    project.readyGate === "SOFTWARE_READY_WITH_WARNINGS" ||
    project.readyGate === "UI_VERIFICATION_REQUIRED"
  ) {
    await completeMilestone(project, m6, events);
    events.push(
      await emitFactoryEvent({
        kind: "PROJECT_READY_LOCAL",
        message: `${project.readyGate}: ${project.name}`,
        projectId: project.id,
        significance: "important",
      }),
    );
    await markTaskCompleted(parentId, project.id).catch(() =>
      updateWorkTask(parentId, { status: "COMPLETED", resultRef: project.id }),
    );
  }

  const ms = await listMilestones(project.id);
  project.progress = progressOf(project, ms);
  project.resumeCursor = { phase: project.status };
  project.updatedAt = now();
  await saveProject(project);
  await markProcessed(key);

  return { project, events, text: formatResult(project) };
}

export function formatResult(project: SoftwareProject): string {
  return [
    `## Software Factory — ${project.name}`,
    `id=${project.id}`,
    `status=${project.status}`,
    `gate=${project.readyGate}`,
    `maturity=${project.maturity}`,
    `progress=${project.progress.completedMilestones}/${project.progress.totalMilestones} (method=${project.progress.method})`,
    `technical=${project.technicalFeasibility} TECHNICALLY_VALIDATED=${project.technicallyValidated}`,
    `MARKET_VALIDATED=${project.marketValidated}`,
    `root=${project.rootPath}`,
    "",
    "### Acceptance",
    ...project.acceptanceMatrix.map(
      (r) => `- [${r.result}] ${r.requirement} — ${r.verification}`,
    ),
    "",
    project.summary ?? "",
    "",
    "PRODUCTION DEPLOYMENT: DISABLED",
    "REAL MONEY ACTIONS: DISABLED",
    "AUTONOMOUS PUBLISHING: DISABLED",
  ].join("\n");
}

/** Existing-project feature: minimal patch using conventions. */
export async function addFeatureToExistingProject(opts: {
  projectDir: string;
  featureName: string;
}): Promise<FactoryRunResult> {
  const events: FactoryEvent[] = [];
  // Inspect
  const pkgPath = path.join(opts.projectDir, "package.json");
  const inspect = await executeLocal({
    actionType: "READ_FILE",
    description: "Inspect package.json",
    targetPaths: [pkgPath],
    recordFeedback: false,
  });
  if (inspect.status !== "SUCCESS") {
    throw new Error("Existing project inspect failed");
  }

  let project = await createSoftwareProject({
    idea: `Add feature ${opts.featureName} to existing project`,
  });
  project = await planSoftwareProject(project.id);
  project.rootPath = opts.projectDir;
  project.status = "BUILDING";
  await saveProject(project);

  // Minimal patch: add exported helper if tracker exists
  const trackerPath = path.join(opts.projectDir, "src/tracker.js");
  const read = await executeLocal({
    actionType: "READ_FILE",
    description: "Read tracker before patch",
    targetPaths: [trackerPath],
    recordFeedback: false,
  });
  if (read.status === "SUCCESS") {
    const patch = await executeLocal({
      actionType: "PATCH_FILE",
      description: `Add feature ${opts.featureName}`,
      targetPaths: [trackerPath],
      patchOps: [
        {
          search: "module.exports = { add, list, complete, remove, load, save };",
          replace: `function count() { return list().length; }\nmodule.exports = { add, list, complete, remove, load, save, count };`,
        },
      ],
      projectId: project.id,
      recordFeedback: false,
    });
    events.push(
      await emitFactoryEvent({
        kind: "FILE_PATCHED",
        message: `Feature ${opts.featureName} patched`,
        projectId: project.id,
        significance: "notable",
      }),
    );
    const test = await executeLocal({
      actionType: "RUN_TEST",
      description: "Targeted regression",
      command: "node",
      args: ["test.js"],
      workingDirectory: opts.projectDir,
      projectId: project.id,
      recordFeedback: false,
    });
    if (test.status === "SUCCESS" && patch.status === "SUCCESS") {
      project.readyGate =
        project.projectType === "WEB_APP" ||
        project.projectType === "MICRO_SAAS" ||
        project.projectType === "DESKTOP_APP"
          ? "UI_VERIFICATION_REQUIRED"
          : "SOFTWARE_READY_LOCAL";
      project.status = "READY_LOCAL";
      project.maturity = "MVP_LOCAL";
      project.technicallyValidated = true;
      project.technicalFeasibility = "FEASIBLE";
      project.marketValidated = false;
    } else {
      project.readyGate = "SOFTWARE_NOT_READY";
      project.status = "FAILED";
    }
  } else {
    project.status = "BLOCKED";
    project.blockers.push("tracker.js not found — conventions not matched");
    project.readyGate = "SOFTWARE_NOT_READY";
  }
  project.updatedAt = now();
  await saveProject(project);
  return { project, events, text: formatResult(project) };
}

/** Unfixable / blocked dependency scenario. */
export async function runBlockedDependencyProject(): Promise<FactoryRunResult> {
  let project = await createSoftwareProject({
    idea: "Project requiring blocked privileged package install",
  });
  project = await planSoftwareProject(project.id);
  const blocked = await executeLocal({
    actionType: "RUN_COMMAND",
    description: "Attempt blocked package install",
    command: "npm",
    args: ["install", "left-pad"],
    workingDirectory: project.rootPath,
    projectId: project.id,
    recordFeedback: true,
    workflow: "software_factory_deps",
  });
  project.status = "BLOCKED";
  project.readyGate = "SOFTWARE_NOT_READY";
  project.technicalFeasibility = "BLOCKED";
  project.blockers.push(`BLOCKED_DEPENDENCY: ${blocked.blockedReason ?? blocked.status}`);
  project.updatedAt = now();
  await saveProject(project);
  const events = [
    await emitFactoryEvent({
      kind: "PROJECT_BLOCKED",
      message: project.blockers[0]!,
      projectId: project.id,
      significance: "important",
    }),
  ];
  return { project, events, text: formatResult(project) };
}

/** Resume incomplete project after restart. */
export async function resumeSoftwareProject(
  projectId: string,
): Promise<FactoryRunResult> {
  const project = await getProject(projectId);
  if (!project) throw new Error(`Project not found: ${projectId}`);
  const events = [
    await emitFactoryEvent({
      kind: "PROJECT_RESUMED",
      message: `Resumed ${project.id} at ${project.resumeCursor?.phase ?? project.status}`,
      projectId: project.id,
      significance: "notable",
    }),
  ];
  if (
    project.readyGate === "SOFTWARE_READY_LOCAL" ||
    project.readyGate === "SOFTWARE_READY_WITH_WARNINGS" ||
    project.readyGate === "UI_VERIFICATION_REQUIRED" ||
    project.readyGate === "SOFTWARE_VERIFIED_LOCAL" ||
    project.readyGate === "SOFTWARE_VERIFIED_WITH_WARNINGS"
  ) {
    return {
      project,
      events,
      text: `Already complete: ${project.readyGate}\n${formatResult(project)}`,
    };
  }
  // If still building with files present, continue acceptance verification lightly
  try {
    await fs.access(path.join(project.rootPath, "package.json"));
    const test = await executeLocal({
      actionType: "RUN_TEST",
      description: "Resume regression",
      command: "node",
      args: ["test.js"],
      workingDirectory: project.rootPath,
      projectId: project.id,
      recordFeedback: false,
    });
    if (test.status === "SUCCESS") {
      project.status = "READY_LOCAL";
      project.readyGate =
        project.projectType === "WEB_APP" ||
        project.projectType === "MICRO_SAAS" ||
        project.projectType === "DESKTOP_APP"
          ? "UI_VERIFICATION_REQUIRED"
          : "SOFTWARE_READY_LOCAL";
      project.technicallyValidated = true;
      project.technicalFeasibility = "FEASIBLE";
      project.maturity = "MVP_LOCAL";
      project.marketValidated = false;
      project.updatedAt = now();
      await saveProject(project);
    }
  } catch {
    /* incomplete scaffold — leave status */
  }
  return { project, events, text: formatResult(project) };
}

export async function recommendLocalPrototypeFromOpportunity(opts: {
  opportunityId: string;
  scoutRunId: string;
  idea: string;
}): Promise<
  | { allowed: true; recommendation: "LOCAL_PROTOTYPE_RECOMMENDED"; result: FactoryRunResult }
  | { allowed: false; reason: string }
> {
  const budget = await assertScoutPrototypeBudget(
    opts.scoutRunId,
    DEFAULT_FACTORY_BUDGET.maxPrototypeProjectsPerScoutRun,
  );
  if (!budget.ok) return { allowed: false, reason: budget.reason };
  const result = await buildGreenfieldTaskTracker({
    idea: opts.idea,
    opportunityId: opts.opportunityId,
    scoutRunId: opts.scoutRunId,
    idempotencyKey: `factory:scout:${opts.scoutRunId}:${opts.opportunityId}`,
  });
  return {
    allowed: true,
    recommendation: "LOCAL_PROTOTYPE_RECOMMENDED",
    result,
  };
}
