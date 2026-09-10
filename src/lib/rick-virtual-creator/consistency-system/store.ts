import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ConsistencySystemStore } from "./types";

export const CONSISTENCY_STORE_RELATIVE = path.join(
  ".hermes",
  "development",
  "virtual-creator",
  "CONSISTENCY_SYSTEM.json",
);

export function consistencyStorePath(repoRoot: string): string {
  return path.join(repoRoot, CONSISTENCY_STORE_RELATIVE);
}

export function emptyConsistencyStore(
  nowIso = new Date().toISOString(),
): ConsistencySystemStore {
  return {
    schemaVersion: 1,
    profiles: {},
    checks: {},
    history: [],
    snapshots: [],
    repairs: [],
    comparisons: [],
    seriesProfiles: {},
    updatedAt: nowIso,
  };
}

export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function shortId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

export function hashEntity(value: unknown): string {
  return sha256(JSON.stringify(value)).slice(0, 32);
}

export function loadConsistencyStore(repoRoot: string): ConsistencySystemStore {
  const filePath = consistencyStorePath(repoRoot);
  try {
    const raw = readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw) as ConsistencySystemStore;
    if (!parsed || typeof parsed !== "object") {
      return emptyConsistencyStore();
    }
    if (parsed.schemaVersion !== 1) {
      throw new Error(
        `consistency store schema unsupported: ${String(parsed.schemaVersion)}`,
      );
    }
    return {
      schemaVersion: 1,
      profiles:
        parsed.profiles && typeof parsed.profiles === "object"
          ? parsed.profiles
          : {},
      checks:
        parsed.checks && typeof parsed.checks === "object" ? parsed.checks : {},
      history: Array.isArray(parsed.history) ? parsed.history : [],
      snapshots: Array.isArray(parsed.snapshots) ? parsed.snapshots : [],
      repairs: Array.isArray(parsed.repairs) ? parsed.repairs : [],
      comparisons: Array.isArray(parsed.comparisons) ? parsed.comparisons : [],
      seriesProfiles:
        parsed.seriesProfiles && typeof parsed.seriesProfiles === "object"
          ? parsed.seriesProfiles
          : {},
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch (err) {
    if (
      err instanceof Error &&
      /schema unsupported|Unexpected token|JSON/.test(err.message)
    ) {
      throw err;
    }
    // Missing file → empty store (safe).
    try {
      readFileSync(filePath, "utf8");
    } catch {
      return emptyConsistencyStore();
    }
    // Corrupt / unreadable → fail closed for callers that need integrity.
    throw new Error(
      `consistency store corrupt or unreadable: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }
}

/** Soft load that isolates corruption without throwing (for history listing). */
export function loadConsistencyStoreSafe(repoRoot: string): {
  store: ConsistencySystemStore | null;
  corrupt: boolean;
  detail: string;
} {
  try {
    return {
      store: loadConsistencyStore(repoRoot),
      corrupt: false,
      detail: "ok",
    };
  } catch (err) {
    return {
      store: null,
      corrupt: true,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

export function saveConsistencyStore(
  repoRoot: string,
  store: ConsistencySystemStore,
): void {
  const filePath = consistencyStorePath(repoRoot);
  mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  const payload: ConsistencySystemStore = {
    ...store,
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  renameSync(tmp, filePath);
}
