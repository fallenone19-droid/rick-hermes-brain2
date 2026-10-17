/**
 * "Cancel through Cursor, confirm it stopped, no double spend" (Reliability plan Fix 1).
 * The reaper used to ask Cursor to stop an agent, log "stop was refused" when the answer was not 2xx, close the job anyway and retry the
 * task: a second agent could start while the first was still running. Now the run is read AGAIN after the stop request, and the job is
 * closed (and the task retried) only when that run is really over.
 */
import { runAlreadyEnded } from "./decide";

export const MAX_STOP_ATTEMPTS = 3;

export type StopDecision = { action: "close" | "wait" | "give_up"; retryAllowed: boolean; why: string };

/** Pure. `statusAfter` is the run's status read after the stop request (null: could not be read). `attempts` counts this one. */
export function stopDecision(opts: { runEnded: boolean; statusAfter: string | null; attempts: number }): StopDecision {
  if (opts.runEnded) return { action: "close", retryAllowed: true, why: "the run had already ended" };
  if (opts.statusAfter && runAlreadyEnded(opts.statusAfter)) return { action: "close", retryAllowed: true, why: `the run is over (${opts.statusAfter})` };
  if (opts.attempts < MAX_STOP_ATTEMPTS) return { action: "wait", retryAllowed: false, why: `the run is still ${opts.statusAfter ?? "of unknown state"}; stop asked again next pass` };
  // The agent could not be shown to stop. Close the job so the slot is free, but never retry the task (a second agent could double-spend): Michael decides.
  return { action: "give_up", retryAllowed: false, why: `the run could not be confirmed stopped after ${opts.attempts} tries` };
}
