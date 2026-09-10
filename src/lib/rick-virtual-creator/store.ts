import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { CharacterStore, VersionSnapshot } from "./types";

export const CHARACTER_STORE_RELATIVE = path.join(
  ".hermes",
  "development",
  "virtual-creator",
  "CHARACTERS.json",
);

export function characterStorePath(repoRoot: string): string {
  return path.join(repoRoot, CHARACTER_STORE_RELATIVE);
}

export function emptyStore(nowIso = new Date().toISOString()): CharacterStore {
  return {
    schemaVersion: 1,
    characters: {},
    visualBibles: {},
    voiceBibles: {},
    canons: {},
    versions: [],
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

export function loadCharacterStore(repoRoot: string): CharacterStore {
  const filePath = characterStorePath(repoRoot);
  try {
    const raw = readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw) as CharacterStore;
    if (!parsed || typeof parsed !== "object") return emptyStore();
    return {
      schemaVersion: 1,
      characters:
        parsed.characters && typeof parsed.characters === "object"
          ? parsed.characters
          : {},
      visualBibles:
        parsed.visualBibles && typeof parsed.visualBibles === "object"
          ? parsed.visualBibles
          : {},
      voiceBibles:
        parsed.voiceBibles && typeof parsed.voiceBibles === "object"
          ? parsed.voiceBibles
          : {},
      canons:
        parsed.canons && typeof parsed.canons === "object" ? parsed.canons : {},
      versions: Array.isArray(parsed.versions) ? parsed.versions : [],
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return emptyStore();
  }
}

export function saveCharacterStore(
  repoRoot: string,
  store: CharacterStore,
): void {
  const filePath = characterStorePath(repoRoot);
  mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  const payload: CharacterStore = {
    ...store,
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  renameSync(tmp, filePath);
}

export function pushVersion(
  store: CharacterStore,
  snap: Omit<VersionSnapshot, "id" | "createdAt"> & { note?: string },
): VersionSnapshot {
  const full: VersionSnapshot = {
    id: shortId("ver"),
    characterId: snap.characterId,
    kind: snap.kind,
    version: snap.version,
    hash: snap.hash,
    createdAt: new Date().toISOString(),
    note: snap.note,
  };
  store.versions.push(full);
  return full;
}
