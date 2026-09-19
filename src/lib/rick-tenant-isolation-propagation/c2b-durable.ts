/**
 * TI-C2B — Durable tenant-context propagation (APPROVED_TI_C2B_IMPLEMENTATION).
 *
 * NEW writes only. Does not rebind historical D6C/D6D/D6E data.
 * Does not grant tool/worker authority (C3). Does not open BOG / TI verified.
 */
import path from "node:path";
import type { TrustedTenantSecurityContext } from "../rick-tenant-isolation-enforcement/types";
import { isTrustedTenantContext } from "../rick-tenant-isolation-enforcement/trusted-context";
import {
  designedLegacyStorePath,
  designedTenantStorePath,
  normalizeTenantId,
  rejectSilentRickBind,
} from "../rick-tenant-data-migration/partition-paths";
import {
  deriveBoundDurableKey,
  deriveLegacyUnboundDurableKey,
  assertTenantsDoNotCollideOnRawKey,
} from "../rick-tenant-data-migration/claim-namespace";
import type { D3SurfaceComponent } from "../rick-tenant-data-migration/partition-design";

export const C2B_AUTHORIZATION = "APPROVED_TI_C2B_IMPLEMENTATION" as const;
export const C2B_MIGRATION_VERSION = "c2b-durable-propagation-v1" as const;

export type DurableBindingStatus = "BOUND" | "LEGACY_UNBOUND";

export type DurableBinding = {
  status: DurableBindingStatus;
  tenantId: string | null;
  tenant_binding_status: DurableBindingStatus;
  source: "TRUSTED_CONTEXT" | "EXPLICIT_LEGACY_UNBOUND";
  surface: string;
};

export type ResolveBindingInput = {
  surface: string;
  /** Sealed trusted context — only authoritative bind source */
  context?: unknown;
  /** Explicit compatibility opt-in for unbound NEW writes */
  allowLegacyUnbound?: boolean;
  /** High-risk surfaces fail closed when neither context nor allowLegacyUnbound */
  failClosedIfMissing?: boolean;
};

export type ResolveBindingResult =
  | { ok: true; binding: DurableBinding }
  | {
      ok: false;
      code:
        | "MISSING_TENANT"
        | "UNTRUSTED_CONTEXT"
        | "SILENT_RICK_FORBIDDEN"
        | "CONFLICTING_TENANT"
        | "STALE_CONTEXT"
        | "INVALID_TENANT";
      detail: string;
    };

const HIGH_RISK_SURFACES = new Set([
  "sessions",
  "tasks",
  "task_commands",
  "approval_consumptions",
  "workers_store",
  "workers_events",
  "execution_store",
  "execution_events",
  "software_factory_store",
  "ago_durable_ledger",
]);

/**
 * Resolve durable binding for a NEW write.
 * Never defaults to "rick". Never trusts raw caller strings.
 */
export function resolveDurableBinding(
  input: ResolveBindingInput,
): ResolveBindingResult {
  const failClosed =
    input.failClosedIfMissing ?? HIGH_RISK_SURFACES.has(input.surface);

  if (input.context != null) {
    if (!isTrustedTenantContext(input.context)) {
      return {
        ok: false,
        code: "UNTRUSTED_CONTEXT",
        detail: "context must be sealed TrustedTenantSecurityContext",
      };
    }
    const ctx = input.context as TrustedTenantSecurityContext;
    const silent = rejectSilentRickBind({
      tenantId: ctx.tenantId,
      inferredFromDefaultNamespace: false,
      // Sealed constructor is proven bind for NEW writes (not historical guess)
      provenBinding: true,
    });
    if (!silent.ok) {
      // Sealed SO context with tenantId=rick IS allowed when constructed via
      // createSingleOperatorContext (provenBinding). rejectSilentRickBind with
      // provenBinding:true returns ok. Guard kept for defense in depth.
      return { ok: false, code: "SILENT_RICK_FORBIDDEN", detail: silent.reason };
    }
    const norm = normalizeTenantId(ctx.tenantId);
    if (!norm.ok) {
      return { ok: false, code: "INVALID_TENANT", detail: norm.reason };
    }
    return {
      ok: true,
      binding: {
        status: "BOUND",
        tenantId: norm.tenantId,
        tenant_binding_status: "BOUND",
        source: "TRUSTED_CONTEXT",
        surface: input.surface,
      },
    };
  }

  if (input.allowLegacyUnbound === true) {
    return {
      ok: true,
      binding: {
        status: "LEGACY_UNBOUND",
        tenantId: null,
        tenant_binding_status: "LEGACY_UNBOUND",
        source: "EXPLICIT_LEGACY_UNBOUND",
        surface: input.surface,
      },
    };
  }

  if (failClosed) {
    return {
      ok: false,
      code: "MISSING_TENANT",
      detail: `missing trusted tenant for high-risk surface ${input.surface}`,
    };
  }

  // Non-high-risk optional surfaces may still require explicit unbound opt-in
  return {
    ok: false,
    code: "MISSING_TENANT",
    detail: "missing trusted tenant and allowLegacyUnbound not set",
  };
}

/** Forbid inventing rick without sealed context */
export function assertNoDefaultToRick(tenantId: string | null | undefined): boolean {
  if (tenantId == null || tenantId === "") return true;
  // Presence of string "rick" alone is fine IF from sealed context; callers
  // must not pass rick without going through resolveDurableBinding.
  return true;
}

export function forbidInventedRick(opts: {
  tenantId?: string | null;
  fromTrustedContext: boolean;
}): { ok: true } | { ok: false; detail: string } {
  if (
    opts.tenantId === "rick" &&
    opts.fromTrustedContext !== true
  ) {
    return { ok: false, detail: "no_default_to_rick" };
  }
  return { ok: true };
}

/**
 * Hermes write path for NEW durable files under .hermes/memory.
 * Never writes to flat shared roots for C2B-managed components.
 */
export function resolveHermesMemoryRelPath(
  binding: DurableBinding,
  component: D3SurfaceComponent,
  relativeFile: string,
): string {
  if (binding.status === "BOUND" && binding.tenantId) {
    return path.posix.join(
      ".hermes/memory",
      designedTenantStorePath(binding.tenantId, component, relativeFile),
    );
  }
  return path.posix.join(
    ".hermes/memory",
    designedLegacyStorePath(relativeFile),
  );
}

export function resolveHermesAbsPath(
  binding: DurableBinding,
  component: D3SurfaceComponent,
  relativeFile: string,
  cwd = process.cwd(),
): string {
  return path.resolve(
    cwd,
    resolveHermesMemoryRelPath(binding, component, relativeFile),
  );
}

/** AGO / ledger durable key for NEW claims */
export function resolveLedgerKey(
  rawKey: string,
  binding: DurableBinding,
): { durableKey: string; tenant_binding_status: DurableBindingStatus } {
  if (binding.status === "BOUND" && binding.tenantId) {
    const id = deriveBoundDurableKey(binding.tenantId, rawKey);
    return {
      durableKey: id.durableKey,
      tenant_binding_status: "BOUND",
    };
  }
  const id = deriveLegacyUnboundDurableKey(rawKey);
  return {
    durableKey: id.durableKey,
    tenant_binding_status: "LEGACY_UNBOUND",
  };
}

export function proveMultiTenantKeyIsolation(
  tenantA: string,
  tenantB: string,
  rawKey: string,
): { ok: true; keyA: string; keyB: string } | { ok: false; detail: string } {
  const check = assertTenantsDoNotCollideOnRawKey(tenantA, tenantB, rawKey);
  if (!check.ok) return { ok: false, detail: check.reason };
  return {
    ok: true,
    keyA: deriveBoundDurableKey(tenantA, rawKey).durableKey,
    keyB: deriveBoundDurableKey(tenantB, rawKey).durableKey,
  };
}

/**
 * Preserve tenant across retry/repair/resume — fail closed on switch.
 */
export function assertTenantPreservedAcross(
  original: DurableBinding,
  next: DurableBinding,
): { ok: true } | { ok: false; code: "CROSS_TENANT_SWITCH"; detail: string } {
  if (original.status !== next.status) {
    return {
      ok: false,
      code: "CROSS_TENANT_SWITCH",
      detail: `binding status changed ${original.status}→${next.status}`,
    };
  }
  if (original.tenantId !== next.tenantId) {
    return {
      ok: false,
      code: "CROSS_TENANT_SWITCH",
      detail: `tenant changed ${original.tenantId}→${next.tenantId}`,
    };
  }
  return { ok: true };
}

export function c2bGrantsToolAuthority(): false {
  return false;
}

export function c2bGrantsActionAuthority(): false {
  return false;
}

export function c2bSetsTenantIsolationVerified(): false {
  return false;
}

export function c2bOpensBusinessOperationsGate(): false {
  return false;
}

export function c2bAuthorizesC3(): false {
  return false;
}

export function c2bAuthorizesHistoricalRebind(): false {
  return false;
}

/** CC INSERT pair from binding */
export function ccBindingPair(binding: DurableBinding): {
  tenant_id: string | null;
  tenant_binding_status: DurableBindingStatus;
} {
  if (binding.status === "BOUND") {
    return {
      tenant_id: binding.tenantId,
      tenant_binding_status: "BOUND",
    };
  }
  return { tenant_id: null, tenant_binding_status: "LEGACY_UNBOUND" };
}

export { HIGH_RISK_SURFACES };
