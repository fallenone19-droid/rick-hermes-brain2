import fs from "node:fs/promises";
import path from "node:path";
import type { BookProject } from "@/lib/rick-books/legacy-types";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-books.json",
);

type Store = { version: 1; projects: BookProject[] };

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Store;
    return { version: 1, projects: parsed.projects ?? [] };
  } catch {
    return { version: 1, projects: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export function createBookProject(opts: {
  seedIdea: string;
  lane?: string;
}): BookProject {
  const now = new Date().toISOString();
  return {
    id: `bp_${Date.now().toString(36)}`,
    stage: "discovery",
    seedIdea: opts.seedIdea.trim(),
    lane: opts.lane,
    discovery: [],
    concepts: [],
    chapters: [],
    createdAt: now,
    updatedAt: now,
  };
}

export async function saveBookProject(project: BookProject): Promise<BookProject> {
  const store = await load();
  const idx = store.projects.findIndex((p) => p.id === project.id);
  const next = { ...project, updatedAt: new Date().toISOString() };
  if (idx >= 0) store.projects[idx] = next;
  else store.projects.push(next);
  await save(store);
  return next;
}

export async function getBookProject(id: string): Promise<BookProject | null> {
  const store = await load();
  return store.projects.find((p) => p.id === id) ?? null;
}

export async function listBookProjects(): Promise<BookProject[]> {
  const store = await load();
  return store.projects;
}

export async function requireBookProject(id: string): Promise<BookProject> {
  const p = await getBookProject(id);
  if (!p) throw new Error(`Book project not found: ${id}`);
  return p;
}
