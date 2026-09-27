import fs from "node:fs/promises";
import { openSync, closeSync, unlinkSync, mkdirSync } from "node:fs";
import path from "node:path";
import type { OpportunityProject } from "@/lib/rick-opportunity/types";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-opportunity.json",
);

type Store = { version: 1; projects: OpportunityProject[] };

function lockPath(): string {
  return `${STORE_PATH}.lock`;
}

function sleepSync(ms: number): void {
  const sab = new SharedArrayBuffer(4);
  const ia = new Int32Array(sab);
  Atomics.wait(ia, 0, 0, ms);
}

/** Exclusive lock shared with Control Center writers (same .lock beside JSON). */
async function withStoreLock<T>(fn: () => Promise<T>): Promise<T> {
  mkdirSync(path.dirname(STORE_PATH), { recursive: true });
  const started = Date.now();
  let fd: number | undefined;
  for (;;) {
    try {
      fd = openSync(lockPath(), "wx");
      break;
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      if (err.code !== "EEXIST") throw e;
      if (Date.now() - started > 8000) {
        throw new Error("opportunity store lock timeout");
      }
      sleepSync(15);
    }
  }
  try {
    return await fn();
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        /* ignore */
      }
      try {
        unlinkSync(lockPath());
      } catch {
        /* ignore */
      }
    }
  }
}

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
  return withStoreLock(async () => {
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
