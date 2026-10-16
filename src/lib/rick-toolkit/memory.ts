import path from "node:path";
import { isEngineInstalled, loadToolkitConfig } from "./registry";
import { engineInstalledPython, runPythonJson } from "./python";

export type MemoryItem = { id: string; text: string; metadata?: Record<string, string | number | boolean> };
export type MemoryHit = { id: string; text: string; distance: number; metadata: Record<string, unknown> | null };

type Opts = { repoRoot?: string; mock?: boolean; dataDir?: string; collection?: string };

/** Mock mode: a process-local store with token-overlap search, so callers and tests need no engine. */
const MOCK = new Map<string, Map<string, MemoryItem>>();
export function resetMockMemory(): void {
  MOCK.clear();
}
const tokens = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]+/g) ?? []);

export function memoryDataDir(env: NodeJS.ProcessEnv = process.env): string {
  const home = env.HERMES_HOME?.trim() || (env.LOCALAPPDATA?.trim() ? path.join(env.LOCALAPPDATA.trim(), "hermes") : "/mnt/c/Users/falle/AppData/Local/hermes");
  return path.join(home, "rick-toolkit", "memory");
}

function setup(opts: Opts) {
  const repoRoot = opts.repoRoot ?? process.cwd();
  const cap = loadToolkitConfig(repoRoot).capabilities["rick-memory"];
  if (!cap) throw new Error("rick_memory_not_configured");
  const engine = cap.engines[cap.engine];
  const name = `${cap.settings?.collectionPrefix ?? "rick-"}${opts.collection ?? "default"}`;
  return { repoRoot, cap, engine, name };
}

function run<T>(opts: Opts, input: Record<string, unknown>): T {
  const { repoRoot, cap, engine, name } = setup(opts);
  if (engine?.blocked) throw new Error(`rick_memory_license_blocked:${cap.engine}`);
  if (engine?.unavailable) throw new Error(`rick_memory_engine_unavailable:${cap.engine}`);
  if (!engine || !isEngineInstalled(engine, repoRoot)) throw new Error(`rick_memory_engine_not_installed:${cap.engine}`);
  return runPythonJson<T>({
    repoRoot,
    python: engineInstalledPython(repoRoot, "rick-memory", cap.engine),
    script: "memory/memory_runner.py",
    input: { dir: opts.dataDir ?? memoryDataDir(), collection: name, ...input },
    timeoutMs: 120_000,
  });
}

/** rick-memory: store (upsert by id) items in a collection. */
export function memoryStore(items: MemoryItem[], opts: Opts = {}): { stored: number; count: number; mock: boolean } {
  if (items.some((i) => !i.id || !i.text?.trim())) throw new Error("rick_memory_bad_item");
  if (opts.mock) {
    const { name } = setup(opts);
    const col = MOCK.get(name) ?? new Map<string, MemoryItem>();
    for (const i of items) col.set(i.id, i);
    MOCK.set(name, col);
    return { stored: items.length, count: col.size, mock: true };
  }
  return { ...run<{ stored: number; count: number }>(opts, { op: "store", items }), mock: false };
}

/** rick-memory: the k closest items to a query (smaller distance = closer). */
export function memorySearch(query: string, k = 5, opts: Opts = {}): { hits: MemoryHit[]; mock: boolean } {
  if (!query.trim()) throw new Error("rick_memory_empty_query");
  if (opts.mock) {
    const { name } = setup(opts);
    const q = tokens(query);
    const hits = [...(MOCK.get(name)?.values() ?? [])]
      .map((i) => {
        const t = tokens(i.text);
        const overlap = [...q].filter((w) => t.has(w)).length;
        return { id: i.id, text: i.text, distance: 1 - overlap / Math.max(q.size, 1), metadata: i.metadata ?? null };
      })
      .sort((a, b) => a.distance - b.distance)
      .slice(0, k);
    return { hits, mock: true };
  }
  return { ...run<{ hits: MemoryHit[] }>(opts, { op: "search", query, k }), mock: false };
}

export function memoryCount(opts: Opts = {}): number {
  if (opts.mock) return MOCK.get(setup(opts).name)?.size ?? 0;
  return run<{ count: number }>(opts, { op: "count" }).count;
}
