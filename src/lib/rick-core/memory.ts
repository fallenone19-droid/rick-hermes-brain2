import fs from "node:fs/promises";
import path from "node:path";
import type { MemoryEntry, MemoryScope } from "@/lib/rick-core/types";
import { resolveTenancyMode } from "@/lib/rick-tenant-isolation-enforcement";
import {
  tenantMemoryKey,
  memoryKeyVisibleToTenant,
  parseTenantMemoryKey,
} from "@/lib/rick-tenant-isolation-worker-authz";

const CORE_MEMORY_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-core.json",
);

/** TI-C3: MT requires tenant; SO missing context = explicit LEGACY_UNBOUND. */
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

export type CoreMemoryStore = {
  version: 1;
  userPreferences: Record<string, MemoryEntry>;
  projects: Record<string, MemoryEntry>;
  facts: Record<string, MemoryEntry>;
  session: Record<string, MemoryEntry>;
};

function emptyStore(): CoreMemoryStore {
  return {
    version: 1,
    userPreferences: {},
    projects: {},
    facts: {},
    session: {},
  };
}

function bucket(
  store: CoreMemoryStore,
  scope: MemoryScope,
): Record<string, MemoryEntry> {
  switch (scope) {
    case "user":
      return store.userPreferences;
    case "project":
      return store.projects;
    case "fact":
      return store.facts;
    case "session":
      return store.session;
  }
}

export async function loadCoreMemory(): Promise<CoreMemoryStore> {
  try {
    const raw = await fs.readFile(CORE_MEMORY_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<CoreMemoryStore>;
    return {
      version: 1,
      userPreferences: parsed.userPreferences ?? {},
      projects: parsed.projects ?? {},
      facts: parsed.facts ?? {},
      session: parsed.session ?? {},
    };
  } catch {
    return emptyStore();
  }
}

async function save(store: CoreMemoryStore): Promise<void> {
  await fs.mkdir(path.dirname(CORE_MEMORY_PATH), { recursive: true });
  await fs.writeFile(
    CORE_MEMORY_PATH,
    `${JSON.stringify(store, null, 2)}\n`,
    "utf8",
  );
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

/**
 * TI-C3: remember is tenant-partitioned via key namespace.
 * Cross-tenant recall is impossible for BOUND keys.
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
  const store = await loadCoreMemory();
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
  const store = await loadCoreMemory();
  if (!opts?.key) {
    if (opts?.scope) {
      return filterBucketForTenant(bucket(store, opts.scope), tenantId);
    }
    return {
      version: 1,
      userPreferences: filterBucketForTenant(store.userPreferences, tenantId),
      projects: filterBucketForTenant(store.projects, tenantId),
      facts: filterBucketForTenant(store.facts, tenantId),
      session: filterBucketForTenant(store.session, tenantId),
    };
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
