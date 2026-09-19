/**
 * Software Factory Control Deck events.
 * TI-C2B: NEW emits go to tenants/{id}/ or legacy-unbound/ — never flat shared.
 * Binding opts are shared with persistence (c2b-opts) so store + events never drift.
 */
import {
  appendC2bHermesLine,
  readC2bHermesText,
  writeC2bHermesText,
  type C2bHermesWriteOpts,
} from "@/lib/rick-tenant-isolation-propagation/c2b-hermes-io";
import { redactSecretsInText } from "@/lib/rick-cyber/redact";
import { reportProgress } from "@/lib/rick-core/progress";
import {
  getFactoryDurableTenantOpts,
  resetFactoryDurableTenantOpts,
  setFactoryDurableTenantOpts,
} from "./c2b-opts";
import { newFactoryId } from "./persistence";
import type { FactoryEvent, FactoryEventKind } from "./types";

const REL = "software-factory/events.jsonl";
/** Shares software_factory_store partition component (D3). */
const COMPONENT = "software_factory_store" as const;

/** Alias — same opts as store so bound context cannot leave events flat. */
export function setFactoryEventsDurableTenantOpts(
  opts: C2bHermesWriteOpts,
): void {
  setFactoryDurableTenantOpts(opts);
}

export function getFactoryEventsDurableTenantOpts(): C2bHermesWriteOpts {
  return getFactoryDurableTenantOpts();
}

function writeOpts(): C2bHermesWriteOpts {
  return {
    ...getFactoryDurableTenantOpts(),
    surface: "software_factory_events",
  };
}

export async function emitFactoryEvent(input: {
  kind: FactoryEventKind;
  message: string;
  projectId?: string;
  milestoneId?: string;
  significance?: FactoryEvent["significance"];
}): Promise<FactoryEvent> {
  const event: FactoryEvent = {
    id: newFactoryId("fevt"),
    kind: input.kind,
    at: new Date().toISOString(),
    projectId: input.projectId,
    milestoneId: input.milestoneId,
    message: redactSecretsInText(input.message),
    significance: input.significance ?? "routine",
  };
  await appendC2bHermesLine(
    REL,
    COMPONENT,
    `${JSON.stringify(event)}\n`,
    writeOpts(),
  );
  if (event.significance !== "routine") {
    await reportProgress(event.message, { phase: "SOFTWARE_FACTORY" });
  }
  return event;
}

export async function listFactoryEvents(limit = 50): Promise<FactoryEvent[]> {
  try {
    const hit = await readC2bHermesText(REL, COMPONENT, writeOpts());
    if (!hit) return [];
    return hit.text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(-limit)
      .map((l) => JSON.parse(l) as FactoryEvent);
  } catch {
    return [];
  }
}

export async function __resetFactoryEvents(): Promise<void> {
  resetFactoryDurableTenantOpts();
  await writeC2bHermesText(REL, COMPONENT, "", writeOpts());
}
