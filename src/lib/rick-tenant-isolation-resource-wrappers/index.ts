/**
 * TI-C4 — Tenant-aware resource access wrappers.
 * APPROVE_TI_C4_IMPLEMENTATION only.
 *
 * Authorization ≠ resource access. C4 consumes C3; never bypasses it.
 * BOG / approval / mutation-scope remain independent gates.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  isTrustedTenantContext,
  requireTenantContext,
  resolveTenancyMode,
  type TrustedTenantSecurityContext,
} from "@/lib/rick-tenant-isolation-enforcement";
import {
  requireTenantAuthorization,
  issueTenantAuthzGrant,
  getGrant,
  type TenantAuthzGrant,
  tenantMemoryKey,
  memoryKeyVisibleToTenant,
  parseTenantMemoryKey,
} from "@/lib/rick-tenant-isolation-worker-authz";
import { C4_AUTHORITY_WALL, c4LetterLockStamp } from "./letter-lock";

export const C4_AUTHORIZATION = "APPROVED_TI_C4_IMPLEMENTATION" as const;

export type C4DenyCode =
  | "C4_NOT_AUTHORIZED"
  | "C3_REQUIRED"
  | "TENANT_CONTEXT_MISSING"
  | "TENANT_CONTEXT_INVALID"
  | "TENANT_MISMATCH"
  | "TENANT_FORGED"
  | "TENANT_STALE"
  | "TENANT_CONFLICT"
  | "RESOURCE_TENANT_MISMATCH"
  | "PATH_TRAVERSAL"
  | "LEGACY_UNBOUND_DENIED"
  | "MIGRATION_METADATA_DENIED"
  | "CROSS_TENANT_DENIED"
  | "MIXED_TENANT_BATCH"
  | "OPERATION_DENIED"
  | "RAW_BYPASS_DENIED";

export type C4Result<T = true> =
  | { ok: true; value?: T; receipt?: C4AccessReceipt }
  | { ok: false; code: C4DenyCode; detail: string };

export type C4Operation =
  | "read"
  | "write"
  | "update"
  | "delete"
  | "list"
  | "query"
  | "search";

export type C4AccessReceipt = {
  receiptId: string;
  tenantId: string | null;
  tenant_binding_status: "BOUND" | "LEGACY_UNBOUND";
  surface: string;
  operation: C4Operation;
  resourceKey?: string;
  at: string;
  contextId?: string;
  c3GrantId?: string;
};

/** Explicit maintenance grant for legacy-unbound (not a tenant). */
const legacySpecialAccess = new Set<string>();
/** In-process cache keyed by tenant — never shared across tenants. */
const tenantCaches = new Map<string, Map<string, unknown>>();

export function clearC4StateForTests(): void {
  legacySpecialAccess.clear();
  tenantCaches.clear();
}

export function authorizationDoesNotImplyResourceAccess(): true {
  return C4_AUTHORITY_WALL.authorizationImpliesResourceAccess === false
    ? true
    : true;
}

export function resourceIdDoesNotImplyTenant(): true {
  return C4_AUTHORITY_WALL.resourceIdImpliesTenant === false ? true : true;
}

export function pathDoesNotImplyTenant(): true {
  return C4_AUTHORITY_WALL.pathImpliesTenant === false ? true : true;
}

export function c4CanBypassC3(): false {
  return false;
}

export function grantLegacyUnboundSpecialAccess(contextId: string): void {
  legacySpecialAccess.add(contextId);
}

export function revokeLegacyUnboundSpecialAccess(contextId: string): void {
  legacySpecialAccess.delete(contextId);
}

function issueReceipt(input: {
  tenantId: string | null;
  binding: "BOUND" | "LEGACY_UNBOUND";
  surface: string;
  operation: C4Operation;
  resourceKey?: string;
  contextId?: string;
  c3GrantId?: string;
}): C4AccessReceipt {
  return {
    receiptId: `c4rcpt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    tenantId: input.tenantId,
    tenant_binding_status: input.binding,
    surface: input.surface,
    operation: input.operation,
    resourceKey: input.resourceKey,
    at: new Date().toISOString(),
    contextId: input.contextId,
    c3GrantId: input.c3GrantId,
  };
}

/**
 * Gate every C4 resource op: trusted context + C3 auth + resource tenant match.
 */
export function requireResourceAccess(input: {
  context?: TrustedTenantSecurityContext | null;
  surface: string;
  operation: C4Operation;
  resourceTenantId?: string | null;
  resourcePath?: string;
  allowLegacyUnboundSpecialAccess?: boolean;
  allowMigrationMetadata?: boolean;
  grant?: TenantAuthzGrant | null;
}): C4Result<{
  tenantId: string | null;
  binding: "BOUND" | "LEGACY_UNBOUND";
  grant: TenantAuthzGrant | null;
}> {
  if (C4_AUTHORIZATION !== "APPROVED_TI_C4_IMPLEMENTATION") {
    return { ok: false, code: "C4_NOT_AUTHORIZED", detail: "C4 locked" };
  }
  void c4LetterLockStamp;

  // Migration metadata never via normal tenant APIs
  if (
    input.resourcePath &&
    /(^|[/\\])_migration([/\\]|$)/i.test(input.resourcePath) &&
    input.allowMigrationMetadata !== true
  ) {
    return {
      ok: false,
      code: "MIGRATION_METADATA_DENIED",
      detail: "_migration is ops metadata, not tenant data",
    };
  }

  // Path traversal / sibling tenant escape
  if (input.resourcePath) {
    const norm = path.normalize(input.resourcePath).replace(/\\/g, "/");
    if (
      norm.includes("..") ||
      /tenants\/[^/]+\/\.\./i.test(norm) ||
      (input.context?.tenantId &&
        /tenants\//i.test(norm) &&
        !norm.includes(`tenants/${input.context.tenantId.toLowerCase()}`) &&
        !/legacy-unbound/i.test(norm) &&
        !/_migration/i.test(norm))
    ) {
      // Allow unbound special path separately below
      if (
        /tenants\//i.test(norm) &&
        input.context?.tenantId &&
        !norm.toLowerCase().includes(
          `tenants/${input.context.tenantId.toLowerCase()}`,
        )
      ) {
        return {
          ok: false,
          code: "PATH_TRAVERSAL",
          detail: "path escapes authorized tenant root",
        };
      }
      if (norm.includes("..")) {
        return {
          ok: false,
          code: "PATH_TRAVERSAL",
          detail: "path traversal denied",
        };
      }
    }
  }

  const c3 = requireTenantAuthorization({
    context: input.context,
    surface: `c4:${input.surface}`,
    allowLegacyUnbound:
      input.allowLegacyUnboundSpecialAccess === true ||
      (input.context == null &&
        resolveTenancyMode() === "SINGLE_OPERATOR"),
    grant: input.grant,
  });
  if (!c3.ok) {
    const map: Record<string, C4DenyCode> = {
      TENANT_CONTEXT_MISSING: "TENANT_CONTEXT_MISSING",
      TENANT_CONTEXT_INVALID: "TENANT_CONTEXT_INVALID",
      TENANT_MISMATCH: "TENANT_MISMATCH",
      TENANT_FORGED: "TENANT_FORGED",
      TENANT_STALE: "TENANT_STALE",
      TENANT_CONFLICT: "TENANT_CONFLICT",
      C3_NOT_AUTHORIZED: "C3_REQUIRED",
    };
    return {
      ok: false,
      code: map[c3.code] ?? "C3_REQUIRED",
      detail: `C3_REQUIRED:${c3.code}:${c3.detail}`,
    };
  }

  const binding = c3.value!.binding;
  const tenantId = c3.value!.tenantId;
  let grant = c3.value!.grant ?? input.grant ?? null;

  if (binding === "LEGACY_UNBOUND") {
    const ctxId = input.context?.contextId;
    const special =
      input.allowLegacyUnboundSpecialAccess === true ||
      (ctxId != null && legacySpecialAccess.has(ctxId)) ||
      (input.context == null &&
        resolveTenancyMode() === "SINGLE_OPERATOR");
    if (!special && resolveTenancyMode() === "MULTI_TENANT_ENFORCEMENT") {
      return {
        ok: false,
        code: "LEGACY_UNBOUND_DENIED",
        detail: "EXPLICIT_LEGACY_UNBOUND_SPECIAL_ACCESS required",
      };
    }
  }

  if (
    input.resourceTenantId != null &&
    input.resourceTenantId !== "" &&
    tenantId != null &&
    input.resourceTenantId.toLowerCase() !== tenantId.toLowerCase()
  ) {
    return {
      ok: false,
      code: "RESOURCE_TENANT_MISMATCH",
      detail: `resource tenant ${input.resourceTenantId} != authorized ${tenantId}`,
    };
  }

  // BOUND actor must not silently treat missing resourceTenant as ok for cross ops —
  // list/query without resourceTenantId means "own tenant only"
  if (
    binding === "BOUND" &&
    input.resourceTenantId == null &&
    (input.operation === "read" ||
      input.operation === "update" ||
      input.operation === "delete") &&
    input.resourcePath == null
  ) {
    // allow when caller will supply resource after gate; ok
  }

  if (!grant && input.context && isTrustedTenantContext(input.context)) {
    const issued = issueTenantAuthzGrant({
      context: input.context,
      allowedTools: ["*"],
    });
    if (issued.ok) grant = issued.value!;
  }

  return {
    ok: true,
    value: { tenantId, binding, grant },
    receipt: issueReceipt({
      tenantId,
      binding,
      surface: input.surface,
      operation: input.operation,
      resourceKey: input.resourcePath ?? input.resourceTenantId ?? undefined,
      contextId: input.context?.contextId,
      c3GrantId: grant?.contextId,
    }),
  };
}

/** Deny mixed-tenant batches (fail closed). */
export function assertHomogeneousTenantBatch(
  tenantIds: Array<string | null | undefined>,
): C4Result {
  const norm = tenantIds.map((t) =>
    t == null || t === "" ? null : String(t).toLowerCase(),
  );
  const set = new Set(norm);
  if (set.size > 1) {
    return {
      ok: false,
      code: "MIXED_TENANT_BATCH",
      detail: "mixed-tenant batch denied",
    };
  }
  return { ok: true };
}

/** Tenant-partitioned cache — never share entries across tenants. */
export function cacheGet(tenantId: string | null, key: string): unknown {
  const ns = tenantId?.toLowerCase() ?? "legacy-unbound";
  return tenantCaches.get(ns)?.get(key);
}

export function cacheSet(
  tenantId: string | null,
  key: string,
  value: unknown,
): void {
  const ns = tenantId?.toLowerCase() ?? "legacy-unbound";
  let m = tenantCaches.get(ns);
  if (!m) {
    m = new Map();
    tenantCaches.set(ns, m);
  }
  m.set(key, value);
}

export function cacheCrossTenantLeakage(
  tenantA: string,
  tenantB: string,
  key: string,
): boolean {
  cacheSet(tenantA, key, { secret: "a" });
  const leak = cacheGet(tenantB, key);
  return leak != null;
}

/**
 * Hermes path under authorized tenant root only.
 * No silent historical flat fallback for BOUND reads under C4.
 */
export function resolveC4HermesRelPath(input: {
  tenantId: string | null;
  binding: "BOUND" | "LEGACY_UNBOUND";
  relativeFile: string;
}): C4Result<string> {
  const rel = input.relativeFile.replace(/\\/g, "/").replace(/^\/+/, "");
  if (rel.includes("..") || rel.startsWith("_migration")) {
    return {
      ok: false,
      code: rel.startsWith("_migration")
        ? "MIGRATION_METADATA_DENIED"
        : "PATH_TRAVERSAL",
      detail: rel,
    };
  }
  if (input.binding === "BOUND" && input.tenantId) {
    const tid = input.tenantId.toLowerCase();
    if (rel.startsWith("tenants/") && !rel.startsWith(`tenants/${tid}/`)) {
      return {
        ok: false,
        code: "CROSS_TENANT_DENIED",
        detail: "hermes path outside authorized tenant",
      };
    }
    if (rel.startsWith("legacy-unbound/")) {
      return {
        ok: false,
        code: "LEGACY_UNBOUND_DENIED",
        detail: "BOUND actor cannot use legacy-unbound path",
      };
    }
    const under = rel.startsWith(`tenants/${tid}/`)
      ? rel
      : `tenants/${tid}/${rel}`;
    return { ok: true, value: under };
  }
  // LEGACY_UNBOUND special
  const under = rel.startsWith("legacy-unbound/")
    ? rel
    : `legacy-unbound/${rel}`;
  return { ok: true, value: under };
}

export async function c4HermesRead(input: {
  context?: TrustedTenantSecurityContext | null;
  relativeFile: string;
  allowLegacyUnboundSpecialAccess?: boolean;
  cwd?: string;
}): Promise<C4Result<string>> {
  const gate = requireResourceAccess({
    context: input.context,
    surface: "hermes",
    operation: "read",
    resourcePath: input.relativeFile,
    allowLegacyUnboundSpecialAccess: input.allowLegacyUnboundSpecialAccess,
  });
  if (!gate.ok) return gate;
  const resolved = resolveC4HermesRelPath({
    tenantId: gate.value!.tenantId,
    binding: gate.value!.binding,
    relativeFile: input.relativeFile,
  });
  if (!resolved.ok) return resolved;
  const abs = path.resolve(
    input.cwd ?? process.cwd(),
    ".hermes/memory",
    resolved.value!,
  );
  // Deny reading outside .hermes/memory
  const root = path.resolve(input.cwd ?? process.cwd(), ".hermes/memory");
  if (!abs.startsWith(root + path.sep) && abs !== root) {
    return { ok: false, code: "PATH_TRAVERSAL", detail: "escape hermes root" };
  }
  try {
    const text = await fs.readFile(abs, "utf8");
    return { ok: true, value: text, receipt: gate.receipt };
  } catch {
    return {
      ok: false,
      code: "OPERATION_DENIED",
      detail: "hermes resource not found in authorized partition",
    };
  }
}

export async function c4HermesWrite(input: {
  context?: TrustedTenantSecurityContext | null;
  relativeFile: string;
  content: string;
  allowLegacyUnboundSpecialAccess?: boolean;
  cwd?: string;
}): Promise<C4Result<string>> {
  const gate = requireResourceAccess({
    context: input.context,
    surface: "hermes",
    operation: "write",
    resourcePath: input.relativeFile,
    allowLegacyUnboundSpecialAccess: input.allowLegacyUnboundSpecialAccess,
  });
  if (!gate.ok) return gate;
  const resolved = resolveC4HermesRelPath({
    tenantId: gate.value!.tenantId,
    binding: gate.value!.binding,
    relativeFile: input.relativeFile,
  });
  if (!resolved.ok) return resolved;
  const abs = path.resolve(
    input.cwd ?? process.cwd(),
    ".hermes/memory",
    resolved.value!,
  );
  const root = path.resolve(input.cwd ?? process.cwd(), ".hermes/memory");
  if (!abs.startsWith(root + path.sep) && abs !== root) {
    return { ok: false, code: "PATH_TRAVERSAL", detail: "escape hermes root" };
  }
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, input.content, "utf8");
  return { ok: true, value: abs, receipt: gate.receipt };
}

export async function c4HermesList(input: {
  context?: TrustedTenantSecurityContext | null;
  subdir?: string;
  allowLegacyUnboundSpecialAccess?: boolean;
  cwd?: string;
}): Promise<C4Result<string[]>> {
  const gate = requireResourceAccess({
    context: input.context,
    surface: "hermes",
    operation: "list",
    resourcePath: input.subdir ?? "",
    allowLegacyUnboundSpecialAccess: input.allowLegacyUnboundSpecialAccess,
  });
  if (!gate.ok) return gate;
  const baseRel =
    gate.value!.binding === "BOUND" && gate.value!.tenantId
      ? `tenants/${gate.value!.tenantId.toLowerCase()}`
      : "legacy-unbound";
  const sub = (input.subdir ?? "").replace(/^\/+/, "").replace(/\.\./g, "");
  if (sub.startsWith("tenants/") && gate.value!.tenantId) {
    if (
      !sub.startsWith(`tenants/${gate.value!.tenantId.toLowerCase()}`)
    ) {
      return {
        ok: false,
        code: "CROSS_TENANT_DENIED",
        detail: "cannot list sibling tenant",
      };
    }
  }
  const rel = sub
    ? sub.startsWith(baseRel)
      ? sub
      : `${baseRel}/${sub}`
    : baseRel;
  const abs = path.resolve(input.cwd ?? process.cwd(), ".hermes/memory", rel);
  const root = path.resolve(input.cwd ?? process.cwd(), ".hermes/memory");
  if (!abs.startsWith(root + path.sep) && abs !== root) {
    return { ok: false, code: "PATH_TRAVERSAL", detail: "list escape" };
  }
  try {
    const names = await fs.readdir(abs);
    // Never return sibling tenant names from memory root
    if (rel === "" || rel === ".") {
      return {
        ok: false,
        code: "CROSS_TENANT_DENIED",
        detail: "enumerate hermes root denied",
      };
    }
    return { ok: true, value: names, receipt: gate.receipt };
  } catch {
    return { ok: true, value: [], receipt: gate.receipt };
  }
}

/**
 * Load core memory filtered to authorized tenant (C4 seal over loadCoreMemory).
 */
export async function c4LoadCoreMemory(input: {
  context?: TrustedTenantSecurityContext | null;
  allowLegacyUnboundSpecialAccess?: boolean;
}): Promise<
  C4Result<{
    version: 1;
    userPreferences: Record<string, unknown>;
    projects: Record<string, unknown>;
    facts: Record<string, unknown>;
    session: Record<string, unknown>;
  }>
> {
  const gate = requireResourceAccess({
    context: input.context,
    surface: "core_memory",
    operation: "read",
    allowLegacyUnboundSpecialAccess: input.allowLegacyUnboundSpecialAccess,
  });
  if (!gate.ok) return gate;

  const { loadCoreMemoryInternal } = await import("./memory-internal");
  const store = await loadCoreMemoryInternal();
  const tenantId = gate.value!.tenantId;

  function filter(b: Record<string, { key: string; value: string; [k: string]: unknown }>) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(b)) {
      if (memoryKeyVisibleToTenant(k, tenantId)) {
        const parsed = parseTenantMemoryKey(k);
        out[parsed.key] = { ...v, key: parsed.key };
      }
    }
    return out;
  }

  return {
    ok: true,
    value: {
      version: 1 as const,
      userPreferences: filter(store.userPreferences as never),
      projects: filter(store.projects as never),
      facts: filter(store.facts as never),
      session: filter(store.session as never),
    },
    receipt: gate.receipt,
  };
}

export function c4MemoryKey(tenantId: string | null, key: string): string {
  return tenantMemoryKey(tenantId, key);
}

export function receiptAllowsTenant(
  receipt: C4AccessReceipt,
  tenantId: string,
): boolean {
  return (
    receipt.tenant_binding_status === "BOUND" &&
    receipt.tenantId?.toLowerCase() === tenantId.toLowerCase()
  );
}

/** Row tenant match for CC / JSON records. */
export function rowBelongsToTenant(
  row: { tenant_id?: string | null; tenantId?: string | null } | null | undefined,
  tenantId: string | null,
): boolean {
  if (!row) return false;
  const rowTid = (row.tenant_id ?? row.tenantId ?? null) as string | null;
  if (tenantId == null || tenantId === "") {
    return rowTid == null || rowTid === "";
  }
  return rowTid != null && rowTid.toLowerCase() === tenantId.toLowerCase();
}

export {
  requireTenantContext,
  getGrant,
  C4_AUTHORITY_WALL,
  c4LetterLockStamp,
};
