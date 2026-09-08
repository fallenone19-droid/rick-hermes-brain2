/**
 * Stage 3 persistence — bibles / continuity / timelines / threads / issues.
 * Canonical store under .hermes/memory/books/ — Obsidian is projection only.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type {
  BookBible,
  ContinuityIssue,
  RetconProposal,
} from "./stage3-contracts";

const ROOT = path.join(process.cwd(), ".hermes", "memory", "books");
const STORE = path.join(ROOT, "stage3-store.json");

type Store = {
  version: 1;
  bibles: BookBible[];
  issues: ContinuityIssue[];
  retcons: RetconProposal[];
};

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE, "utf8");
    const parsed = JSON.parse(raw) as Store;
    return {
      version: 1,
      bibles: parsed.bibles ?? [],
      issues: parsed.issues ?? [],
      retcons: parsed.retcons ?? [],
    };
  } catch {
    return { version: 1, bibles: [], issues: [], retcons: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  for (const dir of [
    "bibles",
    "continuity",
    "timelines",
    "threads",
    "issues",
  ]) {
    await fs.mkdir(path.join(ROOT, dir), { recursive: true });
  }
  await fs.writeFile(STORE, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function saveBible(bible: BookBible): Promise<BookBible> {
  const store = await load();
  store.bibles = [
    bible,
    ...store.bibles.filter(
      (b) => !(b.id === bible.id && b.version === bible.version),
    ),
  ].slice(0, 100);
  // Flatten issues/retcons for resume
  store.issues = [
    ...bible.issues,
    ...store.issues.filter((i) => i.bookId !== bible.bookId),
  ].slice(0, 500);
  store.retcons = [
    ...bible.retcons,
    ...store.retcons.filter((r) => r.bookId !== bible.bookId),
  ].slice(0, 200);
  await save(store);

  await fs.writeFile(
    path.join(ROOT, "bibles", `${bible.id}_v${bible.version}.json`),
    `${JSON.stringify(bible, null, 2)}\n`,
    "utf8",
  );
  await fs.writeFile(
    path.join(ROOT, "continuity", `${bible.id}_continuity.json`),
    `${JSON.stringify(
      {
        bibleId: bible.id,
        version: bible.version,
        score: bible.continuityScore,
        issues: bible.issues,
        openQuestions: bible.openQuestions,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  await fs.writeFile(
    path.join(ROOT, "timelines", `${bible.id}_timeline.json`),
    `${JSON.stringify(bible.timeline, null, 2)}\n`,
    "utf8",
  );
  await fs.writeFile(
    path.join(ROOT, "threads", `${bible.id}_threads.json`),
    `${JSON.stringify(bible.threads, null, 2)}\n`,
    "utf8",
  );
  await fs.writeFile(
    path.join(ROOT, "issues", `${bible.id}_issues.json`),
    `${JSON.stringify(bible.issues, null, 2)}\n`,
    "utf8",
  );
  return bible;
}

export async function getBible(
  id: string,
  version?: number,
): Promise<BookBible | null> {
  const all = (await load()).bibles.filter((b) => b.id === id);
  if (!all.length) return null;
  if (version != null) return all.find((b) => b.version === version) ?? null;
  return all.sort((a, b) => b.version - a.version)[0];
}

export async function getBibleByBlueprint(
  blueprintId: string,
): Promise<BookBible | null> {
  const all = (await load()).bibles.filter((b) => b.blueprintId === blueprintId);
  if (!all.length) return null;
  return all.sort((a, b) => b.version - a.version)[0];
}

export async function listBibles(): Promise<BookBible[]> {
  const all = (await load()).bibles;
  const map = new Map<string, BookBible>();
  for (const b of all) {
    const cur = map.get(b.id);
    if (!cur || b.version > cur.version) map.set(b.id, b);
  }
  return [...map.values()].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
}

export async function listBibleVersions(id: string): Promise<BookBible[]> {
  return (await load()).bibles
    .filter((b) => b.id === id)
    .sort((a, b) => a.version - b.version);
}

/** Test helper — wipe Stage 3 store */
export async function __resetBooksStage3Store(): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  await fs.writeFile(
    STORE,
    `${JSON.stringify({ version: 1, bibles: [], issues: [], retcons: [] }, null, 2)}\n`,
    "utf8",
  );
}
