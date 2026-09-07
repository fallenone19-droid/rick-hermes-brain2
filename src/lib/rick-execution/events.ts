/**
 * Execution Control Deck events.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { redactSecretsInText, scrubKnownEnvSecrets } from "@/lib/rick-cyber/redact";
import { reportProgress } from "@/lib/rick-core/progress";
import { newExecId } from "./persistence";
import type { ExecutionEvent, ExecutionEventKind } from "./types";

const EVENTS_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "execution",
  "events.jsonl",
);

export async function emitExecutionEvent(input: {
  kind: ExecutionEventKind;
  message: string;
  taskId?: string;
  requestId?: string;
  resultId?: string;
  significance?: ExecutionEvent["significance"];
}): Promise<ExecutionEvent> {
  const event: ExecutionEvent = {
    id: newExecId("eevt"),
    kind: input.kind,
    at: new Date().toISOString(),
    taskId: input.taskId,
    requestId: input.requestId,
    resultId: input.resultId,
    message: scrubKnownEnvSecrets(redactSecretsInText(input.message)),
    significance: input.significance ?? "routine",
  };
  await fs.mkdir(path.dirname(EVENTS_PATH), { recursive: true });
  await fs.appendFile(EVENTS_PATH, `${JSON.stringify(event)}\n`, "utf8");
  if (event.significance !== "routine") {
    await reportProgress(event.message, { phase: "EXECUTION" });
  }
  return event;
}

export async function listExecutionEvents(
  limit = 50,
): Promise<ExecutionEvent[]> {
  try {
    const raw = await fs.readFile(EVENTS_PATH, "utf8");
    return raw
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(-limit)
      .map((l) => JSON.parse(l) as ExecutionEvent);
  } catch {
    return [];
  }
}

export async function __resetExecutionEvents(): Promise<void> {
  await fs.mkdir(path.dirname(EVENTS_PATH), { recursive: true });
  await fs.writeFile(EVENTS_PATH, "", "utf8");
}
