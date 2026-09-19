/**
 * Internal core-memory load — not a tenant API.
 * Production agent paths must use c4LoadCoreMemory / recall with tenant.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { MemoryEntry, MemoryScope } from "@/lib/rick-core/types";

const CORE_MEMORY_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-core.json",
);

export type CoreMemoryStoreInternal = {
  version: 1;
  userPreferences: Record<string, MemoryEntry>;
  projects: Record<string, MemoryEntry>;
  facts: Record<string, MemoryEntry>;
  session: Record<string, MemoryEntry>;
};

function emptyStore(): CoreMemoryStoreInternal {
  return {
    version: 1,
    userPreferences: {},
    projects: {},
    facts: {},
    session: {},
  };
}

/** Raw unfiltered load — C4/ops/tests only via this module. */
export async function loadCoreMemoryInternal(): Promise<CoreMemoryStoreInternal> {
  try {
    const raw = await fs.readFile(CORE_MEMORY_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<CoreMemoryStoreInternal>;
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

export async function saveCoreMemoryInternal(
  store: CoreMemoryStoreInternal,
): Promise<void> {
  await fs.mkdir(path.dirname(CORE_MEMORY_PATH), { recursive: true });
  await fs.writeFile(
    CORE_MEMORY_PATH,
    `${JSON.stringify(store, null, 2)}\n`,
    "utf8",
  );
}

export function bucketInternal(
  store: CoreMemoryStoreInternal,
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

export { CORE_MEMORY_PATH };
