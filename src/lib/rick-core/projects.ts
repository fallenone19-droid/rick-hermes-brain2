/**
 * Phase 0 — project entity registry.
 * Projects are first-class state (not only IDs hanging off tasks/memory).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { RickError } from "@/lib/rick-core/errors";

export type RickProjectStatus = "active" | "paused" | "done" | "archived";

export type RickProject = {
  id: string;
  name: string;
  lane?: string;
  phase?: string;
  status: RickProjectStatus;
  summary?: string;
  createdAt: string;
  updatedAt: string;
};

type ProjectStore = { version: 1; projects: RickProject[] };

const PROJECTS_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-projects.json",
);

async function load(): Promise<ProjectStore> {
  try {
    const raw = await fs.readFile(PROJECTS_PATH, "utf8");
    const parsed = JSON.parse(raw) as ProjectStore;
    return { version: 1, projects: parsed.projects ?? [] };
  } catch {
    return { version: 1, projects: [] };
  }
}

async function save(store: ProjectStore): Promise<void> {
  await fs.mkdir(path.dirname(PROJECTS_PATH), { recursive: true });
  await fs.writeFile(PROJECTS_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function createProject(input: {
  name: string;
  lane?: string;
  phase?: string;
  summary?: string;
  id?: string;
}): Promise<RickProject> {
  const store = await load();
  const now = new Date().toISOString();
  const id =
    input.id?.trim() ||
    `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  if (store.projects.some((p) => p.id === id)) {
    throw new RickError("ALREADY_EXISTS", `Project already exists: ${id}`, { id });
  }
  const project: RickProject = {
    id,
    name: input.name.trim(),
    lane: input.lane,
    phase: input.phase ?? "PHASE 0",
    status: "active",
    summary: input.summary,
    createdAt: now,
    updatedAt: now,
  };
  store.projects.push(project);
  await save(store);
  return project;
}

export async function getProject(id: string): Promise<RickProject | null> {
  const store = await load();
  return store.projects.find((p) => p.id === id) ?? null;
}

export async function listProjects(filter?: {
  status?: RickProjectStatus;
  lane?: string;
}): Promise<RickProject[]> {
  const store = await load();
  return store.projects.filter((p) => {
    if (filter?.status && p.status !== filter.status) return false;
    if (filter?.lane && p.lane !== filter.lane) return false;
    return true;
  });
}

export async function updateProject(
  id: string,
  patch: Partial<
    Pick<RickProject, "name" | "lane" | "phase" | "status" | "summary">
  >,
): Promise<RickProject | null> {
  const store = await load();
  const project = store.projects.find((p) => p.id === id);
  if (!project) return null;
  Object.assign(project, patch, { updatedAt: new Date().toISOString() });
  await save(store);
  return project;
}

export function projectsContextBlock(projects: RickProject[]): string {
  const active = projects.filter((p) => p.status === "active" || p.status === "paused");
  if (!active.length) return "## Projects\n(none active)";
  return [
    "## Projects",
    ...active.map(
      (p) =>
        `- ${p.id} [${p.status}] ${p.name}${p.lane ? ` · ${p.lane}` : ""}${p.phase ? ` · ${p.phase}` : ""}`,
    ),
  ].join("\n");
}
