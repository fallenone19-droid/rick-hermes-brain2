import { mkdir, appendFile } from "node:fs/promises";
import path from "node:path";
import { redactSecretsInText } from "@/lib/rick-cyber/redact";

const ROOT = path.join(process.cwd(), ".hermes", "memory", "control-deck-analytics");

export type ControlDeckEvent =
  | { type: "CONTROL_DECK_SYNC_STARTED"; at: string; mode: string }
  | {
      type: "CONTROL_DECK_SYNC_COMPLETED";
      at: string;
      runId: string;
      recordsIngested: number;
      status: string;
    }
  | { type: "CONTROL_DECK_UNAVAILABLE"; at: string; detail: string }
  | { type: "CONTROL_DECK_SOURCE_CONFLICT"; at: string; metricKey: string; entityId: string };

function sanitize(ev: ControlDeckEvent): ControlDeckEvent {
  return JSON.parse(redactSecretsInText(JSON.stringify(ev))) as ControlDeckEvent;
}

export async function appendControlDeckEvent(event: ControlDeckEvent): Promise<void> {
  await mkdir(ROOT, { recursive: true });
  await appendFile(path.join(ROOT, "events.jsonl"), `${JSON.stringify(sanitize(event))}\n`, "utf8");
}
