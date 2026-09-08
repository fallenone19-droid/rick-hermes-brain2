/**
 * Stage 4 persistence — draft runs / scene drafts / chapter drafts.
 * Canonical store under .hermes/memory/books/ — Obsidian is projection only.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { ChapterDraft, DraftRun, SceneDraft } from "./stage4-contracts";

const ROOT = path.join(process.cwd(), ".hermes", "memory", "books");
const STORE = path.join(ROOT, "stage4-store.json");

type Store = {
  version: 1;
  draftRuns: DraftRun[];
  sceneDrafts: SceneDraft[];
  chapterDrafts: ChapterDraft[];
};

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE, "utf8");
    const parsed = JSON.parse(raw) as Store;
    return {
      version: 1,
      draftRuns: parsed.draftRuns ?? [],
      sceneDrafts: parsed.sceneDrafts ?? [],
      chapterDrafts: parsed.chapterDrafts ?? [],
    };
  } catch {
    return { version: 1, draftRuns: [], sceneDrafts: [], chapterDrafts: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  for (const dir of ["drafts", "draft-runs", "chapter-drafts"]) {
    await fs.mkdir(path.join(ROOT, dir), { recursive: true });
  }
  await fs.writeFile(STORE, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function loadStore(): Promise<Store> {
  return load();
}

export async function saveStore(store: Store): Promise<void> {
  await save(store);
}

function upsertByIdOrKey<T extends { id: string; idempotencyKey: string }>(
  list: T[],
  item: T,
): T[] {
  const byKey = list.findIndex(
    (x) => x.idempotencyKey === item.idempotencyKey && x.idempotencyKey,
  );
  if (byKey >= 0) {
    const next = [...list];
    next[byKey] = { ...item, id: list[byKey].id };
    return next;
  }
  const byId = list.findIndex((x) => x.id === item.id);
  if (byId >= 0) {
    const next = [...list];
    next[byId] = item;
    return next;
  }
  return [item, ...list];
}

export async function getDraftRun(id: string): Promise<DraftRun | null> {
  return (await load()).draftRuns.find((r) => r.id === id) ?? null;
}

export async function getDraftRunByKey(
  key: string,
): Promise<DraftRun | null> {
  return (await load()).draftRuns.find((r) => r.idempotencyKey === key) ?? null;
}

export async function saveDraftRun(run: DraftRun): Promise<DraftRun> {
  const store = await load();
  store.draftRuns = upsertByIdOrKey(store.draftRuns, run).slice(0, 200);
  await save(store);
  await fs.writeFile(
    path.join(ROOT, "draft-runs", `${run.id}.json`),
    `${JSON.stringify(run, null, 2)}\n`,
    "utf8",
  );
  return (await getDraftRun(run.id)) ?? run;
}

export async function listDraftRuns(bibleId?: string): Promise<DraftRun[]> {
  const all = (await load()).draftRuns;
  const filtered = bibleId ? all.filter((r) => r.bibleId === bibleId) : all;
  return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getSceneDraft(id: string): Promise<SceneDraft | null> {
  return (await load()).sceneDrafts.find((d) => d.id === id) ?? null;
}

export async function getSceneDraftByKey(
  key: string,
): Promise<SceneDraft | null> {
  return (
    (await load()).sceneDrafts.find((d) => d.idempotencyKey === key) ?? null
  );
}

export async function getChapterDraftByKey(
  key: string,
): Promise<ChapterDraft | null> {
  return (
    (await load()).chapterDrafts.find((d) => d.idempotencyKey === key) ?? null
  );
}

export async function saveSceneDraft(draft: SceneDraft): Promise<SceneDraft> {
  const store = await load();
  store.sceneDrafts = upsertByIdOrKey(store.sceneDrafts, draft).slice(0, 500);
  await save(store);
  await fs.writeFile(
    path.join(ROOT, "drafts", `${draft.id}.json`),
    `${JSON.stringify(draft, null, 2)}\n`,
    "utf8",
  );
  return (await getSceneDraft(draft.id)) ?? draft;
}

export async function listSceneDrafts(bibleId?: string): Promise<SceneDraft[]> {
  const all = (await load()).sceneDrafts;
  const filtered = bibleId ? all.filter((d) => d.bibleId === bibleId) : all;
  return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getChapterDraft(id: string): Promise<ChapterDraft | null> {
  return (await load()).chapterDrafts.find((d) => d.id === id) ?? null;
}

export async function saveChapterDraft(
  draft: ChapterDraft,
): Promise<ChapterDraft> {
  const store = await load();
  store.chapterDrafts = upsertByIdOrKey(store.chapterDrafts, draft).slice(
    0,
    200,
  );
  await save(store);
  await fs.writeFile(
    path.join(ROOT, "chapter-drafts", `${draft.id}.json`),
    `${JSON.stringify(draft, null, 2)}\n`,
    "utf8",
  );
  return (await getChapterDraft(draft.id)) ?? draft;
}

export async function listChapterDrafts(
  bibleId?: string,
): Promise<ChapterDraft[]> {
  const all = (await load()).chapterDrafts;
  const filtered = bibleId ? all.filter((d) => d.bibleId === bibleId) : all;
  return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Test helper — wipe Stage 4 store */
export async function __resetBooksStage4Store(): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  await fs.writeFile(
    STORE,
    `${JSON.stringify(
      { version: 1, draftRuns: [], sceneDrafts: [], chapterDrafts: [] },
      null,
      2,
    )}\n`,
    "utf8",
  );
}
