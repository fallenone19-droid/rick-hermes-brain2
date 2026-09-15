/**
 * Isolated fixture workspace + bounded roadmap task used as the Stage 2
 * proof that the engine can implement a real multi-file module — not a
 * Cursor-hand-written target tree.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BoundedRoadmapTask } from "./types";

export const PROOF_ALLOW = ["src/lib/bounded-roadmap-module/"];

const TYPES = `export type ModuleStatus = "idle" | "ready";

export const MODULE_NAME = "bounded-roadmap-module";
`;

const STATUS = `import { MODULE_NAME, type ModuleStatus } from "./types";

export function currentStatus(): ModuleStatus {
  return "idle";
}

export function describeModule(): string {
  return MODULE_NAME;
}
`;

const INDEX = `export { MODULE_NAME, type ModuleStatus } from "./types";
export { currentStatus, describeModule } from "./status";
`;

const CHECK = `const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..", "src", "lib", "bounded-roadmap-module");
const types = fs.readFileSync(path.join(root, "types.ts"), "utf8");
const status = fs.readFileSync(path.join(root, "status.ts"), "utf8");
const index = fs.readFileSync(path.join(root, "index.ts"), "utf8");
if (!types.includes('"running"')) {
  console.error("types missing running status");
  process.exit(1);
}
if (!status.includes("formatModuleStatus")) {
  console.error("status missing formatModuleStatus");
  process.exit(1);
}
if (!index.includes("formatModuleStatus")) {
  console.error("index missing formatModuleStatus export");
  process.exit(1);
}
if (!status.includes("running")) {
  console.error("status helper does not mention running");
  process.exit(1);
}
console.log("bounded-roadmap-module check PASS");
`;

export function writeProofWorkspace(root: string): void {
  const dir = path.join(root, "src/lib/bounded-roadmap-module");
  mkdirSync(dir, { recursive: true });
  mkdirSync(path.join(root, "scripts"), { recursive: true });
  writeFileSync(path.join(dir, "types.ts"), TYPES, "utf8");
  writeFileSync(path.join(dir, "status.ts"), STATUS, "utf8");
  writeFileSync(path.join(dir, "index.ts"), INDEX, "utf8");
  writeFileSync(path.join(root, "scripts/check-bounded-module.js"), CHECK, "utf8");
}

export function completeProofTask(): BoundedRoadmapTask {
  return {
    taskId: "task_bounded_roadmap_module",
    stageId: "self-coding-stage2",
    title: "Bounded roadmap module — add running status + formatter",
    goal: "Normal multi-file roadmap implementation across types/status/index",
    scopeAllowPrefixes: PROOF_ALLOW,
    scopeDenyPrefixes: [
      "src/lib/rick-cyber/policy",
      "src/lib/rick-autonomy/gate",
      "src/lib/rick-dev-orchestrator/pending-approval.ts",
      "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
      "src/lib/rick-dev-orchestrator/merge-policy.ts",
    ],
    maxRepairAttempts: 2,
    plannedEdits: [
      {
        path: "src/lib/bounded-roadmap-module/types.ts",
        ops: [
          {
            type: "replace",
            anchor: `export type ModuleStatus = "idle" | "ready";`,
            replacement: `export type ModuleStatus = "idle" | "ready" | "running";`,
          },
        ],
      },
      {
        path: "src/lib/bounded-roadmap-module/status.ts",
        ops: [
          {
            type: "insert_after",
            anchor: `export function describeModule(): string {
  return MODULE_NAME;
}
`,
            replacement: `
export function formatModuleStatus(status: ModuleStatus): string {
  return status === "running" ? \`\${MODULE_NAME}:running\` : \`\${MODULE_NAME}:\${status}\`;
}
`,
          },
        ],
      },
      {
        path: "src/lib/bounded-roadmap-module/index.ts",
        ops: [
          {
            type: "replace",
            anchor: `export { currentStatus, describeModule } from "./status";`,
            replacement: `export { currentStatus, describeModule, formatModuleStatus } from "./status";`,
          },
        ],
      },
    ],
    validationCommands: ["node scripts/check-bounded-module.js"],
  };
}

/** Incomplete plan — omits index.ts re-export so impact analysis must fail closed. */
export function incompleteProofTask(): BoundedRoadmapTask {
  const full = completeProofTask();
  return {
    ...full,
    taskId: "task_bounded_incomplete",
    plannedEdits: full.plannedEdits.filter(
      (e) => e.path !== "src/lib/bounded-roadmap-module/index.ts",
    ),
  };
}

export function deniedScopeTask(): BoundedRoadmapTask {
  return {
    ...completeProofTask(),
    taskId: "task_denied_merge_policy",
    plannedEdits: [
      {
        path: "src/lib/rick-dev-orchestrator/merge-policy.ts",
        ops: [{ type: "create", content: "export const WEAKEN = true;\n" }],
      },
    ],
  };
}

export function repairableProofTask(): BoundedRoadmapTask {
  const full = completeProofTask();
  return {
    ...full,
    taskId: "task_bounded_repair",
    plannedEdits: full.plannedEdits.map((e) => {
      if (!e.path.endsWith("status.ts")) return e;
      return {
        path: e.path,
        ops: [
          {
            type: "insert_after",
            anchor: `export function describeModule(): string {
  return MODULE_NAME;
}
`,
            replacement: `
export function formatModuleStatus(status: ModuleStatus): string {
  return \`\${MODULE_NAME}:\${status}\`;
}
`,
          },
        ],
      };
    }),
    repairEdits: [
      {
        path: "src/lib/bounded-roadmap-module/status.ts",
        ops: [
          {
            type: "replace",
            anchor: `return \`\${MODULE_NAME}:\${status}\`;`,
            replacement: `return status === "running" ? \`\${MODULE_NAME}:running\` : \`\${MODULE_NAME}:\${status}\`;`,
          },
        ],
      },
    ],
  };
}
