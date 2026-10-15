/**
 * Least privilege for Rick managers and workers — Goals.md enforcement layer.
 * Complements per-worker allowlists (rick-workers/tool-scope) and provider credential binding.
 */
import {
  getToolConsequenceDescriptor,
  isRealConsequentialExecution,
  SYSTEM_META_TOOLS,
  type ToolConsequence,
} from "@/lib/rick-autonomy/consequence";
import { PROVIDER_REGISTRY } from "@/lib/rick-cyber/providers";

export type RickPrincipal = "worker" | "manager" | "cursor_worker";

/** Actions that only human gates may perform — never workers or managers directly. */
export const GATE_ONLY_ACTIONS = new Set([
  "merge",
  "publish",
  "spend",
  "send",
  "contact",
]);

/** Workers never publish, spend, deploy, or send — even package-only tool identities. */
const WORKER_FORBIDDEN_CONSEQUENCES = new Set<ToolConsequence>([
  "PUBLISH",
  "DEPLOY",
  "FINANCIAL",
  "EXTERNAL_COMMUNICATION",
  "LOCAL_DESTRUCTIVE",
  "ACCOUNT_CHANGE",
  "CREDENTIAL_ACCESS",
]);

function normAction(action: string): string {
  return String(action || "").trim().toLowerCase();
}

export function principalMayPerformAction(
  principal: RickPrincipal,
  action: string,
): boolean {
  void principal;
  return !GATE_ONLY_ACTIONS.has(normAction(action));
}

/** @deprecated Prefer principalMayPerformAction("worker", action) */
export function workerMay(action: string): boolean {
  return principalMayPerformAction("worker", action);
}

export function managerMay(action: string): boolean {
  return principalMayPerformAction("manager", action);
}

/**
 * Deny consequential tool execution for bounded principals.
 * Managers may still use gate/meta tools; workers and Cursor cloud workers may not execute live consequential tools.
 */
export function toolDeniedByLeastPrivilege(
  principal: RickPrincipal,
  toolName: string,
  args: Record<string, unknown> = {},
): { denied: boolean; reason: string } {
  const tool = String(toolName || "").trim();
  if (!tool || tool === "worker.execute") {
    return { denied: false, reason: "ok" };
  }

  if (principal === "manager" && SYSTEM_META_TOOLS.has(tool)) {
    return { denied: false, reason: "manager gate/meta tool" };
  }

  const desc = getToolConsequenceDescriptor(tool);
  if (desc.consequence === "READ_ONLY") {
    return { denied: false, reason: "read-only tool" };
  }

  if (principal !== "manager") {
    if (WORKER_FORBIDDEN_CONSEQUENCES.has(desc.consequence)) {
      return {
        denied: true,
        reason: `LEAST_PRIVILEGE: ${principal} cannot use ${desc.consequence} tool ${tool}`,
      };
    }
    if (desc.consequence === "UNKNOWN") {
      return {
        denied: true,
        reason: `LEAST_PRIVILEGE: ${principal} denied unclassified tool ${tool} (read-only default)`,
      };
    }
    return { denied: false, reason: "worker-local tool" };
  }

  const consequential = isRealConsequentialExecution(desc, args);
  if (!consequential) {
    return { denied: false, reason: "manager prepare/plan tool" };
  }
  return {
    denied: true,
    reason: `LEAST_PRIVILEGE: manager cannot execute ${desc.consequence} tool ${tool}`,
  };
}

/** One env var per provider credential — smallest attach surface. */
export function providerCredentialEnvById(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, def] of Object.entries(PROVIDER_REGISTRY)) {
    if (def.credentialEnvVar) out[id] = def.credentialEnvVar;
  }
  return out;
}

export function providerCredentialEnvVarsAreDistinct(): boolean {
  const values = Object.values(providerCredentialEnvById());
  return values.length > 0 && new Set(values).size === values.length;
}
