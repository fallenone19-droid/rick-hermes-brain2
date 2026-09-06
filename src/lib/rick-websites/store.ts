import fs from "node:fs/promises";
import path from "node:path";
import type { WebsiteProject } from "@/lib/rick-websites/types";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-websites.json",
);

type Store = { version: 1; projects: WebsiteProject[] };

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

export function createWebsiteProject(opts: {
  seedIdea: string;
  lane?: string;
}): WebsiteProject {
  const now = new Date().toISOString();
  return {
    id: `wp_${Date.now().toString(36)}`,
    stage: "brief",
    seedIdea: opts.seedIdea.trim(),
    lane: opts.lane,
    createdAt: now,
    updatedAt: now,
  };
}

export async function saveWebsiteProject(
  project: WebsiteProject,
): Promise<WebsiteProject> {
  const store = await load();
  const idx = store.projects.findIndex((p) => p.id === project.id);
  const next = { ...project, updatedAt: new Date().toISOString() };
  if (idx >= 0) store.projects[idx] = next;
  else store.projects.push(next);
  await save(store);
  return next;
}

export async function getWebsiteProject(
  id: string,
): Promise<WebsiteProject | null> {
  const store = await load();
  return store.projects.find((p) => p.id === id) ?? null;
}

export async function listWebsiteProjects(): Promise<WebsiteProject[]> {
  const store = await load();
  return store.projects;
}

export async function requireWebsiteProject(
  id: string,
): Promise<WebsiteProject> {
  const p = await getWebsiteProject(id);
  if (!p) throw new Error(`Website project not found: ${id}`);
  return p;
}
