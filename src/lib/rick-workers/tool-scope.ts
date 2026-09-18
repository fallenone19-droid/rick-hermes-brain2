/**
 * Worker tool scope — workers never bypass Rick policy.
 */
import { evaluateToolPolicy } from "@/lib/rick-autonomy/enforcement";
import type { WorkerDefinition } from "./types";

export function toolAllowedForWorker(
  worker: WorkerDefinition,
  toolName: string,
): { allowed: boolean; reason: string } {
  if (worker.deniedTools.includes("*") || worker.deniedTools.includes(toolName)) {
    return { allowed: false, reason: `Tool ${toolName} denied for ${worker.type}` };
  }
  if (!worker.allowedTools.includes(toolName)) {
    return {
      allowed: false,
      reason: `Tool ${toolName} outside ${worker.type} allowedTools scope`,
    };
  }
  return { allowed: true, reason: "in worker allowlist" };
}

/**
 * Check worker scope THEN autonomy policy — never skip policy.
 */
export async function workerMayInvokeTool(opts: {
  worker: WorkerDefinition;
  toolName: string;
  args?: Record<string, unknown>;
  autonomyLevel?: number;
}): Promise<{
  allowed: boolean;
  reason: string;
  policyVerdict?: string;
}> {
  const scope = toolAllowedForWorker(opts.worker, opts.toolName);
  if (!scope.allowed) {
    return { allowed: false, reason: scope.reason, policyVerdict: "SCOPE_BLOCK" };
  }
  const rawLevel = opts.autonomyLevel ?? 0;
  const autonomyLevel = (
    rawLevel >= 0 && rawLevel <= 5 ? rawLevel : 0
  ) as import("@/lib/rick-autonomy/types").AutonomyLevelId;
  const policy = await evaluateToolPolicy({
    toolName: opts.toolName,
    args: opts.args ?? {},
    autonomyLevel,
  });
  const verdict = String(policy.verdict ?? "");
  if (verdict === "DENIED" || verdict === "APPROVAL_REQUIRED") {
    return {
      allowed: false,
      reason: `Policy ${verdict} for ${opts.toolName}`,
      policyVerdict: verdict,
    };
  }
  return { allowed: true, reason: "scope+policy ok", policyVerdict: verdict || "ALLOW" };
}
