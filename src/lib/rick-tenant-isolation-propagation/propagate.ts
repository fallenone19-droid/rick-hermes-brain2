/**
 * Propagation helpers — lineage, mismatch, ephemeral retry/resume.
 */
import {
  assertNotStale,
  assertParentDoesNotInheritSiblingTenant,
  isTrustedTenantContext,
  replaceTenantContext,
  requireTenantContext,
  type TrustedTenantSecurityContext,
} from "@/lib/rick-tenant-isolation-enforcement";
import type { C2AResult, EphemeralQueueItem } from "./types";
import { C2A_AUTHORITY_WALL } from "./letter-lock";
import {
  getGrant,
  issueTenantAuthzGrant,
  narrowChildGrant,
} from "@/lib/rick-tenant-isolation-worker-authz";

export function requirePropagationContext(
  ctx: unknown,
): C2AResult<TrustedTenantSecurityContext> {
  const g = requireTenantContext(ctx);
  if (!g.ok) {
    return { ok: false, code: g.reason as never, detail: g.detail };
  }
  return { ok: true, code: "OK", value: g.context };
}

export function assertSameTenantLineage(
  parent: TrustedTenantSecurityContext,
  child: TrustedTenantSecurityContext,
): C2AResult<TrustedTenantSecurityContext> {
  const g = assertParentDoesNotInheritSiblingTenant(parent, child);
  if (!g.ok) {
    return { ok: false, code: g.reason as never, detail: g.detail };
  }
  if (parent.tenantId !== child.tenantId) {
    return {
      ok: false,
      code: "TENANT_CONTEXT_MISMATCH",
      detail: "child tenant must equal parent tenant under C2A SO propagation",
    };
  }
  return { ok: true, code: "OK", value: child };
}

export function spawnChildContext(
  parent: TrustedTenantSecurityContext,
  opts?: {
    taskId?: string;
    workerId?: string;
    runId?: string;
    /** TI-C3: child tools ⊆ parent grant ∩ workerAllowlist */
    allowedTools?: readonly string[];
    workerAllowlist?: readonly string[];
  },
): C2AResult<TrustedTenantSecurityContext> {
  const req = requirePropagationContext(parent);
  if (!req.ok) return req;
  const next = replaceTenantContext(parent, {
    tenantId: parent.tenantId,
    principalId: parent.principalId,
    userId: parent.userId,
    sessionId: parent.sessionId,
    taskId: opts?.taskId ?? parent.taskId,
    workerId: opts?.workerId,
    runId: opts?.runId,
    requestId: parent.requestId,
    correlationId: parent.correlationId,
    authorityContext: {
      sourceId: parent.authorityContext.sourceId,
      layer: "AUTHENTICATED_IDENTITY",
      boundTenantId: parent.tenantId,
    },
  });
  if (!next.ok) {
    return { ok: false, code: "PARTIAL_CONTEXT_REJECTED", detail: next.detail };
  }
  const lineage = assertSameTenantLineage(parent, next.context);
  if (!lineage.ok) return lineage;

  // TI-C3: narrow authority — never expand via spawn
  let parentGrant = getGrant(parent.contextId);
  if (!parentGrant) {
    const issued = issueTenantAuthzGrant({
      context: parent,
      allowedTools: ["*"],
    });
    if (!issued.ok) {
      return {
        ok: false,
        code: "TENANT_CONTEXT_MISMATCH",
        detail: issued.detail,
      };
    }
    parentGrant = issued.value!;
  }
  const narrowed = narrowChildGrant({
    parent: parentGrant,
    childContext: next.context,
    allowedTools: opts?.allowedTools,
    workerAllowlist: opts?.workerAllowlist,
  });
  if (!narrowed.ok) {
    return {
      ok: false,
      code: "TENANT_CONTEXT_MISMATCH",
      detail: `C3_AUTHORITY_EXPANSION:${narrowed.detail}`,
    };
  }
  return { ok: true, code: "OK", value: next.context };
}

export function assertRetryPreservesTenant(
  prior: TrustedTenantSecurityContext,
  retry: TrustedTenantSecurityContext,
): C2AResult<TrustedTenantSecurityContext> {
  if (!isTrustedTenantContext(prior) || !isTrustedTenantContext(retry)) {
    return { ok: false, code: "UNTRUSTED_CONTEXT", detail: "retry contexts untrusted" };
  }
  if (prior.tenantId !== retry.tenantId) {
    return {
      ok: false,
      code: "TENANT_CONTEXT_MISMATCH",
      detail: "retry cannot change tenant",
    };
  }
  return { ok: true, code: "OK", value: retry };
}

export function assertResumePreservesTenant(
  prior: TrustedTenantSecurityContext,
  resumed: TrustedTenantSecurityContext,
): C2AResult<TrustedTenantSecurityContext> {
  return assertRetryPreservesTenant(prior, resumed);
}

export function assertReplayPreservesTenant(
  prior: TrustedTenantSecurityContext,
  replayed: TrustedTenantSecurityContext,
): C2AResult<TrustedTenantSecurityContext> {
  return assertRetryPreservesTenant(prior, replayed);
}

export function rejectStaleContext(
  ctx: TrustedTenantSecurityContext,
  maxAgeMs: number,
  nowMs = Date.now(),
): C2AResult<TrustedTenantSecurityContext> {
  const g = assertNotStale(ctx, maxAgeMs, nowMs);
  if (!g.ok) {
    return { ok: false, code: "CONTEXT_STALE", detail: g.detail };
  }
  return { ok: true, code: "OK", value: ctx };
}

export function reconcileCrossTenantAmbiguity(): C2AResult<never> {
  return {
    ok: false,
    code: "RECONCILE_REQUIRED",
    detail: "cross-tenant ambiguity — cannot adopt sibling tenant",
  };
}

export function ephemeralEnqueue(
  ctx: TrustedTenantSecurityContext,
  item: { taskId: string; task: string },
): C2AResult<EphemeralQueueItem> {
  const req = requirePropagationContext(ctx);
  if (!req.ok) return req;
  return {
    ok: true,
    code: "OK",
    value: {
      taskId: item.taskId,
      task: item.task,
      tenantId: ctx.tenantId,
      contextId: ctx.contextId,
      parentContextId: ctx.parentContextId,
    },
  };
}

export function ephemeralDequeue(
  ctx: TrustedTenantSecurityContext,
  item: EphemeralQueueItem,
): C2AResult<EphemeralQueueItem> {
  const req = requirePropagationContext(ctx);
  if (!req.ok) return req;
  if (item.tenantId !== ctx.tenantId || item.contextId !== ctx.contextId) {
    if (item.tenantId !== ctx.tenantId) {
      return reconcileCrossTenantAmbiguity();
    }
    return {
      ok: false,
      code: "TENANT_CONTEXT_MISMATCH",
      detail: "dequeue context mismatch",
    };
  }
  return { ok: true, code: "OK", value: item };
}

/** Worker handoff: propagation only — no tool/authority grant. */
export function workerHandoffPropagation(
  ctx: TrustedTenantSecurityContext,
): C2AResult<{
  context: TrustedTenantSecurityContext;
  grantsToolAuthority: false;
  grantsActionAuthority: false;
}> {
  const req = requirePropagationContext(ctx);
  if (!req.ok) return req;
  return {
    ok: true,
    code: "OK",
    value: {
      context: ctx,
      grantsToolAuthority: C2A_AUTHORITY_WALL.workerHandoffGrantsToolAuthority,
      grantsActionAuthority: C2A_AUTHORITY_WALL.contextPropagationGrantsActionAuthority,
    },
  };
}

/** Multi-AI routing correlation only. */
export function multiAiRoutingCorrelation(
  ctx: TrustedTenantSecurityContext,
): C2AResult<{
  correlationId: string;
  tenantId: string;
  contextId: string;
  grantsAuthority: false;
}> {
  const req = requirePropagationContext(ctx);
  if (!req.ok) return req;
  return {
    ok: true,
    code: "OK",
    value: {
      correlationId: ctx.correlationId || ctx.contextId,
      tenantId: ctx.tenantId,
      contextId: ctx.contextId,
      grantsAuthority: false,
    },
  };
}

export function collaborationHandoffDoesNotGrantAuthority(): true {
  return C2A_AUTHORITY_WALL.handoffPacketGrantsAuthority === false;
}
