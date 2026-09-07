/**
 * Control Deck worker events.
 */
import fs from "node:fs/promises";
import path from "node:path";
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

const EVENTS_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "workers",
  "events.jsonl",
);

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
  await fs.mkdir(path.dirname(EVENTS_PATH), { recursive: true });
  await fs.appendFile(EVENTS_PATH, `${JSON.stringify(event)}\n`, "utf8");
  if (event.significance !== "routine") {
    await reportProgress(event.message, { phase: "MULTI_AGENT_WORKERS" });
  }
  return event;
}

export async function listWorkerEvents(limit = 50): Promise<WorkerEvent[]> {
  try {
    const raw = await fs.readFile(EVENTS_PATH, "utf8");
    return raw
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
  await fs.mkdir(path.dirname(EVENTS_PATH), { recursive: true });
  await fs.writeFile(EVENTS_PATH, "", "utf8");
}
