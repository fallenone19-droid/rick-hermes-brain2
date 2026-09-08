/**
 * Stage 5 persistence — editorial runs / edit proposals.
 * Canonical store under .hermes/memory/books/ — Obsidian is projection only.
 * Mirrors Stage 4 drafting-persistence patterns.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { EditorialRun, EditProposal } from "./stage5-contracts";

const ROOT = path.join(process.cwd(), ".hermes", "memory", "books");
const STORE = path.join(ROOT, "stage5-store.json");

type Store = {
  version: 1;
  editorialRuns: EditorialRun[];
  editProposals: EditProposal[];
};

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE, "utf8");
    const parsed = JSON.parse(raw) as Store;
    return {
      version: 1,
      editorialRuns: parsed.editorialRuns ?? [],
      editProposals: parsed.editProposals ?? [],
    };
  } catch {
    return { version: 1, editorialRuns: [], editProposals: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  for (const dir of ["editorial-runs", "edit-proposals"]) {
    await fs.mkdir(path.join(ROOT, dir), { recursive: true });
  }
  await fs.writeFile(STORE, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function loadStage5Store(): Promise<Store> {
  return load();
}

export async function saveStage5Store(store: Store): Promise<void> {
  await save(store);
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

export async function getEditorialRun(id: string): Promise<EditorialRun | null> {
  return (await load()).editorialRuns.find((r) => r.id === id) ?? null;
}

export async function saveEditorialRun(run: EditorialRun): Promise<EditorialRun> {
  const store = await load();
  store.editorialRuns = upsertById(store.editorialRuns, run).slice(0, 200);
  await save(store);
  await fs.writeFile(
    path.join(ROOT, "editorial-runs", `${run.id}.json`),
    `${JSON.stringify(run, null, 2)}\n`,
    "utf8",
  );
  return (await getEditorialRun(run.id)) ?? run;
}

export async function listRuns(bibleId?: string): Promise<EditorialRun[]> {
  const all = (await load()).editorialRuns;
  const filtered = bibleId ? all.filter((r) => r.bibleId === bibleId) : all;
  return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getEditProposal(id: string): Promise<EditProposal | null> {
  return (await load()).editProposals.find((p) => p.id === id) ?? null;
}

export async function saveEditProposal(
  proposal: EditProposal,
): Promise<EditProposal> {
  const store = await load();
  store.editProposals = upsertById(store.editProposals, proposal).slice(
    0,
    1000,
  );
  await save(store);
  await fs.writeFile(
    path.join(ROOT, "edit-proposals", `${proposal.id}.json`),
    `${JSON.stringify(proposal, null, 2)}\n`,
    "utf8",
  );
  return (await getEditProposal(proposal.id)) ?? proposal;
}

export async function listProposals(opts?: {
  bibleId?: string;
  runId?: string;
}): Promise<EditProposal[]> {
  const all = (await load()).editProposals;
  const filtered = all.filter(
    (p) =>
      (!opts?.bibleId || p.bibleId === opts.bibleId) &&
      (!opts?.runId || p.runId === opts.runId),
  );
  return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Test helper — wipe Stage 5 store */
export async function __resetStage5Store(): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  await fs.writeFile(
    STORE,
    `${JSON.stringify(
      { version: 1, editorialRuns: [], editProposals: [] },
      null,
      2,
    )}\n`,
    "utf8",
  );
}
