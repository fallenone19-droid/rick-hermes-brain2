/**
 * TI-C2B Control Center binding helper (ESM).
 * Resolves NEW-write tenant_id / tenant_binding_status pairs.
 * Does not rewrite historical rows.
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

/** Lazy-load TS C2B resolver via tsx-compiled path when available; fallback pure JS. */
function resolveViaC2b(opts) {
  // Pure JS mirror of resolveDurableBinding for CC runtime (no tsx required).
  const { context, allowLegacyUnbound, surface, failClosedIfMissing } = opts;
  const highRisk = new Set([
    "sessions",
    "tasks",
    "task_commands",
    "approval_consumptions",
    "audit_events",
    "receipts",
  ]);
  const failClosed =
    failClosedIfMissing ?? highRisk.has(surface || "");

  if (context != null) {
    if (
      !context ||
      typeof context !== "object" ||
      context.__brand !== "rick.tenantSecurityContext.v1" ||
      typeof context.tenantId !== "string" ||
      !context.tenantId
    ) {
      return {
        ok: false,
        code: "UNTRUSTED_CONTEXT",
        detail: "sealed TrustedTenantSecurityContext required",
      };
    }
    // No inventing rick without brand — brand present => sealed path
    return {
      ok: true,
      binding: {
        status: "BOUND",
        tenantId: String(context.tenantId).toLowerCase(),
        tenant_binding_status: "BOUND",
        source: "TRUSTED_CONTEXT",
        surface: surface || "cc",
      },
    };
  }
  if (allowLegacyUnbound === true) {
    return {
      ok: true,
      binding: {
        status: "LEGACY_UNBOUND",
        tenantId: null,
        tenant_binding_status: "LEGACY_UNBOUND",
        source: "EXPLICIT_LEGACY_UNBOUND",
        surface: surface || "cc",
      },
    };
  }
  if (failClosed) {
    return {
      ok: false,
      code: "MISSING_TENANT",
      detail: `missing trusted tenant for ${surface}`,
    };
  }
  return {
    ok: false,
    code: "MISSING_TENANT",
    detail: "missing trusted tenant",
  };
}

/**
 * @param {{ context?: object, allowLegacyUnbound?: boolean, surface: string }} opts
 * @returns {{ tenant_id: string|null, tenant_binding_status: string }}
 */
export function resolveCcWriteBinding(opts) {
  const r = resolveViaC2b(opts);
  if (!r.ok) {
    const err = new Error(`C2B_BINDING_REJECTED:${r.code}:${r.detail}`);
    err.code = r.code;
    throw err;
  }
  if (r.binding.status === "BOUND") {
    return {
      tenant_id: r.binding.tenantId,
      tenant_binding_status: "BOUND",
    };
  }
  return { tenant_id: null, tenant_binding_status: "LEGACY_UNBOUND" };
}

/** Default for call sites that omit context: explicit legacy-unbound (compat). */
export function defaultLegacyCcBinding(surface) {
  return resolveCcWriteBinding({
    surface,
    allowLegacyUnbound: true,
  });
}

void require;
