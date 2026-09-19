/**
 * Worker persistence + crash recovery.
 * TI-C2B: NEW writes go to tenants/{id}/ or legacy-unbound/ — never flat shared.
 */
import {
  readC2bHermesText,
  writeC2bHermesText,
  type C2bHermesWriteOpts,
} from "@/lib/rick-tenant-isolation-propagation/c2b-hermes-io";
import { cloneDefaultWorkers } from "./registry";
import type {
  ManagerPauseState,
  WorkerCost,
  WorkerDefinition,
  WorkerReliabilitySample,
  WorkerResult,
  WorkerTask,
} from "./types";

const REL = "workers/store.json";
const COMPONENT = "worker_store" as const;

type Store = {
  version: 1;
  workers: WorkerDefinition[];
  tasks: WorkerTask[];
  results: WorkerResult[];
  reliability: WorkerReliabilitySample[];
  processedKeys: string[];
  pause: ManagerPauseState;
  routingPrefs: Record<string, string>; // taskKind -> preferred workerId
};

/** Active C2B binding for this module (default: explicit legacy-unbound NEW writes). */
let activeOpts: C2bHermesWriteOpts = { allowLegacyUnbound: true };

export function setWorkersDurableTenantOpts(opts: C2bHermesWriteOpts): void {
  activeOpts = opts;
}

export function getWorkersDurableTenantOpts(): C2bHermesWriteOpts {
  return activeOpts;
}

function emptyCost(): WorkerCost {
  return { runtimeMs: 0, apiCalls: 0, braveRequests: 0, notes: [] };
}

async function load(): Promise<Store> {
  const hit = await readC2bHermesText(REL, COMPONENT, activeOpts);
  if (!hit) {
    return {
      version: 1,
      workers: cloneDefaultWorkers(),
      tasks: [],
      results: [],
      reliability: [],
      processedKeys: [],
      pause: { paused: false, updatedAt: new Date().toISOString() },
      routingPrefs: {},
    };
  }
  try {
    const p = JSON.parse(hit.text) as Store;
    return {
      version: 1,
      workers: p.workers?.length ? p.workers : cloneDefaultWorkers(),
      tasks: p.tasks ?? [],
      results: p.results ?? [],
      reliability: p.reliability ?? [],
      processedKeys: p.processedKeys ?? [],
      pause: p.pause ?? { paused: false, updatedAt: new Date().toISOString() },
      routingPrefs: p.routingPrefs ?? {},
    };
  } catch {
    return {
      version: 1,
      workers: cloneDefaultWorkers(),
      tasks: [],
      results: [],
      reliability: [],
      processedKeys: [],
      pause: { paused: false, updatedAt: new Date().toISOString() },
      routingPrefs: {},
    };
  }
}

async function save(store: Store): Promise<void> {
  await writeC2bHermesText(
    REL,
    COMPONENT,
    `${JSON.stringify(store, null, 2)}\n`,
    activeOpts,
  );
}

export { emptyCost };

export async function listWorkers(): Promise<WorkerDefinition[]> {
  return (await load()).workers;
}

export async function getWorker(id: string): Promise<WorkerDefinition | null> {
  return (await load()).workers.find((w) => w.id === id) ?? null;
}

export async function saveWorker(worker: WorkerDefinition): Promise<void> {
  const store = await load();
  const i = store.workers.findIndex((w) => w.id === worker.id);
  if (i >= 0) store.workers[i] = worker;
  else store.workers.push(worker);
  await save(store);
}

export async function saveTask(task: WorkerTask): Promise<WorkerTask> {
  const store = await load();
  const i = store.tasks.findIndex((t) => t.id === task.id);
  if (i >= 0) store.tasks[i] = task;
  else store.tasks.push(task);
  await save(store);
  return task;
}

export async function getTask(id: string): Promise<WorkerTask | null> {
  return (await load()).tasks.find((t) => t.id === id) ?? null;
}

export async function listTasks(filter?: {
  status?: WorkerTask["status"] | WorkerTask["status"][];
  workerType?: WorkerTask["workerType"];
  projectId?: string;
}): Promise<WorkerTask[]> {
  return (await load()).tasks.filter((t) => {
    if (filter?.status) {
      const ss = Array.isArray(filter.status) ? filter.status : [filter.status];
      if (!ss.includes(t.status)) return false;
    }
    if (filter?.workerType && t.workerType !== filter.workerType) return false;
    if (filter?.projectId && t.projectId !== filter.projectId) return false;
    return true;
  });
}

export async function saveResult(result: WorkerResult): Promise<WorkerResult> {
  const store = await load();
  const i = store.results.findIndex((r) => r.id === result.id);
  if (i >= 0) store.results[i] = result;
  else store.results.push(result);
  await save(store);
  return result;
}

export async function getResult(id: string): Promise<WorkerResult | null> {
  return (await load()).results.find((r) => r.id === id) ?? null;
}

export async function listResults(): Promise<WorkerResult[]> {
  return (await load()).results;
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

export async function getPauseState(): Promise<ManagerPauseState> {
  return (await load()).pause;
}

export async function setPauseState(
  paused: boolean,
  reason?: string,
): Promise<ManagerPauseState> {
  const store = await load();
  store.pause = {
    paused,
    reason,
    updatedAt: new Date().toISOString(),
  };
  await save(store);
  return store.pause;
}

export async function getRoutingPref(taskKind: string): Promise<string | null> {
  return (await load()).routingPrefs[taskKind] ?? null;
}

export async function setRoutingPref(
  taskKind: string,
  workerId: string,
): Promise<void> {
  const store = await load();
  store.routingPrefs[taskKind] = workerId;
  await save(store);
}

export async function listReliability(): Promise<WorkerReliabilitySample[]> {
  return (await load()).reliability;
}

export async function recordReliabilityEvent(opts: {
  workerId: string;
  workerType: WorkerTask["workerType"];
  taskKind: string;
  outcome:
    | "success"
    | "failure"
    | "timeout"
    | "policyBlock"
    | "verificationReject";
}): Promise<WorkerReliabilitySample> {
  const store = await load();
  let sample = store.reliability.find(
    (r) => r.workerId === opts.workerId && r.taskKind === opts.taskKind,
  );
  if (!sample) {
    sample = {
      workerId: opts.workerId,
      workerType: opts.workerType,
      taskKind: opts.taskKind,
      success: 0,
      failure: 0,
      timeout: 0,
      policyBlock: 0,
      verificationReject: 0,
      sampleSize: 0,
      note: "Small sample — do not overclaim rates",
    };
    store.reliability.push(sample);
  }
  sample.sampleSize += 1;
  if (opts.outcome === "success") sample.success += 1;
  if (opts.outcome === "failure") sample.failure += 1;
  if (opts.outcome === "timeout") sample.timeout += 1;
  if (opts.outcome === "policyBlock") sample.policyBlock += 1;
  if (opts.outcome === "verificationReject") sample.verificationReject += 1;
  sample.note =
    sample.sampleSize < 10
      ? `Small sample (n=${sample.sampleSize}) — rates not statistically meaningful`
      : `n=${sample.sampleSize}`;
  await save(store);
  return sample;
}

export async function recoverOrphanedWorkerTasks(): Promise<{
  recovered: number;
}> {
  const store = await load();
  let recovered = 0;
  for (const t of store.tasks) {
    if (["ASSIGNED", "RUNNING", "WAITING"].includes(t.status)) {
      t.status = "FAILED";
      t.failureType = "ENVIRONMENT_FAILURE";
      t.updatedAt = new Date().toISOString();
      recovered += 1;
    }
  }
  for (const w of store.workers) {
    if (w.status === "BUSY") w.status = "AVAILABLE";
  }
  await save(store);
  return { recovered };
}

export async function __resetWorkersStore(): Promise<void> {
  activeOpts = { allowLegacyUnbound: true };
  await save({
    version: 1,
    workers: cloneDefaultWorkers(),
    tasks: [],
    results: [],
    reliability: [],
    processedKeys: [],
    pause: { paused: false, updatedAt: new Date().toISOString() },
    routingPrefs: {},
  });
}
