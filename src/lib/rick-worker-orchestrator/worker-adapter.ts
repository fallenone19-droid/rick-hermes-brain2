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

export async function selectCompatibleAdapter(
  req: LaunchRequest,
  preferredIds?: string[],
  /** Providers that already failed this task. Never picked again, not even by the "any adapter" pass. */
  excludeIds?: ReadonlySet<string>,
): Promise<WorkerAdapter | null> {
  const order =
    preferredIds && preferredIds.length
      ? preferredIds
      : [...registry.keys()];
  for (const id of order) {
    const a = registry.get(id);
    if (!a || excludeIds?.has(id)) continue;
    if (await a.canHandle(req)) return a;
  }
  // Fallback: any registered that can handle
  for (const a of registry.values()) {
    if (excludeIds?.has(a.id)) continue;
    if (await a.canHandle(req)) return a;
  }
  return null;
}
