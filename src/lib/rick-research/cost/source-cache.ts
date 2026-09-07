/**
 * Fetched clean-content source cache + negative cache + version history.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type {
  NegativeCacheEntry,
  NegativeCacheReason,
  SourceCacheEntry,
} from "./types";
import { normalizePageUrlForDedupe } from "@/lib/rick-research/adapters/url-safety";

const CACHE_DIR = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "research-source-cache",
);
const NEG_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-fetch-negative-cache.json",
);
const HISTORY_DIR = path.join(CACHE_DIR, "history");

function cacheKey(url: string): string {
  const canonical = normalizePageUrlForDedupe(url) || url;
  return Buffer.from(canonical).toString("base64url").slice(0, 80);
}

export function canonicalResearchUrl(url: string): string {
  return normalizePageUrlForDedupe(url) || url;
}

export async function getSourceCacheEntry(
  url: string,
): Promise<SourceCacheEntry | null> {
  try {
    const raw = await fs.readFile(
      path.join(CACHE_DIR, `${cacheKey(url)}.json`),
      "utf8",
    );
    return JSON.parse(raw) as SourceCacheEntry;
  } catch {
    return null;
  }
}

export async function saveSourceCacheEntry(
  entry: SourceCacheEntry,
): Promise<void> {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.mkdir(HISTORY_DIR, { recursive: true });
  const file = path.join(CACHE_DIR, `${cacheKey(entry.url)}.json`);
  // Preserve previous version in history (do not overwrite history)
  try {
    const prev = await fs.readFile(file, "utf8");
    const prevParsed = JSON.parse(prev) as SourceCacheEntry;
    if (prevParsed.contentHash !== entry.contentHash) {
      const histName = `${cacheKey(entry.url)}_${prevParsed.retrievedAt.replace(/[:.]/g, "-")}.json`;
      await fs.writeFile(path.join(HISTORY_DIR, histName), prev, "utf8");
    }
  } catch {
    /* first write */
  }
  await fs.writeFile(file, `${JSON.stringify(entry, null, 2)}\n`, "utf8");
}

export async function listSourceCacheHistory(
  url: string,
  limit = 10,
): Promise<SourceCacheEntry[]> {
  try {
    const files = await fs.readdir(HISTORY_DIR);
    const prefix = cacheKey(url);
    const matched = files
      .filter((f) => f.startsWith(prefix))
      .sort()
      .reverse()
      .slice(0, limit);
    const out: SourceCacheEntry[] = [];
    for (const f of matched) {
      out.push(
        JSON.parse(
          await fs.readFile(path.join(HISTORY_DIR, f), "utf8"),
        ) as SourceCacheEntry,
      );
    }
    return out;
  } catch {
    return [];
  }
}

type NegStore = { version: 1; entries: NegativeCacheEntry[] };

async function loadNeg(): Promise<NegStore> {
  try {
    return JSON.parse(await fs.readFile(NEG_PATH, "utf8")) as NegStore;
  } catch {
    return { version: 1, entries: [] };
  }
}

async function saveNeg(store: NegStore): Promise<void> {
  await fs.mkdir(path.dirname(NEG_PATH), { recursive: true });
  await fs.writeFile(NEG_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

const COOL_MS: Record<NegativeCacheReason, number> = {
  ROBOTS_BLOCKED: 24 * 60 * 60 * 1000,
  AUTH_REQUIRED: 12 * 60 * 60 * 1000,
  JS_REQUIRED: 6 * 60 * 60 * 1000,
  REMOVED: 7 * 24 * 60 * 60 * 1000,
  REPEATED_403: 24 * 60 * 60 * 1000,
  BODY_TOO_LARGE: 24 * 60 * 60 * 1000,
  UNSUPPORTED_MIME: 7 * 24 * 60 * 60 * 1000,
  NETWORK_ERROR: 30 * 60 * 1000,
};

export async function getNegativeCache(
  url: string,
): Promise<NegativeCacheEntry | null> {
  const store = await loadNeg();
  const canon = canonicalResearchUrl(url);
  const e = store.entries.find((x) => x.url === canon || x.url === url);
  if (!e) return null;
  if (Date.parse(e.coolUntil) < Date.now()) return null;
  return e;
}

export async function recordNegativeCache(
  url: string,
  reason: NegativeCacheReason,
): Promise<NegativeCacheEntry> {
  const store = await loadNeg();
  const canon = canonicalResearchUrl(url);
  const now = new Date().toISOString();
  let e = store.entries.find((x) => x.url === canon);
  if (!e) {
    e = {
      url: canon,
      reason,
      firstSeenAt: now,
      lastSeenAt: now,
      hits: 1,
      coolUntil: new Date(Date.now() + COOL_MS[reason]).toISOString(),
    };
    store.entries.push(e);
  } else {
    e.reason = reason;
    e.lastSeenAt = now;
    e.hits += 1;
    e.coolUntil = new Date(Date.now() + COOL_MS[reason]).toISOString();
  }
  await saveNeg(store);
  return e;
}
