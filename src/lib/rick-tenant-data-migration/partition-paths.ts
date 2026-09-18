/**
 * TI-D3 — tenant path helpers + alias / fail-closed identity checks.
 * Design + fixture helpers only — no live mutation.
 */
import path from "node:path";
import {
  FORBIDDEN_DEFAULT_TENANT_ID,
  PARTITION_LAYOUT,
  type D3SurfaceComponent,
} from "./partition-design";

const TENANT_ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/i;

export type TenantIdentityResult =
  | { ok: true; tenantId: string }
  | {
      ok: false;
      reason:
        | "missing_tenant"
        | "ambiguous_tenant"
        | "invalid_tenant_id"
        | "forbidden_silent_rick"
        | "path_alias_risk";
    };

export function normalizeTenantId(raw: unknown): TenantIdentityResult {
  if (raw == null) {
    return { ok: false, reason: "missing_tenant" };
  }
  if (typeof raw !== "string") {
    return { ok: false, reason: "ambiguous_tenant" };
  }
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { ok: false, reason: "missing_tenant" };
  }
  // Whitespace / case variants of the same id that would collide after normalize
  if (/\s/.test(raw) || raw !== trimmed) {
    return { ok: false, reason: "ambiguous_tenant" };
  }
  if (!TENANT_ID_RE.test(trimmed)) {
    return { ok: false, reason: "invalid_tenant_id" };
  }
  const lower = trimmed.toLowerCase();
  // Path segment safety: reject . / .. and separators
  if (
    lower === "." ||
    lower === ".." ||
    lower.includes("/") ||
    lower.includes("\\") ||
    lower.includes("\0")
  ) {
    return { ok: false, reason: "path_alias_risk" };
  }
  return { ok: true, tenantId: lower };
}

/**
 * Fail-closed: never treat default namespace "rick" as proven tenant binding.
 */
export function rejectSilentRickBind(input: {
  tenantId?: string | null;
  inferredFromDefaultNamespace?: boolean;
  provenBinding?: boolean;
}): { ok: true } | { ok: false; reason: string } {
  if (input.inferredFromDefaultNamespace) {
    return { ok: false, reason: "cannot_infer_tenant_from_default_namespace" };
  }
  if (
    input.tenantId === FORBIDDEN_DEFAULT_TENANT_ID &&
    input.provenBinding !== true
  ) {
    return { ok: false, reason: "silent_rick_bind_forbidden" };
  }
  return { ok: true };
}

export function tenantPartitionDir(tenantId: string): string {
  const n = normalizeTenantId(tenantId);
  if (!n.ok) throw new Error(`invalid_tenant:${n.reason}`);
  return path.posix.join(PARTITION_LAYOUT.tenantsDir, n.tenantId);
}

export function legacyPartitionDir(): string {
  return PARTITION_LAYOUT.legacyDir;
}

export function designedTenantStorePath(
  tenantId: string,
  component: D3SurfaceComponent,
  relativeFile: string,
): string {
  return path.posix.join(tenantPartitionDir(tenantId), relativeFile);
}

export function designedLegacyStorePath(relativeFile: string): string {
  return path.posix.join(legacyPartitionDir(), relativeFile);
}

/**
 * Prove tenant A and tenant B layouts cannot alias (same resolved path).
 */
export function tenantLayoutsAlias(
  tenantA: string,
  tenantB: string,
  relativeFile: string,
): boolean {
  const a = normalizeTenantId(tenantA);
  const b = normalizeTenantId(tenantB);
  if (!a.ok || !b.ok) return false;
  if (a.tenantId === b.tenantId) return true;
  const pathA = designedTenantStorePath(a.tenantId, "worker_store", relativeFile);
  const pathB = designedTenantStorePath(b.tenantId, "worker_store", relativeFile);
  return pathA === pathB;
}

export function assertTenantsDoNotAlias(
  tenantA: string,
  tenantB: string,
): { ok: true } | { ok: false; reason: string } {
  const a = normalizeTenantId(tenantA);
  const b = normalizeTenantId(tenantB);
  if (!a.ok) return { ok: false, reason: `tenantA:${a.reason}` };
  if (!b.ok) return { ok: false, reason: `tenantB:${b.reason}` };
  if (a.tenantId === b.tenantId) {
    return { ok: false, reason: "same_tenant_id" };
  }
  if (tenantLayoutsAlias(a.tenantId, b.tenantId, "workers/store.json")) {
    return { ok: false, reason: "path_alias" };
  }
  return { ok: true };
}
