import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ContentFactoryStore, ContentVersionSnapshot } from "./types";

export const CONTENT_FACTORY_STORE_RELATIVE = path.join(
  ".hermes",
  "development",
  "virtual-creator",
  "CONTENT_FACTORY.json",
);

export function contentFactoryStorePath(repoRoot: string): string {
  return path.join(repoRoot, CONTENT_FACTORY_STORE_RELATIVE);
}

export function emptyContentFactoryStore(
  nowIso = new Date().toISOString(),
): ContentFactoryStore {
  return {
    schemaVersion: 1,
    briefs: {},
    ideas: {},
    packages: {},
    versions: [],
    repairs: [],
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

export function loadContentFactoryStore(repoRoot: string): ContentFactoryStore {
  const filePath = contentFactoryStorePath(repoRoot);
  try {
    const raw = readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw) as ContentFactoryStore;
    if (!parsed || typeof parsed !== "object") return emptyContentFactoryStore();
    return {
      schemaVersion: 1,
      briefs:
        parsed.briefs && typeof parsed.briefs === "object" ? parsed.briefs : {},
      ideas:
        parsed.ideas && typeof parsed.ideas === "object" ? parsed.ideas : {},
      packages:
        parsed.packages && typeof parsed.packages === "object"
          ? parsed.packages
          : {},
      versions: Array.isArray(parsed.versions) ? parsed.versions : [],
      repairs: Array.isArray(parsed.repairs) ? parsed.repairs : [],
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return emptyContentFactoryStore();
  }
}

export function saveContentFactoryStore(
  repoRoot: string,
  store: ContentFactoryStore,
): void {
  const filePath = contentFactoryStorePath(repoRoot);
  mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  const payload: ContentFactoryStore = {
    ...store,
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  renameSync(tmp, filePath);
}

export function pushContentVersion(
  store: ContentFactoryStore,
  snap: Omit<ContentVersionSnapshot, "id" | "createdAt"> & { note?: string },
): ContentVersionSnapshot {
  const full: ContentVersionSnapshot = {
    id: shortId("cver"),
    contentId: snap.contentId,
    kind: snap.kind,
    version: snap.version,
    hash: snap.hash,
    createdAt: new Date().toISOString(),
    note: snap.note,
  };
  store.versions.push(full);
  return full;
}
