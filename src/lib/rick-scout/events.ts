/**
 * Control Deck–compatible scout events (stable data, not UI-coupled).
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { ScoutEvent, ScoutEventKind } from "./types";
import { reportProgress } from "@/lib/rick-core/progress";

const EVENTS_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-scout-events.jsonl",
);

function newId() {
  return `sevt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export async function emitScoutEvent(input: {
  kind: ScoutEventKind;
  message: string;
  scoutRunId?: string;
  taskId?: string;
  opportunityId?: string;
  significance?: ScoutEvent["significance"];
  payload?: Record<string, unknown>;
}): Promise<ScoutEvent> {
  const event: ScoutEvent = {
    id: newId(),
    kind: input.kind,
    at: new Date().toISOString(),
    scoutRunId: input.scoutRunId,
    taskId: input.taskId,
    opportunityId: input.opportunityId,
    message: input.message,
    significance: input.significance ?? "routine",
    payload: input.payload,
  };
  await fs.mkdir(path.dirname(EVENTS_PATH), { recursive: true });
  await fs.appendFile(EVENTS_PATH, `${JSON.stringify(event)}\n`, "utf8");
  // Mirror notable items into progress feed for Command Center consumers
  if (event.significance !== "routine") {
    await reportProgress(event.message, { phase: "SCOUT" });
  }
  return event;
}

export async function listScoutEvents(limit = 50): Promise<ScoutEvent[]> {
  try {
    const raw = await fs.readFile(EVENTS_PATH, "utf8");
    return raw
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(-limit)
      .map((l) => JSON.parse(l) as ScoutEvent);
  } catch {
    return [];
  }
}

/** Significant enough to surface to Michael */
export function isSignificantFinding(opts: {
  kind: ScoutEventKind;
  rankScore?: number;
  significanceMinRankScore: number;
  novelty?: string;
}): boolean {
  if (
    opts.kind === "TREND_CHANGED" ||
    opts.kind === "VALIDATION_PLAN_CREATED" ||
    opts.kind === "SCOUT_RUN_FAILED" ||
    opts.kind === "PROVIDER_FAILURE"
  ) {
    return true;
  }
  if (opts.kind === "OPPORTUNITY_PROMOTED") {
    if ((opts.rankScore ?? 0) >= opts.significanceMinRankScore) return true;
    if (opts.novelty === "NEW" || opts.novelty === "REVISIT") return true;
  }
  return false;
}
