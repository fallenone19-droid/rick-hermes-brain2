import type { MemoryEntry, MemoryScope } from "@/lib/rick-core/types";
import { resolveTenancyMode } from "@/lib/rick-tenant-isolation-enforcement";
import {
  tenantMemoryKey,
  memoryKeyVisibleToTenant,
  parseTenantMemoryKey,
} from "@/lib/rick-tenant-isolation-worker-authz";
import {
  loadCoreMemoryInternal,
  saveCoreMemoryInternal,
  bucketInternal,
  type CoreMemoryStoreInternal,
} from "@/lib/rick-tenant-isolation-resource-wrappers/memory-internal";

export type CoreMemoryStore = CoreMemoryStoreInternal;

/** TI-C3/C4: MT requires tenant; SO missing context = explicit LEGACY_UNBOUND. */
function resolveMemoryTenant(opts: {
  tenantId?: string | null;
  allowLegacyUnbound?: boolean;
}): string | null {
  if (opts.tenantId != null && opts.tenantId !== "") {
    return opts.tenantId;
  }
  const allowUnbound =
    opts.allowLegacyUnbound === true ||
    resolveTenancyMode() === "SINGLE_OPERATOR";
  if (!allowUnbound) {
    throw new Error("TI_C3_MEMORY_TENANT_REQUIRED");
  }
  return null;
}

function bucket(
  store: CoreMemoryStore,
  scope: MemoryScope,
): Record<string, MemoryEntry> {
  return bucketInternal(store, scope);
}

/**
 * TI-C4: public loadCoreMemory is sealed.
 * Production must use loadCoreMemoryForTenant / c4LoadCoreMemory.
 * Ops/test: set RICK_C4_ALLOW_RAW_CORE_MEMORY=1.
 */
export async function loadCoreMemory(): Promise<CoreMemoryStore> {
  if (process.env.RICK_C4_ALLOW_RAW_CORE_MEMORY === "1") {
    return loadCoreMemoryInternal();
  }
  if (resolveTenancyMode() === "MULTI_TENANT_ENFORCEMENT") {
    throw new Error(
      "TI_C4_RAW_CORE_MEMORY_DENIED: use loadCoreMemoryForTenant or c4LoadCoreMemory",
    );
  }
  // SO: return only legacy-unbound visible keys (never full multi-tenant dump)
  const raw = await loadCoreMemoryInternal();
  return filterStoreForTenant(raw, null);
}

/** Tenant-filtered load — preferred production API. */
export async function loadCoreMemoryForTenant(opts: {
  tenantId?: string | null;
  allowLegacyUnbound?: boolean;
}): Promise<CoreMemoryStore> {
  const tenantId = resolveMemoryTenant(opts);
  const raw = await loadCoreMemoryInternal();
  return filterStoreForTenant(raw, tenantId);
}

function filterBucketForTenant(
  b: Record<string, MemoryEntry>,
  tenantId: string | null,
): Record<string, MemoryEntry> {
  const out: Record<string, MemoryEntry> = {};
  for (const [k, v] of Object.entries(b)) {
    if (memoryKeyVisibleToTenant(k, tenantId)) {
      const parsed = parseTenantMemoryKey(k);
      out[parsed.key] = { ...v, key: parsed.key };
    }
  }
  return out;
}

function filterStoreForTenant(
  store: CoreMemoryStore,
  tenantId: string | null,
): CoreMemoryStore {
  return {
    version: 1,
    userPreferences: filterBucketForTenant(store.userPreferences, tenantId),
    projects: filterBucketForTenant(store.projects, tenantId),
    facts: filterBucketForTenant(store.facts, tenantId),
    session: filterBucketForTenant(store.session, tenantId),
  };
}

async function save(store: CoreMemoryStore): Promise<void> {
  await saveCoreMemoryInternal(store);
}

/**
 * TI-C3/C4: remember is tenant-partitioned via key namespace.
 */
export async function remember(opts: {
  key: string;
  value: string;
  scope?: MemoryScope;
  projectId?: string;
  tenantId?: string | null;
  allowLegacyUnbound?: boolean;
}): Promise<MemoryEntry> {
  const scope = opts.scope ?? "fact";
  const tenantId = resolveMemoryTenant(opts);
  // Load raw store for write (keyed partition), not filtered view
  const store = await loadCoreMemoryInternal();
  const storedKey = tenantMemoryKey(tenantId, opts.key);
  const entry: MemoryEntry = {
    key: opts.key,
    value: opts.value,
    scope,
    projectId: opts.projectId,
    updatedAt: new Date().toISOString(),
  };
  bucket(store, scope)[storedKey] = { ...entry, key: storedKey };
  await save(store);
  return entry;
}

export async function recall(opts?: {
  key?: string;
  scope?: MemoryScope;
  tenantId?: string | null;
  allowLegacyUnbound?: boolean;
}): Promise<MemoryEntry | Record<string, MemoryEntry> | CoreMemoryStore | null> {
  const tenantId = resolveMemoryTenant({
    tenantId: opts?.tenantId,
    allowLegacyUnbound: opts?.allowLegacyUnbound,
  });
  const store = await loadCoreMemoryInternal();
  if (!opts?.key) {
    if (opts?.scope) {
      return filterBucketForTenant(bucket(store, opts.scope), tenantId);
    }
    return filterStoreForTenant(store, tenantId);
  }
  const storedKey = tenantMemoryKey(tenantId, opts.key);
  if (opts.scope) {
    const hit = bucket(store, opts.scope)[storedKey];
    if (!hit) return null;
    return { ...hit, key: opts.key };
  }
  for (const scope of ["fact", "user", "project", "session"] as MemoryScope[]) {
    const hit = bucket(store, scope)[storedKey];
    if (hit) return { ...hit, key: opts.key };
  }
  return null;
}

export function memoryContextBlock(store: CoreMemoryStore): string {
  const lines = ["## Persistent memory"];
  let any = false;
  for (const [label, map] of [
    ["User prefs", store.userPreferences],
    ["Projects", store.projects],
    ["Facts", store.facts],
  ] as const) {
    const values = Object.values(map).slice(0, 12);
    if (!values.length) continue;
    any = true;
    lines.push(`${label}:`);
    for (const p of values) {
      const parsed = parseTenantMemoryKey(p.key);
      lines.push(`- ${parsed.key}: ${p.value}`);
    }
  }
  if (!any) lines.push("(empty)");
  return lines.join("\n");
}
