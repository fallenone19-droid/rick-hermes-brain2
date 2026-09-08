/**
 * Stage 6 persistence — publishing packages under .hermes/memory/books/.
 * Prep artifacts only — no live retailer writes.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { PublishingPackage, PublishingPrepRun } from "./stage6-contracts";

const ROOT = path.join(process.cwd(), ".hermes", "memory", "books");
const STORE = path.join(ROOT, "stage6-store.json");

type Store = {
  version: 1;
  packages: PublishingPackage[];
  runs: PublishingPrepRun[];
};

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE, "utf8");
    const parsed = JSON.parse(raw) as Store;
    return {
      version: 1,
      packages: parsed.packages ?? [],
      runs: parsed.runs ?? [],
    };
  } catch {
    return { version: 1, packages: [], runs: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  await fs.mkdir(path.join(ROOT, "publishing-packages"), { recursive: true });
  await fs.mkdir(path.join(ROOT, "publishing-artifacts"), { recursive: true });
  await fs.writeFile(STORE, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
  const idx = list.findIndex((x) => x.id === item.id);
  if (idx >= 0) {
    const next = [...list];
    next[idx] = item;
    return next;
  }
  return [item, ...list];
}

export async function loadStage6Store(): Promise<Store> {
  return load();
}

export async function savePublishingPackage(
  pkg: PublishingPackage,
): Promise<PublishingPackage> {
  const store = await load();
  store.packages = upsertById(store.packages, pkg).slice(0, 100);
  await save(store);
  await fs.writeFile(
    path.join(ROOT, "publishing-packages", `${pkg.id}.json`),
    `${JSON.stringify(pkg, null, 2)}\n`,
    "utf8",
  );
  return pkg;
}

export async function getPublishingPackage(
  id: string,
): Promise<PublishingPackage | null> {
  return (await load()).packages.find((p) => p.id === id) ?? null;
}

export async function listPublishingPackages(
  bookId?: string,
): Promise<PublishingPackage[]> {
  const all = (await load()).packages;
  const filtered = bookId ? all.filter((p) => p.bookId === bookId) : all;
  return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function savePublishingRun(
  run: PublishingPrepRun,
): Promise<PublishingPrepRun> {
  const store = await load();
  store.runs = upsertById(store.runs, run).slice(0, 100);
  await save(store);
  return run;
}

export async function listPublishingRuns(
  bookId?: string,
): Promise<PublishingPrepRun[]> {
  const all = (await load()).runs;
  const filtered = bookId ? all.filter((r) => r.bookId === bookId) : all;
  return filtered.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function writeArtifact(
  relName: string,
  content: string,
): Promise<string> {
  await fs.mkdir(path.join(ROOT, "publishing-artifacts"), { recursive: true });
  const full = path.join(ROOT, "publishing-artifacts", relName);
  await fs.writeFile(full, content, "utf8");
  return full;
}

export async function __resetStage6Store(): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  await save({ version: 1, packages: [], runs: [] });
  try {
    const dir = path.join(ROOT, "publishing-packages");
    const files = await fs.readdir(dir);
    for (const f of files) await fs.unlink(path.join(dir, f)).catch(() => undefined);
  } catch {
    /* ok */
  }
}
