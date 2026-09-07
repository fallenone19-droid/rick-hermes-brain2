/**
 * Control Deck analytics events.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { redactSecretsInText } from "@/lib/rick-cyber/redact";
import { reportProgress } from "@/lib/rick-core/progress";
import { newAnalyticsId } from "./ids";

export type AnalyticsEventKind =
  | "METRIC_RECORDED"
  | "METRIC_CORRECTED"
  | "ANALYTICS_SNAPSHOT_CREATED"
  | "GOAL_AT_RISK"
  | "GOAL_MET"
  | "ANOMALY_DETECTED"
  | "SOURCE_CONFLICT"
  | "ANALYTICS_OUTCOME_EMITTED";

export type AnalyticsEvent = {
  id: string;
  kind: AnalyticsEventKind;
  at: string;
  entityId?: string;
  message: string;
  significance: "routine" | "notable" | "important";
};

const EVENTS_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "analytics",
  "events.jsonl",
);

export async function emitAnalyticsEvent(input: {
  kind: AnalyticsEventKind;
  message: string;
  entityId?: string;
  significance?: AnalyticsEvent["significance"];
}): Promise<AnalyticsEvent> {
  const event: AnalyticsEvent = {
    id: newAnalyticsId("aevt"),
    kind: input.kind,
    at: new Date().toISOString(),
    entityId: input.entityId,
    message: redactSecretsInText(input.message),
    significance: input.significance ?? "routine",
  };
  await fs.mkdir(path.dirname(EVENTS_PATH), { recursive: true });
  await fs.appendFile(EVENTS_PATH, `${JSON.stringify(event)}\n`, "utf8");
  if (event.significance !== "routine") {
    await reportProgress(event.message, { phase: "ANALYTICS" });
  }
  return event;
}

export async function listAnalyticsEvents(
  limit = 50,
): Promise<AnalyticsEvent[]> {
  try {
    const raw = await fs.readFile(EVENTS_PATH, "utf8");
    return raw
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(-limit)
      .map((l) => JSON.parse(l) as AnalyticsEvent);
  } catch {
    return [];
  }
}

export async function __resetAnalyticsEvents(): Promise<void> {
  await fs.mkdir(path.dirname(EVENTS_PATH), { recursive: true });
  await fs.writeFile(EVENTS_PATH, "", "utf8");
}
