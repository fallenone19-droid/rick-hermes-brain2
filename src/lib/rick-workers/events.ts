/**
 * Control Deck worker events.
 * TI-C2B: NEW emits go to tenants/{id}/ or legacy-unbound/ — never flat shared.
 */
import {
  appendC2bHermesLine,
  readC2bHermesText,
  writeC2bHermesText,
  type C2bHermesWriteOpts,
} from "@/lib/rick-tenant-isolation-propagation/c2b-hermes-io";
import { redactSecretsInText } from "@/lib/rick-cyber/redact";
import { reportProgress } from "@/lib/rick-core/progress";
import { newWorkerId } from "./ids";

export type WorkerEventKind =
  | "WORKER_REGISTERED"
  | "WORKER_TASK_ASSIGNED"
  | "WORKER_TASK_STARTED"
  | "WORKER_TASK_COMPLETED"
  | "WORKER_TASK_FAILED"
  | "WORKER_TASK_REJECTED"
  | "WORKER_REASSIGNED"
  | "WORKER_STALLED"
  | "WORKER_RESULT_ACCEPTED"
  | "WORKER_RESULT_VERIFICATION_REQUIRED"
  | "NO_CAPABLE_WORKER"
  | "WORKER_PAUSE"
  | "WORKER_RESUME";

export type WorkerEvent = {
  id: string;
  kind: WorkerEventKind;
  at: string;
  workerId?: string;
  workerTaskId?: string;
  message: string;
  significance: "routine" | "notable" | "important";
};

const REL = "workers/events.jsonl";
const COMPONENT = "worker_events" as const;

let activeOpts: C2bHermesWriteOpts = { allowLegacyUnbound: true };

export function setWorkerEventsDurableTenantOpts(
  opts: C2bHermesWriteOpts,
): void {
  activeOpts = opts;
}

export async function emitWorkerEvent(input: {
  kind: WorkerEventKind;
  message: string;
  workerId?: string;
  workerTaskId?: string;
  significance?: WorkerEvent["significance"];
}): Promise<WorkerEvent> {
  const event: WorkerEvent = {
    id: newWorkerId("wevt"),
    kind: input.kind,
    at: new Date().toISOString(),
    workerId: input.workerId,
    workerTaskId: input.workerTaskId,
    message: redactSecretsInText(input.message),
    significance: input.significance ?? "routine",
  };
  await appendC2bHermesLine(
    REL,
    COMPONENT,
    `${JSON.stringify(event)}\n`,
    activeOpts,
  );
  if (event.significance !== "routine") {
    await reportProgress(event.message, { phase: "MULTI_AGENT_WORKERS" });
  }
  return event;
}

export async function listWorkerEvents(limit = 50): Promise<WorkerEvent[]> {
  try {
    const hit = await readC2bHermesText(REL, COMPONENT, activeOpts);
    if (!hit) return [];
    return hit.text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(-limit)
      .map((l) => JSON.parse(l) as WorkerEvent);
  } catch {
    return [];
  }
}

export async function __resetWorkerEvents(): Promise<void> {
  activeOpts = { allowLegacyUnbound: true };
  await writeC2bHermesText(REL, COMPONENT, "", activeOpts);
}
