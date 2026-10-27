import type {
  LaunchRequest,
  LaunchResult,
  ObserveResult,
  NormalizedWorkerResult,
  WorkerJob,
} from "./types";

/**
 * Generic worker adapter — scheduler must not know Cursor API details.
 */
export type WorkerAdapter = {
  id: string;
  provider: string;
  canHandle(req: LaunchRequest): boolean | Promise<boolean>;
  /** Optional: can this worker start right now? Not ready means the scheduler waits (no job, no failure, no fallback to another provider). */
  readiness?(req: LaunchRequest): Promise<{ ok: true } | { ok: false; reason: string }>;
  /** For one task: not now (its attempts for today are used, or the lane has had its share of the GPU). Such a task waits; it never falls to another worker. */
  taskReadiness?(task: { task_id: string; roadmap_item: string; title: string }): { ok: true } | { ok: false; reason: string };
  launch(req: LaunchRequest): Promise<LaunchResult>;
  observe(job: WorkerJob): Promise<ObserveResult>;
  reconcile(job: WorkerJob): Promise<ObserveResult>;
  cancel?(job: WorkerJob): Promise<{ ok: boolean; detail: string }>;
  normalizeResult(job: WorkerJob, observe: ObserveResult): NormalizedWorkerResult;
};

const registry = new Map<string, WorkerAdapter>();

export function registerWorkerAdapter(adapter: WorkerAdapter): void {
  registry.set(adapter.id, adapter);
}

export function getWorkerAdapter(id: string): WorkerAdapter | null {
  return registry.get(id) || null;
}

export function listWorkerAdapters(): WorkerAdapter[] {
  return [...registry.values()];
}

export function clearWorkerAdaptersForTests(): void {
  registry.clear();
}

/** Workers that run a fixed script on this PC and call no AI model. */
export const SCRIPTED_WORKER_IDS: ReadonlySet<string> = new Set(["local-process", "local-mock"]);

/** Workers chosen by the task, never by fallback: they run only when the preferred list names them. */
export const EXPLICIT_ONLY_WORKER_IDS: ReadonlySet<string> = new Set(["local-agent"]);

export async function selectCompatibleAdapter(
  req: LaunchRequest,
  preferredIds?: string[],
  /** Providers that already failed this task. Never picked again, not even by the "any adapter" pass. */
  excludeIds?: ReadonlySet<string>,
  /** When set, no other adapter is ever picked (the Pause names the lanes that may still start). */
  onlyIds?: readonly string[],
): Promise<WorkerAdapter | null> {
  const order =
    preferredIds && preferredIds.length
      ? preferredIds
      : [...registry.keys()];
  for (const id of order) {
    const a = registry.get(id);
    if (!a || excludeIds?.has(id) || (onlyIds && !onlyIds.includes(id))) continue;
    if (EXPLICIT_ONLY_WORKER_IDS.has(id) && !(preferredIds || []).includes(id)) continue;
    if (await a.canHandle(req)) return a;
  }
  // Fallback: any registered AI worker that can handle. The scripted stand-ins (local-process, local-mock) do no AI work, so they
  // are never a fallback: they run only when asked for by name (tests, opt-in). A security task once "ran" on one for an hour.
  for (const a of registry.values()) {
    if (excludeIds?.has(a.id) || (onlyIds && !onlyIds.includes(a.id))) continue;
    if (SCRIPTED_WORKER_IDS.has(a.id) && !(preferredIds || []).includes(a.id)) continue;
    if (EXPLICIT_ONLY_WORKER_IDS.has(a.id) && !(preferredIds || []).includes(a.id)) continue;
    if (await a.canHandle(req)) return a;
  }
  return null;
}
