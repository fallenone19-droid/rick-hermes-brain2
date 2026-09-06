import fs from "node:fs/promises";
import path from "node:path";
import type { RepurposeProject, SourceRef } from "@/lib/rick-repurpose/types";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-repurpose.json",
);

type Store = { version: 1; projects: RepurposeProject[] };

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

export function createRepurposeProject(source: SourceRef): RepurposeProject {
  const now = new Date().toISOString();
  return {
    id: `rp_${Date.now().toString(36)}`,
    stage: "ingest",
    source,
    shorts: [],
    tiktok: [],
    facebook: [],
    quotes: [],
    pinterest: [],
    createdAt: now,
    updatedAt: now,
  };
}

export async function saveRepurposeProject(
  project: RepurposeProject,
): Promise<RepurposeProject> {
  const store = await load();
  const idx = store.projects.findIndex((p) => p.id === project.id);
  const next = { ...project, updatedAt: new Date().toISOString() };
  if (idx >= 0) store.projects[idx] = next;
  else store.projects.push(next);
  await save(store);
  return next;
}

export async function getRepurposeProject(
  id: string,
): Promise<RepurposeProject | null> {
  const store = await load();
  return store.projects.find((p) => p.id === id) ?? null;
}

export async function listRepurposeProjects(): Promise<RepurposeProject[]> {
  const store = await load();
  return store.projects;
}

export async function requireRepurposeProject(
  id: string,
): Promise<RepurposeProject> {
  const p = await getRepurposeProject(id);
  if (!p) throw new Error(`Repurpose project not found: ${id}`);
  return p;
}
