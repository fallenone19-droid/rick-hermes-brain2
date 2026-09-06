import fs from "node:fs/promises";
import path from "node:path";
import type { EtsyProject } from "@/lib/rick-etsy/types";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-etsy.json",
);

type Store = { version: 1; projects: EtsyProject[] };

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

export function createEtsyProject(opts: {
  seedIdea: string;
  lane?: string;
}): EtsyProject {
  const now = new Date().toISOString();
  return {
    id: `ep_${Date.now().toString(36)}`,
    stage: "research",
    seedIdea: opts.seedIdea.trim(),
    lane: opts.lane,
    createdAt: now,
    updatedAt: now,
  };
}

export async function saveEtsyProject(
  project: EtsyProject,
): Promise<EtsyProject> {
  const store = await load();
  const idx = store.projects.findIndex((p) => p.id === project.id);
  const next = { ...project, updatedAt: new Date().toISOString() };
  if (idx >= 0) store.projects[idx] = next;
  else store.projects.push(next);
  await save(store);
  return next;
}

export async function getEtsyProject(id: string): Promise<EtsyProject | null> {
  const store = await load();
  return store.projects.find((p) => p.id === id) ?? null;
}

export async function listEtsyProjects(): Promise<EtsyProject[]> {
  const store = await load();
  return store.projects;
}

export async function requireEtsyProject(id: string): Promise<EtsyProject> {
  const p = await getEtsyProject(id);
  if (!p) throw new Error(`Etsy project not found: ${id}`);
  return p;
}
