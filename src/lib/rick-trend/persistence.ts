/**
 * Persist TrendProfiles under .hermes/memory/trends/
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { TrendProfile } from "./types";
import { TREND_SCHEMA_VERSION } from "./types";

const TREND_DIR = path.join(process.cwd(), ".hermes", "memory", "trends");

async function ensureDir(): Promise<void> {
  await fs.mkdir(TREND_DIR, { recursive: true, mode: 0o700 });
}

export function trendProfilePath(id: string): string {
  return path.join(TREND_DIR, `${id}.json`);
}

export async function saveTrendProfile(profile: TrendProfile): Promise<TrendProfile> {
  await ensureDir();
  const next = {
    ...profile,
    updatedAt: new Date().toISOString(),
    metadata: { schemaVersion: TREND_SCHEMA_VERSION },
  } as TrendProfile & { metadata?: Record<string, unknown> };
  // Strip any accidental secrets by not storing env
  const json = JSON.stringify(next, null, 2);
  if (/BRAVE_SEARCH_API_KEY\s*=/.test(json)) {
    throw new Error("Refusing to persist trend profile containing secret assignment");
  }
  await fs.writeFile(trendProfilePath(profile.id), `${json}\n`, { mode: 0o600 });
  // index
  const indexPath = path.join(TREND_DIR, "index.json");
  let index: { ids: string[]; updatedAt: string } = { ids: [], updatedAt: "" };
  try {
    index = JSON.parse(await fs.readFile(indexPath, "utf8"));
  } catch {
    /* empty */
  }
  if (!index.ids.includes(profile.id)) index.ids.unshift(profile.id);
  index.ids = index.ids.slice(0, 200);
  index.updatedAt = new Date().toISOString();
  await fs.writeFile(indexPath, `${JSON.stringify(index, null, 2)}\n`, {
    mode: 0o600,
  });
  return profile;
}

export async function loadTrendProfile(id: string): Promise<TrendProfile | null> {
  try {
    const raw = await fs.readFile(trendProfilePath(id), "utf8");
    return JSON.parse(raw) as TrendProfile;
  } catch {
    return null;
  }
}

export async function listTrendProfiles(limit = 50): Promise<TrendProfile[]> {
  await ensureDir();
  let ids: string[] = [];
  try {
    const index = JSON.parse(
      await fs.readFile(path.join(TREND_DIR, "index.json"), "utf8"),
    ) as { ids: string[] };
    ids = index.ids ?? [];
  } catch {
    const files = await fs.readdir(TREND_DIR);
    ids = files.filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.replace(/\.json$/, ""));
  }
  const out: TrendProfile[] = [];
  for (const id of ids.slice(0, limit)) {
    const p = await loadTrendProfile(id);
    if (p) out.push(p);
  }
  return out;
}
