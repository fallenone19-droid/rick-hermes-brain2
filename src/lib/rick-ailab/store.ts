import fs from "node:fs/promises";
import path from "node:path";
import type { AiLabProject } from "@/lib/rick-ailab/types";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-ailab.json",
);

type Store = { version: 1; projects: AiLabProject[] };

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

export function createAiLabProject(opts: {
  seed: string;
  domain?: string;
}): AiLabProject {
  const now = new Date().toISOString();
  return {
    id: `al_${Date.now().toString(36)}`,
    stage: "problem",
    seed: opts.seed.trim(),
    domain: opts.domain,
    createdAt: now,
    updatedAt: now,
  };
}

export async function saveAiLabProject(
  project: AiLabProject,
): Promise<AiLabProject> {
  const store = await load();
  const idx = store.projects.findIndex((p) => p.id === project.id);
  const next = { ...project, updatedAt: new Date().toISOString() };
  if (idx >= 0) store.projects[idx] = next;
  else store.projects.push(next);
  await save(store);
  return next;
}

export async function getAiLabProject(
  id: string,
): Promise<AiLabProject | null> {
  const store = await load();
  return store.projects.find((p) => p.id === id) ?? null;
}

export async function listAiLabProjects(): Promise<AiLabProject[]> {
  const store = await load();
  return store.projects;
}

export async function requireAiLabProject(id: string): Promise<AiLabProject> {
  const p = await getAiLabProject(id);
  if (!p) throw new Error(`AI Lab project not found: ${id}`);
  return p;
}
