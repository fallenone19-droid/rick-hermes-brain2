import fs from "node:fs/promises";
import path from "node:path";
import type { VideoProject } from "@/lib/rick-video/types";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-videos.json",
);

type Store = { version: 1; projects: VideoProject[] };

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

export function createVideoProject(opts: {
  seedIdea: string;
  lane?: string;
}): VideoProject {
  const now = new Date().toISOString();
  return {
    id: `vp_${Date.now().toString(36)}`,
    stage: "discovery",
    seedIdea: opts.seedIdea.trim(),
    lane: opts.lane,
    discovery: [],
    niches: [],
    scriptBeats: [],
    characters: [],
    scenes: [],
    storyboard: [],
    assets: [],
    clips: [],
    createdAt: now,
    updatedAt: now,
  };
}

export async function saveVideoProject(
  project: VideoProject,
): Promise<VideoProject> {
  const store = await load();
  const idx = store.projects.findIndex((p) => p.id === project.id);
  const next = { ...project, updatedAt: new Date().toISOString() };
  if (idx >= 0) store.projects[idx] = next;
  else store.projects.push(next);
  await save(store);
  return next;
}

export async function getVideoProject(
  id: string,
): Promise<VideoProject | null> {
  const store = await load();
  return store.projects.find((p) => p.id === id) ?? null;
}

export async function listVideoProjects(): Promise<VideoProject[]> {
  const store = await load();
  return store.projects;
}

export async function requireVideoProject(id: string): Promise<VideoProject> {
  const p = await getVideoProject(id);
  if (!p) throw new Error(`Video project not found: ${id}`);
  return p;
}
