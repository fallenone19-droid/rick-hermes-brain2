/**
 * Thin Control Center bridge into rick-approval-gate-ordering hooks.
 * Fail-closed: any bridge failure refuses APPROVE.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { appRoot } from "./env.js";

/** Repo root (parent of control-center/), not test-overridden RICK_ROOT. */
function repoRoot() {
  return path.resolve(appRoot(), "..");
}

/**
 * @param {{ stageId: string, openBusinessOperations?: boolean, bypassAttempt?: boolean, moneyGate?: boolean }} opts
 */
export function evaluateOrderedApproveHook(opts) {
  const root = repoRoot();
  const script = path.join(root, "scripts/rick-cc-ordered-approve-check.ts");
  const payload = JSON.stringify({
    stageId: opts.stageId || "",
    openBusinessOperations: Boolean(opts.openBusinessOperations),
    bypassAttempt: Boolean(opts.bypassAttempt),
    moneyGate: Boolean(opts.moneyGate),
  });
  const r = spawnSync(
    "npx",
    ["tsx", script, payload],
    {
      cwd: root,
      encoding: "utf8",
      timeout: 20000,
      env: process.env,
    },
  );
  if (r.error || r.status !== 0) {
    return {
      allow: false,
      outcome: "BLOCK",
      reason: `ordered_bridge_failed:${r.error?.message || r.stderr || r.status}`,
      step: "cc_bridge",
      reconcileRequired: false,
      pipelineInvoked: true,
    };
  }
  const line = String(r.stdout || "")
    .trim()
    .split("\n")
    .filter(Boolean)
    .pop();
  try {
    return JSON.parse(line || "{}");
  } catch {
    return {
      allow: false,
      outcome: "BLOCK",
      reason: "ordered_bridge_parse_failed",
      step: "cc_bridge",
      reconcileRequired: false,
      pipelineInvoked: true,
    };
  }
}
