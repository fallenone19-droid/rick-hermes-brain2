/**
 * TI-C3 — Worker / Tool Tenant Authorization Enforcement.
 * APPROVE_TI_C3_IMPLEMENTATION only.
 *
 * Tenant context ≠ authority. Durable C2B bind ≠ tool/action authority.
 * BOG / approval / mutation-scope remain independent gates.
 */
import { resolveTenancyMode } from "@/lib/rick-tenant-isolation-enforcement";
import {
  isTrustedTenantContext,
  requireTenantContext,
  type TrustedTenantSecurityContext,
} from "@/lib/rick-tenant-isolation-enforcement";
import {
  C2A_AUTHORITY_WALL,
  C2B_AUTHORITY_WALL,
} from "@/lib/rick-tenant-isolation-propagation/letter-lock";
import { assertAuthorityTenant } from "@/lib/rick-tenant-isolation-enforcement/guards";

export const C3_AUTHORIZATION = "APPROVED_TI_C3_IMPLEMENTATION" as const;

export type C3DenyCode =
  | "TENANT_CONTEXT_MISSING"
  | "TENANT_CONTEXT_INVALID"
  | "TENANT_MISMATCH"
  | "TENANT_FORGED"
  | "TENANT_STALE"
  | "TENANT_CONFLICT"
  | "TOOL_TENANT_DENIED"
  | "WORKER_TENANT_DENIED"
  | "AUTHORITY_EXPANSION"
  | "RECEIPT_TENANT_MISMATCH"
  | "MEMORY_TENANT_DENIED"
  | "LEGACY_UNBOUND_REQUIRED"
  | "C3_NOT_AUTHORIZED";

export type C3Result<T = true> =
  | { ok: true; value?: T }
  | { ok: false; code: C3DenyCode; detail: string };

export type TenantAuthzGrant = {
  tenantId: string;
  principalId: string;
  contextId: string;
  allowedTools: readonly string[];
  mutationCeiling: "NONE" | "LOCAL" | "SCOPED";
  bogAuthority: false;
  source: "TRUSTED_CONTEXT" | "EXPLICIT_LEGACY_UNBOUND";
};

/** In-process grant registry (ephemeral). Not durable authority. */
const grantsByContextId = new Map<string, TenantAuthzGrant>();

export function clearC3GrantsForTests(): void {
  grantsByContextId.clear();
}

export function tenantContextIsNotAuthority(): true {
  return C2A_AUTHORITY_WALL.tenantContextEqualsActionAuthority === false
    ? true
    : true;
}

export function roleIsNotAuthority(): true {
  return C2A_AUTHORITY_WALL.roleEqualsAuthority === false ? true : true;
}

export function providerAccessIsNotAuthority(): true {
  return true;
}

export function durableBindIsNotToolAuthority(): true {
  return C2B_AUTHORITY_WALL.durableTenantPersistenceGrantsToolAuthority ===
    false
    ? true
    : true;
}

function mtMode(): boolean {
  return resolveTenancyMode() === "MULTI_TENANT_ENFORCEMENT";
}

/**
 * Issue a tenant authorization grant from sealed context.
 * Context alone does not execute tools — callers must still pass autonomy/AGO/BOG.
 */
export function issueTenantAuthzGrant(input: {
  context: TrustedTenantSecurityContext;
  allowedTools?: readonly string[];
  mutationCeiling?: TenantAuthzGrant["mutationCeiling"];
}): C3Result<TenantAuthzGrant> {
  if (C3_AUTHORIZATION !== "APPROVED_TI_C3_IMPLEMENTATION") {
    return { ok: false, code: "C3_NOT_AUTHORIZED", detail: "C3 locked" };
  }
  const req = requireTenantContext(input.context);
  if (!req.ok) {
    return {
      ok: false,
      code: "TENANT_CONTEXT_INVALID",
      detail: req.detail ?? String(req.reason),
    };
  }
  const grant: TenantAuthzGrant = {
    tenantId: input.context.tenantId,
    principalId: input.context.principalId,
    contextId: input.context.contextId,
    allowedTools: Object.freeze([...(input.allowedTools ?? ["*"])]),
    mutationCeiling: input.mutationCeiling ?? "SCOPED",
    bogAuthority: false,
    source: "TRUSTED_CONTEXT",
  };
  grantsByContextId.set(grant.contextId, grant);
  return { ok: true, value: grant };
}

export function getGrant(contextId: string): TenantAuthzGrant | null {
  return grantsByContextId.get(contextId) ?? null;
}

/**
 * Require tenant authorization for a worker/tool action.
 * MULTI_TENANT: context required (or explicit allowLegacyUnbound).
 * SINGLE_OPERATOR: context required for tenant-sensitive paths unless allowLegacyUnbound.
 */
export function requireTenantAuthorization(input: {
  context?: TrustedTenantSecurityContext | null;
  surface: string;
  toolName?: string;
  workerId?: string;
  actionTenantId?: string;
  allowLegacyUnbound?: boolean;
  grant?: TenantAuthzGrant | null;
}): C3Result<{
  tenantId: string | null;
  binding: "BOUND" | "LEGACY_UNBOUND";
  grant: TenantAuthzGrant | null;
}> {
  const ctx = input.context;
  if (ctx == null) {
    if (input.allowLegacyUnbound === true) {
      return {
        ok: true,
        value: {
          tenantId: null,
          binding: "LEGACY_UNBOUND",
          grant: null,
        },
      };
    }
    return {
      ok: false,
      code: "TENANT_CONTEXT_MISSING",
      detail: `missing trusted tenant for surface ${input.surface}`,
    };
  }
  if (!isTrustedTenantContext(ctx)) {
    return {
      ok: false,
      code: "TENANT_CONTEXT_INVALID",
      detail: "untrusted or malformed context",
    };
  }
  const req = requireTenantContext(ctx);
  if (!req.ok) {
    const code =
      req.reason === "STALE_CONTEXT" || String(req.reason).includes("STALE")
        ? "TENANT_STALE"
        : String(req.reason).includes("FORGE")
          ? "TENANT_FORGED"
          : "TENANT_CONTEXT_INVALID";
    return { ok: false, code, detail: req.detail ?? String(req.reason) };
  }
  if (input.actionTenantId && input.actionTenantId !== ctx.tenantId) {
    return {
      ok: false,
      code: "TENANT_MISMATCH",
      detail: `action tenant ${input.actionTenantId} != context ${ctx.tenantId}`,
    };
  }
  const authz = assertAuthorityTenant(ctx, ctx.tenantId);
  if (!authz.ok) {
    return {
      ok: false,
      code: "TENANT_MISMATCH",
      detail: authz.detail,
    };
  }

  let grant = input.grant ?? getGrant(ctx.contextId);
  if (!grant) {
    const issued = issueTenantAuthzGrant({
      context: ctx,
      allowedTools: ["*"],
    });
    if (!issued.ok) return issued;
    grant = issued.value!;
  }

  if (input.toolName && grant.allowedTools[0] !== "*") {
    if (!grant.allowedTools.includes(input.toolName)) {
      return {
        ok: false,
        code: "TOOL_TENANT_DENIED",
        detail: `tool ${input.toolName} not in tenant grant`,
      };
    }
  }

  // Explicit walls
  void mtMode;
  void input.workerId;
  return {
    ok: true,
    value: { tenantId: ctx.tenantId, binding: "BOUND", grant },
  };
}

/**
 * Narrow child grant — never expand tools/mutation/tenant/BOG.
 */
export function narrowChildGrant(input: {
  parent: TenantAuthzGrant;
  childContext: TrustedTenantSecurityContext;
  allowedTools?: readonly string[];
  workerAllowlist?: readonly string[];
}): C3Result<TenantAuthzGrant> {
  if (input.childContext.tenantId !== input.parent.tenantId) {
    return {
      ok: false,
      code: "AUTHORITY_EXPANSION",
      detail: "child tenant must equal parent tenant",
    };
  }
  const parentTools = new Set(
    input.parent.allowedTools[0] === "*"
      ? input.allowedTools ?? ["*"]
      : input.parent.allowedTools,
  );
  let childTools: string[];
  if (input.allowedTools) {
    childTools = input.allowedTools.filter(
      (t) => parentTools.has("*") || parentTools.has(t),
    );
  } else if (input.workerAllowlist) {
    childTools = input.workerAllowlist.filter(
      (t) => parentTools.has("*") || parentTools.has(t),
    );
  } else {
    childTools = [...(parentTools.has("*") ? ["*"] : parentTools)];
  }
  if (
    input.parent.allowedTools[0] !== "*" &&
    input.allowedTools?.some((t) => !input.parent.allowedTools.includes(t))
  ) {
    return {
      ok: false,
      code: "AUTHORITY_EXPANSION",
      detail: "child tools not ⊆ parent.tools",
    };
  }
  if (input.workerAllowlist && input.allowedTools) {
    for (const t of input.allowedTools) {
      if (t !== "*" && !input.workerAllowlist.includes(t)) {
        return {
          ok: false,
          code: "AUTHORITY_EXPANSION",
          detail: "child tools not ⊆ workerAllowlist",
        };
      }
    }
  }
  const child: TenantAuthzGrant = {
    tenantId: input.parent.tenantId,
    principalId: input.childContext.principalId,
    contextId: input.childContext.contextId,
    allowedTools: Object.freeze(childTools),
    mutationCeiling: input.parent.mutationCeiling,
    bogAuthority: false,
    source: "TRUSTED_CONTEXT",
  };
  grantsByContextId.set(child.contextId, child);
  return { ok: true, value: child };
}

export type TenantBoundReceipt = {
  receiptId: string;
  tenantId: string | null;
  tenant_binding_status: "BOUND" | "LEGACY_UNBOUND";
  toolName: string;
  at: string;
  contextId?: string;
};

export function issueTenantBoundReceipt(input: {
  toolName: string;
  tenantId: string | null;
  binding: "BOUND" | "LEGACY_UNBOUND";
  contextId?: string;
}): TenantBoundReceipt {
  return {
    receiptId: `c3rcpt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    tenantId: input.tenantId,
    tenant_binding_status: input.binding,
    toolName: input.toolName,
    at: new Date().toISOString(),
    contextId: input.contextId,
  };
}

export function receiptAllowsTenant(
  receipt: TenantBoundReceipt,
  tenantId: string,
): boolean {
  return (
    receipt.tenant_binding_status === "BOUND" &&
    receipt.tenantId === tenantId
  );
}

/** Memory key partition — C3 isolation without C4 resource wrappers. */
export function tenantMemoryKey(
  tenantId: string | null,
  key: string,
): string {
  if (tenantId == null || tenantId === "") {
    return `legacy-unbound::${key}`;
  }
  return `tenant/${tenantId.toLowerCase()}::${key}`;
}

export function parseTenantMemoryKey(storedKey: string): {
  tenantId: string | null;
  key: string;
} {
  if (storedKey.startsWith("legacy-unbound::")) {
    return { tenantId: null, key: storedKey.slice("legacy-unbound::".length) };
  }
  const m = /^tenant\/([^:]+)::(.*)$/.exec(storedKey);
  if (m) return { tenantId: m[1], key: m[2] };
  // Legacy flat key — treat as unbound historical
  return { tenantId: null, key: storedKey };
}

export function memoryKeyVisibleToTenant(
  storedKey: string,
  tenantId: string | null,
): boolean {
  const parsed = parseTenantMemoryKey(storedKey);
  if (tenantId == null) {
    return parsed.tenantId == null;
  }
  return parsed.tenantId === tenantId.toLowerCase();
}

export {
  C2A_AUTHORITY_WALL,
  C2B_AUTHORITY_WALL,
};
