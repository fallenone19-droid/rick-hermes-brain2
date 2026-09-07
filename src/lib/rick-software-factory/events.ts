/**
 * Software Factory Control Deck events.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { redactSecretsInText } from "@/lib/rick-cyber/redact";
import { reportProgress } from "@/lib/rick-core/progress";
import { newFactoryId } from "./persistence";
import type { FactoryEvent, FactoryEventKind } from "./types";

const EVENTS_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "software-factory",
  "events.jsonl",
);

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
  await fs.mkdir(path.dirname(EVENTS_PATH), { recursive: true });
  await fs.appendFile(EVENTS_PATH, `${JSON.stringify(event)}\n`, "utf8");
  if (event.significance !== "routine") {
    await reportProgress(event.message, { phase: "SOFTWARE_FACTORY" });
  }
  return event;
}

export async function listFactoryEvents(limit = 50): Promise<FactoryEvent[]> {
  try {
    const raw = await fs.readFile(EVENTS_PATH, "utf8");
    return raw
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
  await fs.mkdir(path.dirname(EVENTS_PATH), { recursive: true });
  await fs.writeFile(EVENTS_PATH, "", "utf8");
}
