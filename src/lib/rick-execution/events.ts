/**
 * Execution Control Deck events.
 * TI-C2B: NEW emits go to tenants/{id}/ or legacy-unbound/ — never flat shared.
 */
import {
  appendC2bHermesLine,
  readC2bHermesText,
  writeC2bHermesText,
  type C2bHermesWriteOpts,
} from "@/lib/rick-tenant-isolation-propagation/c2b-hermes-io";
import { redactSecretsInText, scrubKnownEnvSecrets } from "@/lib/rick-cyber/redact";
import { reportProgress } from "@/lib/rick-core/progress";
import { newExecId } from "./persistence";
import type { ExecutionEvent, ExecutionEventKind } from "./types";

const REL = "execution/events.jsonl";
/** execution_events shares execution_store partition component */
const COMPONENT = "execution_store" as const;

let activeOpts: C2bHermesWriteOpts = { allowLegacyUnbound: true };

export function setExecutionEventsDurableTenantOpts(
  opts: C2bHermesWriteOpts,
): void {
  activeOpts = opts;
}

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
  await appendC2bHermesLine(
    REL,
    COMPONENT,
    `${JSON.stringify(event)}\n`,
    { ...activeOpts, surface: "execution_events" },
  );
  if (event.significance !== "routine") {
    await reportProgress(event.message, { phase: "EXECUTION" });
  }
  return event;
}

export async function listExecutionEvents(
  limit = 50,
): Promise<ExecutionEvent[]> {
  try {
    const hit = await readC2bHermesText(REL, COMPONENT, {
      ...activeOpts,
      surface: "execution_events",
    });
    if (!hit) return [];
    return hit.text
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
  activeOpts = { allowLegacyUnbound: true };
  await writeC2bHermesText(REL, COMPONENT, "", {
    ...activeOpts,
    surface: "execution_events",
  });
}
