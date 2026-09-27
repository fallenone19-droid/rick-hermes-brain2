import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import type { OpportunityProject } from "@/lib/rick-opportunity/types";
import {
  withOpportunityJsonLockAsync,
  opportunityJsonLockPath,
  tryRecoverStaleOpportunityJsonLock,
} from "@/lib/rick-opportunity/opportunity-json-lock";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-opportunity.json",
);

type Store = { version: 1; projects: OpportunityProject[] };

export function getOpportunityStorePath(): string {
  return STORE_PATH;
}

export function getOpportunityStoreLockPath(): string {
  return opportunityJsonLockPath(STORE_PATH);
}

export { tryRecoverStaleOpportunityJsonLock, opportunityJsonLockPath };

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

export function createOpportunityProject(opts: {
  seedQuestion: string;
  lane?: string;
}): OpportunityProject {
  const now = new Date().toISOString();
  return {
    id: `op_${Date.now().toString(36)}`,
    stage: "scan",
    seedQuestion: opts.seedQuestion.trim(),
    lane: opts.lane,
    createdAt: now,
    updatedAt: now,
  };
}

export async function saveOpportunityProject(
  project: OpportunityProject,
): Promise<OpportunityProject> {
  return withOpportunityJsonLockAsync(STORE_PATH, async () => {
    const store = await load();
    const idx = store.projects.findIndex((p) => p.id === project.id);
    let next: OpportunityProject = {
      ...project,
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) {
      const prev = store.projects[idx];
      // Fail-closed field preservation: never silently strip intake metadata.
      if (prev?.intake && next.intake === undefined) {
        next = { ...next, intake: prev.intake };
      }
      store.projects[idx] = next;
    } else {
      store.projects.push(next);
    }
    await save(store);
    return next;
  });
}

export async function getOpportunityProject(
  id: string,
): Promise<OpportunityProject | null> {
  const store = await load();
  return store.projects.find((p) => p.id === id) ?? null;
}

export async function listOpportunityProjects(): Promise<OpportunityProject[]> {
  const store = await load();
  return store.projects;
}

export async function requireOpportunityProject(
  id: string,
): Promise<OpportunityProject> {
  const p = await getOpportunityProject(id);
  if (!p) throw new Error(`Opportunity project not found: ${id}`);
  return p;
}

/** Test/helper: whether the lock file currently exists. */
export function opportunityStoreLockExists(): boolean {
  return existsSync(getOpportunityStoreLockPath());
}
