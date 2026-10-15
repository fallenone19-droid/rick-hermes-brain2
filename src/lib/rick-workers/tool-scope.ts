/**
 * Worker tool scope — workers never bypass Rick policy.
 * TI-C3: tenant authorization is required on the production path.
 */
import { evaluateToolPolicy } from "@/lib/rick-autonomy/enforcement";
import type { TrustedTenantSecurityContext } from "@/lib/rick-tenant-isolation-enforcement";
import { resolveTenancyMode } from "@/lib/rick-tenant-isolation-enforcement";
import { requireTenantAuthorization } from "@/lib/rick-tenant-isolation-worker-authz";
import { toolDeniedByLeastPrivilege } from "@/lib/rick-security/least-privilege";
import type { WorkerDefinition } from "./types";

export function toolAllowedForWorker(
  worker: WorkerDefinition,
  toolName: string,
): { allowed: boolean; reason: string } {
  if (worker.deniedTools.includes("*") || worker.deniedTools.includes(toolName)) {
    return { allowed: false, reason: `Tool ${toolName} denied for ${worker.type}` };
  }
  // Synthetic execute marker used by runWorkerTask gate
  if (toolName === "worker.execute") {
    return { allowed: true, reason: "worker execute gate" };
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
 * Check tenant auth THEN worker scope THEN autonomy policy — never skip.
 */
export async function workerMayInvokeTool(opts: {
  worker: WorkerDefinition;
  toolName: string;
  args?: Record<string, unknown>;
  autonomyLevel?: number;
  tenantContext?: TrustedTenantSecurityContext;
  allowLegacyUnbound?: boolean;
}): Promise<{
  allowed: boolean;
  reason: string;
  policyVerdict?: string;
}> {
  const allowUnbound =
    opts.allowLegacyUnbound === true ||
    (opts.tenantContext == null &&
      resolveTenancyMode() === "SINGLE_OPERATOR");
  const tenantAuth = requireTenantAuthorization({
    context: opts.tenantContext,
    surface: "worker_tool_scope",
    toolName: opts.toolName,
    workerId: opts.worker.id,
    allowLegacyUnbound: allowUnbound,
  });
  if (!tenantAuth.ok) {
    return {
      allowed: false,
      reason: `TI_C3:${tenantAuth.code}:${tenantAuth.detail}`,
      policyVerdict: "TENANT_AUTH_BLOCK",
    };
  }

  const scope = toolAllowedForWorker(opts.worker, opts.toolName);
  if (!scope.allowed) {
    return { allowed: false, reason: scope.reason, policyVerdict: "SCOPE_BLOCK" };
  }

  const least = toolDeniedByLeastPrivilege(
    "worker",
    opts.toolName,
    opts.args ?? {},
  );
  if (least.denied) {
    return {
      allowed: false,
      reason: least.reason,
      policyVerdict: "LEAST_PRIVILEGE_BLOCK",
    };
  }
  if (opts.toolName === "worker.execute") {
    return {
      allowed: true,
      reason: "tenant+scope ok for worker execute",
      policyVerdict: "ALLOW",
    };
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
  return { allowed: true, reason: "tenant+scope+policy ok", policyVerdict: verdict || "ALLOW" };
}
