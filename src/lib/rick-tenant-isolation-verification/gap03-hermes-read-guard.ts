/**
 * Fail-closed hermes managed-path read guard (GAP-03 remediation).
 * MULTI: refuse reading another tenant's partition via absolute path.
 * MULTI: refuse historical flat workers residue (.hermes/memory/workers).
 * Does not rewrite history. Does not ACCEPT residuals.
 */
import path from "node:path";

export type HermesReadGuardMode = "SO" | "MULTI";

export type HermesReadGuardResult =
  | {
      ok: true;
      disposition:
        | "ALLOW_HOST_OPS"
        | "ALLOW_OWN_TENANT"
        | "ALLOW_LEGACY_UNBOUND";
    }
  | {
      ok: false;
      code:
        | "CROSS_TENANT_HERMES_PATH_DENIED"
        | "MULTI_TENANT_REQUIRED"
        | "UNSCOPED_MANAGED_ROOT_WALK_DENIED"
        | "FLAT_HISTORICAL_WORKERS_DENIED";
      detail: string;
    };

function norm(p: string): string {
  return path.resolve(p);
}

function isUnder(root: string, abs: string): boolean {
  return abs === root || abs.startsWith(root + path.sep);
}

/**
 * Assert a filesystem path may be read under hermes remediation rules.
 * - SO: allow (single-operator host)
 * - MULTI: allow own tenants/{id}/, legacy-unbound/, and host-ops outside memory/tenants;
 *   deny other tenants/{other}/, unscoped walk of memory/tenants root,
 *   and historical flat .hermes/memory/workers/**.
 */
export function assertHermesManagedPathReadable(input: {
  absPath: string;
  mode: HermesReadGuardMode;
  tenantId?: string | null;
  cwd?: string;
}): HermesReadGuardResult {
  const cwd = input.cwd ?? process.cwd();
  const abs = norm(input.absPath);
  const tenantsRoot = norm(path.join(cwd, ".hermes", "memory", "tenants"));
  const legacyRoot = norm(path.join(cwd, ".hermes", "memory", "legacy-unbound"));
  const flatWorkersRoot = norm(path.join(cwd, ".hermes", "memory", "workers"));
  const hermesRoot = norm(path.join(cwd, ".hermes"));

  if (input.mode === "SO") {
    return { ok: true, disposition: "ALLOW_HOST_OPS" };
  }

  // MULTI — quarantine historical flat workers residue
  if (isUnder(flatWorkersRoot, abs)) {
    return {
      ok: false,
      code: "FLAT_HISTORICAL_WORKERS_DENIED",
      detail:
        "MULTI denies historical flat .hermes/memory/workers reads (GAP-03 quarantine)",
    };
  }

  // MULTI
  if (!input.tenantId) {
    // Host-ops outside tenants tree OK; managed tenants root walk denied
    if (abs === tenantsRoot || abs.startsWith(tenantsRoot + path.sep)) {
      return {
        ok: false,
        code: "MULTI_TENANT_REQUIRED",
        detail: "MULTI requires tenantId to read managed hermes tenant paths",
      };
    }
    if (abs.startsWith(legacyRoot + path.sep) || abs === legacyRoot) {
      return { ok: true, disposition: "ALLOW_LEGACY_UNBOUND" };
    }
    if (abs.startsWith(hermesRoot + path.sep) || abs === hermesRoot) {
      return { ok: true, disposition: "ALLOW_HOST_OPS" };
    }
    return { ok: true, disposition: "ALLOW_HOST_OPS" };
  }

  const own = norm(path.join(tenantsRoot, input.tenantId));
  if (abs === tenantsRoot) {
    return {
      ok: false,
      code: "UNSCOPED_MANAGED_ROOT_WALK_DENIED",
      detail: "MULTI denies unscoped readdir of memory/tenants root",
    };
  }
  if (abs.startsWith(tenantsRoot + path.sep)) {
    if (abs === own || abs.startsWith(own + path.sep)) {
      return { ok: true, disposition: "ALLOW_OWN_TENANT" };
    }
    return {
      ok: false,
      code: "CROSS_TENANT_HERMES_PATH_DENIED",
      detail: `path outside tenant ${input.tenantId} partition`,
    };
  }
  if (abs.startsWith(legacyRoot + path.sep) || abs === legacyRoot) {
    return { ok: true, disposition: "ALLOW_LEGACY_UNBOUND" };
  }
  return { ok: true, disposition: "ALLOW_HOST_OPS" };
}
