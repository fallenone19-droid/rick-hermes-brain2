/**
 * Execution persistence — survives restart.
 * TI-C2B: NEW writes go to tenants/{id}/ or legacy-unbound/ — never flat shared.
 */
import {
  readC2bHermesText,
  writeC2bHermesText,
  type C2bHermesWriteOpts,
} from "@/lib/rick-tenant-isolation-propagation/c2b-hermes-io";
import type {
  ArtifactRecord,
  ExecutionRequest,
  ExecutionResult,
  FileChangeRecord,
  ToolReliabilityStat,
} from "./types";

const REL = "execution/store.json";
const COMPONENT = "execution_store" as const;

type Store = {
  version: 1;
  requests: ExecutionRequest[];
  results: ExecutionResult[];
  fileChanges: FileChangeRecord[];
  artifacts: ArtifactRecord[];
  reliability: ToolReliabilityStat[];
  processedKeys: string[];
  orphanRecoveries: Array<{ resultId: string; at: string; action: string }>;
};

let activeOpts: C2bHermesWriteOpts = { allowLegacyUnbound: true };

export function setExecutionDurableTenantOpts(opts: C2bHermesWriteOpts): void {
  activeOpts = opts;
}

async function load(): Promise<Store> {
  const hit = await readC2bHermesText(REL, COMPONENT, activeOpts);
  if (!hit) {
    return {
      version: 1,
      requests: [],
      results: [],
      fileChanges: [],
      artifacts: [],
      reliability: [],
      processedKeys: [],
      orphanRecoveries: [],
    };
  }
  try {
    const p = JSON.parse(hit.text) as Store;
    return {
      version: 1,
      requests: p.requests ?? [],
      results: p.results ?? [],
      fileChanges: p.fileChanges ?? [],
      artifacts: p.artifacts ?? [],
      reliability: p.reliability ?? [],
      processedKeys: p.processedKeys ?? [],
      orphanRecoveries: p.orphanRecoveries ?? [],
    };
  } catch {
    return {
      version: 1,
      requests: [],
      results: [],
      fileChanges: [],
      artifacts: [],
      reliability: [],
      processedKeys: [],
      orphanRecoveries: [],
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

export function newExecId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function saveRequest(
  req: ExecutionRequest,
): Promise<ExecutionRequest> {
  const store = await load();
  store.requests.push(req);
  await save(store);
  return req;
}

export async function getRequest(
  id: string,
): Promise<ExecutionRequest | null> {
  return (await load()).requests.find((r) => r.id === id) ?? null;
}

export async function saveResult(
  result: ExecutionResult,
): Promise<ExecutionResult> {
  const store = await load();
  store.results.push(result);
  await save(store);
  return result;
}

export async function updateResult(
  id: string,
  patch: Partial<ExecutionResult>,
): Promise<ExecutionResult | null> {
  const store = await load();
  const r = store.results.find((x) => x.id === id);
  if (!r) return null;
  Object.assign(r, patch);
  await save(store);
  return r;
}

export async function listResults(filter?: {
  taskId?: string;
  status?: ExecutionResult["status"];
}): Promise<ExecutionResult[]> {
  return (await load()).results.filter((r) => {
    if (filter?.taskId && r.taskId !== filter.taskId) return false;
    if (filter?.status && r.status !== filter.status) return false;
    return true;
  });
}

export async function getResult(
  id: string,
): Promise<ExecutionResult | null> {
  return (await load()).results.find((r) => r.id === id) ?? null;
}

export async function appendFileChange(
  change: FileChangeRecord,
): Promise<void> {
  const store = await load();
  store.fileChanges.push(change);
  await save(store);
}

export async function listFileChanges(): Promise<FileChangeRecord[]> {
  return (await load()).fileChanges;
}

export async function saveArtifact(
  art: ArtifactRecord,
): Promise<ArtifactRecord> {
  const store = await load();
  store.artifacts.push(art);
  await save(store);
  return art;
}

export async function listArtifacts(): Promise<ArtifactRecord[]> {
  return (await load()).artifacts;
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

export async function recordReliability(opts: {
  tool: string;
  taskType: string;
  workflow: string;
  ok: boolean;
  timeout?: boolean;
  reason?: string;
}): Promise<ToolReliabilityStat> {
  const store = await load();
  let row = store.reliability.find(
    (r) =>
      r.tool === opts.tool &&
      r.taskType === opts.taskType &&
      r.workflow === opts.workflow,
  );
  if (!row) {
    row = {
      tool: opts.tool,
      taskType: opts.taskType,
      workflow: opts.workflow,
      successCount: 0,
      failureCount: 0,
      timeoutCount: 0,
      recentFailureReasons: [],
      updatedAt: new Date().toISOString(),
    };
    store.reliability.push(row);
  }
  if (opts.timeout) row.timeoutCount += 1;
  else if (opts.ok) row.successCount += 1;
  else {
    row.failureCount += 1;
    if (opts.reason) {
      row.recentFailureReasons = [
        opts.reason,
        ...row.recentFailureReasons,
      ].slice(0, 10);
    }
  }
  row.updatedAt = new Date().toISOString();
  await save(store);
  return row;
}

export async function listReliability(): Promise<ToolReliabilityStat[]> {
  return (await load()).reliability;
}

/** Mark in-progress SUCCESS-pending orphans as FAILED safely on restart. */
export async function recoverOrphanedExecutions(): Promise<{
  recovered: number;
  actions: string[];
}> {
  const store = await load();
  const actions: string[] = [];
  let recovered = 0;
  // Results missing completedAt shouldn't exist; treat PARTIAL with no verification as orphans if started long ago
  for (const r of store.results) {
    if (
      (r as ExecutionResult & { orphan?: boolean }).orphan ||
      (r.status as string) === "RUNNING"
    ) {
      r.status = "FAILED";
      r.errorCategory = "ENVIRONMENT_FAILURE";
      r.stderrSummary = (r.stderrSummary ?? "") + " [ORPHAN_RECOVERED]";
      store.orphanRecoveries.push({
        resultId: r.id,
        at: new Date().toISOString(),
        action: "marked_FAILED",
      });
      actions.push(`orphan ${r.id} → FAILED`);
      recovered += 1;
    }
  }
  // Also scan for incomplete requests without matching completed result
  for (const req of store.requests) {
    const hasDone = store.results.some(
      (r) =>
        r.requestId === req.id &&
        ["SUCCESS", "FAILED", "TIMEOUT", "BLOCKED", "VERIFICATION_FAILED", "PARTIAL", "APPROVAL_REQUIRED"].includes(
          r.status,
        ),
    );
    if (!hasDone) {
      const orphan: ExecutionResult = {
        id: newExecId("res"),
        requestId: req.id,
        taskId: req.taskId,
        startedAt: req.createdAt,
        completedAt: new Date().toISOString(),
        status: "FAILED",
        changedFiles: [],
        createdArtifacts: [],
        verification: { passed: false, checks: [] },
        retryCount: 0,
        errorCategory: "ENVIRONMENT_FAILURE",
        stderrSummary: "ORPHAN_RECOVERED — incomplete execution after restart",
        mode: req.mode ?? "APPLY_LOCAL",
        durationMs: 0,
      };
      store.results.push(orphan);
      store.orphanRecoveries.push({
        resultId: orphan.id,
        at: new Date().toISOString(),
        action: "synthesized_FAILED",
      });
      actions.push(`incomplete request ${req.id} → FAILED result`);
      recovered += 1;
    }
  }
  await save(store);
  return { recovered, actions };
}

/** Test helper */
export async function __resetExecutionStore(): Promise<void> {
  activeOpts = { allowLegacyUnbound: true };
  await save({
    version: 1,
    requests: [],
    results: [],
    fileChanges: [],
    artifacts: [],
    reliability: [],
    processedKeys: [],
    orphanRecoveries: [],
  });
}
