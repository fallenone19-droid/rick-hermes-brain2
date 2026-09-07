/**
 * ScoutRun persistence + single-flight lock.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { ScoutRun } from "./types";

const DIR = path.join(process.cwd(), ".hermes", "memory", "scout-runs");
const LOCK_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-scout-lock.json",
);
const INDEX_PATH = path.join(DIR, "index.json");

type Lock = {
  holder: string;
  scoutRunId: string;
  acquiredAt: string;
  expiresAt: string;
};

type Index = { version: 1; ids: string[] };

async function loadIndex(): Promise<Index> {
  try {
    const raw = await fs.readFile(INDEX_PATH, "utf8");
    return JSON.parse(raw) as Index;
  } catch {
    return { version: 1, ids: [] };
  }
}

async function saveIndex(index: Index): Promise<void> {
  await fs.mkdir(DIR, { recursive: true });
  await fs.writeFile(INDEX_PATH, `${JSON.stringify(index, null, 2)}\n`, "utf8");
}

export async function saveScoutRun(run: ScoutRun): Promise<ScoutRun> {
  await fs.mkdir(DIR, { recursive: true });
  const file = path.join(DIR, `${run.id}.json`);
  await fs.writeFile(file, `${JSON.stringify(run, null, 2)}\n`, "utf8");
  const index = await loadIndex();
  if (!index.ids.includes(run.id)) {
    index.ids.push(run.id);
    await saveIndex(index);
  }
  return run;
}

export async function loadScoutRun(id: string): Promise<ScoutRun | null> {
  try {
    const raw = await fs.readFile(path.join(DIR, `${id}.json`), "utf8");
    return JSON.parse(raw) as ScoutRun;
  } catch {
    return null;
  }
}

export async function listScoutRuns(limit = 20): Promise<ScoutRun[]> {
  const index = await loadIndex();
  const ids = index.ids.slice(-limit).reverse();
  const out: ScoutRun[] = [];
  for (const id of ids) {
    const r = await loadScoutRun(id);
    if (r) out.push(r);
  }
  return out;
}

export async function countScoutRunsToday(): Promise<number> {
  const runs = await listScoutRuns(50);
  const day = new Date().toISOString().slice(0, 10);
  return runs.filter((r) => r.startedAt.startsWith(day)).length;
}

const LOCK_TTL_MS = 20 * 60 * 1000;

export async function acquireScoutLock(
  holder: string,
  scoutRunId: string,
): Promise<{ ok: true } | { ok: false; reason: string; lock?: Lock }> {
  await fs.mkdir(path.dirname(LOCK_PATH), { recursive: true });
  let existing: Lock | null = null;
  try {
    existing = JSON.parse(await fs.readFile(LOCK_PATH, "utf8")) as Lock;
  } catch {
    existing = null;
  }
  const now = Date.now();
  if (existing && Date.parse(existing.expiresAt) > now) {
    return { ok: false, reason: "SCOUT_ALREADY_RUNNING", lock: existing };
  }
  const lock: Lock = {
    holder,
    scoutRunId,
    acquiredAt: new Date(now).toISOString(),
    expiresAt: new Date(now + LOCK_TTL_MS).toISOString(),
  };
  await fs.writeFile(LOCK_PATH, `${JSON.stringify(lock, null, 2)}\n`, "utf8");
  return { ok: true };
}

export async function releaseScoutLock(holder: string): Promise<void> {
  try {
    const existing = JSON.parse(await fs.readFile(LOCK_PATH, "utf8")) as Lock;
    if (existing.holder !== holder) return;
  } catch {
    return;
  }
  await fs.unlink(LOCK_PATH).catch(() => undefined);
}

export async function readScoutLock(): Promise<Lock | null> {
  try {
    return JSON.parse(await fs.readFile(LOCK_PATH, "utf8")) as Lock;
  } catch {
    return null;
  }
}
