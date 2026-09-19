/**
 * Software Factory persistence — survives restart for resume.
 * TI-C2B: NEW writes go to tenants/{id}/ or legacy-unbound/ — never flat shared.
 */
import {
  readC2bHermesText,
  writeC2bHermesText,
} from "@/lib/rick-tenant-isolation-propagation/c2b-hermes-io";
import type { FactoryEvent, Milestone, SoftwareProject } from "./types";
import {
  getFactoryDurableTenantOpts,
  resetFactoryDurableTenantOpts,
  setFactoryDurableTenantOpts,
} from "./c2b-opts";

export { setFactoryDurableTenantOpts };

const REL = "software-factory/store.json";
const COMPONENT = "software_factory_store" as const;

type Store = {
  version: 1;
  projects: SoftwareProject[];
  milestones: Milestone[];
  processedKeys: string[];
  scoutPrototypeCounts: Record<string, number>;
  factoryRunsByDay: Record<string, number>;
};

async function load(): Promise<Store> {
  const opts = getFactoryDurableTenantOpts();
  const hit = await readC2bHermesText(REL, COMPONENT, opts);
  if (!hit) {
    return {
      version: 1,
      projects: [],
      milestones: [],
      processedKeys: [],
      scoutPrototypeCounts: {},
      factoryRunsByDay: {},
    };
  }
  try {
    const p = JSON.parse(hit.text) as Store;
    return {
      version: 1,
      projects: p.projects ?? [],
      milestones: p.milestones ?? [],
      processedKeys: p.processedKeys ?? [],
      scoutPrototypeCounts: p.scoutPrototypeCounts ?? {},
      factoryRunsByDay: p.factoryRunsByDay ?? {},
    };
  } catch {
    return {
      version: 1,
      projects: [],
      milestones: [],
      processedKeys: [],
      scoutPrototypeCounts: {},
      factoryRunsByDay: {},
    };
  }
}

async function save(store: Store): Promise<void> {
  const opts = getFactoryDurableTenantOpts();
  await writeC2bHermesText(
    REL,
    COMPONENT,
    `${JSON.stringify(store, null, 2)}\n`,
    opts,
  );
}

export function newFactoryId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function saveProject(
  project: SoftwareProject,
): Promise<SoftwareProject> {
  const store = await load();
  const i = store.projects.findIndex((p) => p.id === project.id);
  if (i >= 0) store.projects[i] = project;
  else store.projects.push(project);
  await save(store);
  return project;
}

export async function getProject(
  id: string,
): Promise<SoftwareProject | null> {
  return (await load()).projects.find((p) => p.id === id) ?? null;
}

export async function listProjects(): Promise<SoftwareProject[]> {
  return (await load()).projects;
}

export async function saveMilestone(m: Milestone): Promise<Milestone> {
  const store = await load();
  const i = store.milestones.findIndex((x) => x.id === m.id);
  if (i >= 0) store.milestones[i] = m;
  else store.milestones.push(m);
  await save(store);
  return m;
}

export async function listMilestones(
  projectId?: string,
): Promise<Milestone[]> {
  return (await load()).milestones.filter((m) =>
    projectId ? m.projectId === projectId : true,
  );
}

export async function getMilestone(
  id: string,
): Promise<Milestone | null> {
  return (await load()).milestones.find((m) => m.id === id) ?? null;
}

export async function wasProcessed(key: string): Promise<boolean> {
  return (await load()).processedKeys.includes(key);
}

export async function markProcessed(key: string): Promise<void> {
  const store = await load();
  if (!store.processedKeys.includes(key)) {
    store.processedKeys.push(key);
    await save(store);
  }
}

export async function assertFactoryDayBudget(
  max: number,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const store = await load();
  const day = new Date().toISOString().slice(0, 10);
  const n = store.factoryRunsByDay[day] ?? 0;
  if (n >= max) {
    return {
      ok: false,
      reason: `FACTORY_DAY_BUDGET_EXHAUSTED (${n}/${max})`,
    };
  }
  return { ok: true };
}

export async function consumeFactoryDayRun(): Promise<void> {
  const store = await load();
  const day = new Date().toISOString().slice(0, 10);
  store.factoryRunsByDay[day] = (store.factoryRunsByDay[day] ?? 0) + 1;
  await save(store);
}

export async function assertScoutPrototypeBudget(
  scoutRunId: string,
  max: number,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const store = await load();
  const n = store.scoutPrototypeCounts[scoutRunId] ?? 0;
  if (n >= max) {
    return {
      ok: false,
      reason: `SCOUT_PROTOTYPE_BUDGET_EXHAUSTED (${n}/${max}) for ${scoutRunId}`,
    };
  }
  return { ok: true };
}

export async function consumeScoutPrototype(
  scoutRunId: string,
): Promise<void> {
  const store = await load();
  store.scoutPrototypeCounts[scoutRunId] =
    (store.scoutPrototypeCounts[scoutRunId] ?? 0) + 1;
  await save(store);
}

export async function __resetFactoryStore(): Promise<void> {
  resetFactoryDurableTenantOpts();
  await save({
    version: 1,
    projects: [],
    milestones: [],
    processedKeys: [],
    scoutPrototypeCounts: {},
    factoryRunsByDay: {},
  });
}

export type { FactoryEvent };
