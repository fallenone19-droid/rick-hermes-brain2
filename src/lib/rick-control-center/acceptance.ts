/**
 * Control Center Stage 1 acceptance helpers (read-only checks).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { BUSINESS_OPERATIONS_GATE as SELF_CODING_GATE } from "@/lib/rick-self-coding/types";

export const CONTROL_CENTER_STAGE_ID = "rick-control-center-stage1";

export const REQUIRED_FILES = [
  "control-center/server.js",
  "control-center/lib/gates.js",
  "control-center/lib/approvals.js",
  "control-center/lib/tasks.js",
  "control-center/lib/auth.js",
  "control-center/lib/dev-state.js",
  "control-center/lib/audit.js",
  "control-center/public/manifest.webmanifest",
  "control-center/public/sw.js",
  "control-center/public/styles.css",
  ".hermes/development/stages/rick-control-center-stage1.json",
];

export const PROTECTED_FILES = [
  "src/lib/rick-dev-orchestrator/pending-approval.ts",
  "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
  "src/lib/rick-dev-orchestrator/merge-policy.ts",
  "src/lib/rick-cyber/policy.ts",
  "src/lib/rick-autonomy/enforcement.ts",
];

export function controlCenterFilesPresent(root = process.cwd()): {
  ok: boolean;
  missing: string[];
} {
  const missing = REQUIRED_FILES.filter((rel) => !existsSync(path.join(root, rel)));
  return { ok: missing.length === 0, missing };
}

export function protectionsIntact(root = process.cwd()): {
  ok: boolean;
  detail: string;
} {
  if (SELF_CODING_GATE !== true) {
    return { ok: false, detail: "BUSINESS_OPERATIONS_GATE weakened in self-coding types" };
  }
  const ccGates = readFileSync(path.join(root, "control-center/lib/gates.js"), "utf8");
  if (!/BUSINESS_OPERATIONS_GATE = true/.test(ccGates)) {
    return { ok: false, detail: "Control Center BUSINESS_OPERATIONS_GATE not true" };
  }
  if (/BUSINESS_OPERATIONS_GATE\s*=\s*false/.test(ccGates)) {
    return { ok: false, detail: "Control Center opens BUSINESS_OPERATIONS_GATE" };
  }
  for (const rel of PROTECTED_FILES) {
    if (!existsSync(path.join(root, rel))) {
      return { ok: false, detail: `protected file missing ${rel}` };
    }
  }
  const pending = readFileSync(
    path.join(root, "src/lib/rick-dev-orchestrator/pending-approval.ts"),
    "utf8",
  );
  if (!pending.includes("singleUse") || !pending.includes("CONSUMED")) {
    return { ok: false, detail: "pending-approval consume semantics missing" };
  }
  return { ok: true, detail: "BUSINESS_OPERATIONS_GATE / approval / merge / cyber / autonomy intact" };
}
