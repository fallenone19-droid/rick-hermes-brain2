import fs from "node:fs/promises";
import path from "node:path";
import type { MemoryEntry, MemoryScope } from "@/lib/rick-core/types";

const CORE_MEMORY_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-core.json",
);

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

export async function remember(opts: {
  key: string;
  value: string;
  scope?: MemoryScope;
  projectId?: string;
}): Promise<MemoryEntry> {
  const scope = opts.scope ?? "fact";
  const store = await loadCoreMemory();
  const entry: MemoryEntry = {
    key: opts.key,
    value: opts.value,
    scope,
    projectId: opts.projectId,
    updatedAt: new Date().toISOString(),
  };
  bucket(store, scope)[opts.key] = entry;
  await save(store);
  return entry;
}

export async function recall(opts?: {
  key?: string;
  scope?: MemoryScope;
}): Promise<MemoryEntry | Record<string, MemoryEntry> | CoreMemoryStore | null> {
  const store = await loadCoreMemory();
  if (!opts?.key) {
    if (opts?.scope) return bucket(store, opts.scope);
    return store;
  }
  if (opts.scope) return bucket(store, opts.scope)[opts.key] ?? null;
  for (const scope of ["user", "project", "fact", "session"] as MemoryScope[]) {
    const hit = bucket(store, scope)[opts.key];
    if (hit) return hit;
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
    for (const p of values) lines.push(`- ${p.key}: ${p.value}`);
  }
  if (!any) lines.push("(empty)");
  return lines.join("\n");
}
