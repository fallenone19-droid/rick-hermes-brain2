import fs from "node:fs/promises";
import path from "node:path";
import type { CodingProject } from "@/lib/rick-coding/types";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-coding.json",
);

type Store = { version: 1; projects: CodingProject[] };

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

export function createCodingProject(opts: {
  seedIdea: string;
  lane?: string;
}): CodingProject {
  const now = new Date().toISOString();
  return {
    id: `cp_${Date.now().toString(36)}`,
    stage: "idea",
    seedIdea: opts.seedIdea.trim(),
    lane: opts.lane,
    requirements: [],
    competitors: [],
    createdAt: now,
    updatedAt: now,
  };
}

export async function saveCodingProject(
  project: CodingProject,
): Promise<CodingProject> {
  const store = await load();
  const idx = store.projects.findIndex((p) => p.id === project.id);
  const next = { ...project, updatedAt: new Date().toISOString() };
  if (idx >= 0) store.projects[idx] = next;
  else store.projects.push(next);
  await save(store);
  return next;
}

export async function getCodingProject(
  id: string,
): Promise<CodingProject | null> {
  const store = await load();
  return store.projects.find((p) => p.id === id) ?? null;
}

export async function listCodingProjects(): Promise<CodingProject[]> {
  const store = await load();
  return store.projects;
}

export async function requireCodingProject(id: string): Promise<CodingProject> {
  const p = await getCodingProject(id);
  if (!p) throw new Error(`Coding project not found: ${id}`);
  return p;
}
