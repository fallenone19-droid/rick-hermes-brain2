/**
 * Soak / unattended telemetry — supports a later 24h+ soak without Michael online.
 */
import path from "node:path";
import { appendAtomicLine, writeAtomicJson } from "./atomic";
import { DEV_ROOT, readJson } from "./persistence";

export const SOAK_EVENTS_PATH = path.join(DEV_ROOT, "SOAK_EVENTS.jsonl");
export const SOAK_SUMMARY_PATH = path.join(DEV_ROOT, "SOAK_SUMMARY.json");

export type SoakEventType =
  | "WAKE"
  | "WAKE_SUPPRESSED"
  | "RESUME"
  | "NEW_RUN"
  | "RECOVERABLE_FAILURE"
  | "REPAIR"
  | "REVIEW"
  | "MERGE"
  | "STAGE_TRANSITION"
  | "HUMAN_ESCALATION"
  | "USAGE_EFFICIENCY"
  | "IDLE";

export type SoakEvent = {
  at: string;
  type: SoakEventType;
  wakeId?: string;
  stageId?: string | null;
  detail: string;
  meta?: Record<string, unknown>;
};

export type SoakSummary = {
  updatedAt: string;
  wakes: number;
  wakeSuppressed: number;
  resumes: number;
  newRuns: number;
  recoverableFailures: number;
  repairs: number;
  reviews: number;
  merges: number;
  stageTransitions: number;
  humanEscalations: number;
  idle: number;
};

function emptySummary(): SoakSummary {
  return {
    updatedAt: new Date().toISOString(),
    wakes: 0,
    wakeSuppressed: 0,
    resumes: 0,
    newRuns: 0,
    recoverableFailures: 0,
    repairs: 0,
    reviews: 0,
    merges: 0,
    stageTransitions: 0,
    humanEscalations: 0,
    idle: 0,
  };
}

export async function loadSoakSummary(): Promise<SoakSummary> {
  return (await readJson<SoakSummary>(SOAK_SUMMARY_PATH)) || emptySummary();
}

export async function recordSoakEvent(event: Omit<SoakEvent, "at"> & { at?: string }): Promise<SoakSummary> {
  const full: SoakEvent = {
    ...event,
    at: event.at || new Date().toISOString(),
  };
  await appendAtomicLine(SOAK_EVENTS_PATH, JSON.stringify(full));
  const summary = await loadSoakSummary();
  switch (full.type) {
    case "WAKE":
      summary.wakes += 1;
      break;
    case "WAKE_SUPPRESSED":
      summary.wakeSuppressed += 1;
      break;
    case "RESUME":
      summary.resumes += 1;
      break;
    case "NEW_RUN":
      summary.newRuns += 1;
      break;
    case "RECOVERABLE_FAILURE":
      summary.recoverableFailures += 1;
      break;
    case "REPAIR":
      summary.repairs += 1;
      break;
    case "REVIEW":
      summary.reviews += 1;
      break;
    case "MERGE":
      summary.merges += 1;
      break;
    case "STAGE_TRANSITION":
      summary.stageTransitions += 1;
      break;
    case "HUMAN_ESCALATION":
      summary.humanEscalations += 1;
      break;
    case "IDLE":
      summary.idle += 1;
      break;
    default:
      break;
  }
  summary.updatedAt = new Date().toISOString();
  await writeAtomicJson(SOAK_SUMMARY_PATH, summary);
  return summary;
}
