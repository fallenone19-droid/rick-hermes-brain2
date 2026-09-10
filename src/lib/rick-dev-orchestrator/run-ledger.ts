/**
 * LAST_RUN.json + RUN_HISTORY.jsonl — durable automation run ledger.
 */
import path from "node:path";
import { appendAtomicLine, writeAtomicJson } from "./atomic";
import { DEV_ROOT, readJson } from "./persistence";
import type { AutomationLifecycleState } from "./automation-state";

export const LAST_RUN_PATH = path.join(DEV_ROOT, "LAST_RUN.json");
export const RUN_HISTORY_PATH = path.join(DEV_ROOT, "RUN_HISTORY.jsonl");

export type AutomationLastRun = {
  wakeId: string;
  startedAt: string;
  completedAt: string | null;
  result: string;
  state: AutomationLifecycleState;
  stageId: string | null;
  decision: string | null;
  sourceCommit: string | null;
  originMainCommit: string | null;
  detail: string;
  booksStage7Executed: false;
  /** Mirrored source-output baseline for fresh-process reconstruction. */
  sourceBaseCommit?: string | null;
  sourceBaseTreeHash?: string | null;
  sourceFinalCommit?: string | null;
  sourceDiffHash?: string | null;
  changedFiles?: string[];
};

export async function loadLastRun(): Promise<AutomationLastRun | null> {
  return readJson<AutomationLastRun>(LAST_RUN_PATH);
}

export async function saveLastRun(run: AutomationLastRun): Promise<void> {
  await writeAtomicJson(LAST_RUN_PATH, run);
}

export async function appendRunHistory(
  entry: AutomationLastRun,
): Promise<void> {
  await appendAtomicLine(RUN_HISTORY_PATH, JSON.stringify(entry));
}

export async function recordAutomationWake(
  run: AutomationLastRun,
): Promise<void> {
  await saveLastRun(run);
  await appendRunHistory(run);
}
