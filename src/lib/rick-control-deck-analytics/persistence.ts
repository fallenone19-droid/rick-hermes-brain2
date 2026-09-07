import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import type { SyncBounds, SyncRunStatus } from "./types";
import { DEFAULT_SYNC_BOUNDS } from "./types";

const ROOT = path.join(process.cwd(), ".hermes", "memory", "control-deck-analytics");

async function ensure(): Promise<void> {
  await mkdir(ROOT, { recursive: true });
}

async function atomicWrite(file: string, data: unknown): Promise<void> {
  await ensure();
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
  await rename(tmp, file);
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export async function getLastSyncedAt(): Promise<string | null> {
  const s = await readJson<{ lastSyncedAt: string | null }>(path.join(ROOT, "cursor.json"), {
    lastSyncedAt: null,
  });
  return s.lastSyncedAt;
}

export async function setLastSyncedAt(iso: string): Promise<void> {
  await atomicWrite(path.join(ROOT, "cursor.json"), { lastSyncedAt: iso });
}

export async function appendSyncRun(run: SyncRunStatus): Promise<void> {
  const file = path.join(ROOT, "sync-runs.json");
  const list = await readJson<SyncRunStatus[]>(file, []);
  list.unshift(run);
  await atomicWrite(file, list.slice(0, 200));
}

export async function listSyncRuns(limit = 20): Promise<SyncRunStatus[]> {
  const list = await readJson<SyncRunStatus[]>(path.join(ROOT, "sync-runs.json"), []);
  return list.slice(0, limit);
}

export async function getLatestSyncRun(): Promise<SyncRunStatus | null> {
  return (await listSyncRuns(1))[0] ?? null;
}

export async function loadSyncBounds(): Promise<SyncBounds> {
  return readJson(path.join(ROOT, "bounds.json"), { ...DEFAULT_SYNC_BOUNDS });
}

export async function saveSyncBounds(bounds: Partial<SyncBounds>): Promise<SyncBounds> {
  const next = { ...(await loadSyncBounds()), ...bounds };
  await atomicWrite(path.join(ROOT, "bounds.json"), next);
  return next;
}

export async function __resetControlDeckAnalyticsStore(): Promise<void> {
  await ensure();
  await atomicWrite(path.join(ROOT, "cursor.json"), { lastSyncedAt: null });
  await atomicWrite(path.join(ROOT, "sync-runs.json"), []);
  await atomicWrite(path.join(ROOT, "bounds.json"), { ...DEFAULT_SYNC_BOUNDS });
  await atomicWrite(path.join(ROOT, "scheduler.json"), {
    enabled: false,
    lastTickAt: null,
    lastSyncAt: null,
  });
}

export type SchedulerPersist = {
  enabled: boolean;
  lastTickAt: string | null;
  lastSyncAt: string | null;
};

export async function loadSchedulerPersist(): Promise<SchedulerPersist> {
  return readJson(path.join(ROOT, "scheduler.json"), {
    enabled: false,
    lastTickAt: null,
    lastSyncAt: null,
  });
}

export async function saveSchedulerPersist(s: SchedulerPersist): Promise<void> {
  await atomicWrite(path.join(ROOT, "scheduler.json"), s);
}
