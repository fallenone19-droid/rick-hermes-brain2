/**
 * The doctor's side of the Rick app's alert inbox: reads it, plans the stopped / working-again / gave-up rows (rick-stopped.ts) and writes them.
 * Kept out of the doctor script so the whole path (action in, inbox file out) is tested against a real temp folder.
 */
import { applyAppAlerts, readAppAlertInbox, writeAppAlertInbox } from "../../../scripts/rick-app-alerts.mjs";
import { clearSends, gaveUpSend, launchStopSends, stopSends, type AppSend, type InboxView, type StopNotice } from "./rick-stopped";

export function inboxView(hermes: string, env: NodeJS.ProcessEnv = process.env): InboxView {
  try {
    return Object.fromEntries((readAppAlertInbox(hermes, env).alerts as Array<{ id?: string; body?: string }>).map((a) => [String(a?.id || ""), String(a?.body || "")]));
  } catch {
    return {};
  }
}

/** Writes rows to the inbox; returns an error text instead of throwing, so a failed write never aborts a doctor pass. */
export function writeRows(hermes: string, sends: AppSend[], env: NodeJS.ProcessEnv = process.env, now = new Date()): string {
  if (!sends.length) return "";
  try {
    writeAppAlertInbox(hermes, applyAppAlerts(readAppAlertInbox(hermes, env), sends, now), env);
    return "";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** One step: plan, write, and return the log lines for the doctor to say. */
function step(hermes: string, sends: AppSend[], env: NodeJS.ProcessEnv, now: Date): string[] {
  const failed = writeRows(hermes, sends, env, now);
  if (failed) return [`App alert not written (${failed.slice(0, 80)}).`];
  const lines: string[] = [];
  for (const send of sends) {
    if (send.kind === "stopped") lines.push(`Rick stopped: ${String(send.message).split("\n")[0]}`);
    if (send.kind === "working") lines.push("Rick is working again.");
  }
  return lines;
}

export const launchPass = (hermes: string, actions: ReadonlyArray<{ kind: string; reason?: string }>, env = process.env, now = new Date()) => step(hermes, launchStopSends(actions, inboxView(hermes, env)), env, now);
export const markStopped = (hermes: string, notice: StopNotice, env = process.env, now = new Date()) => step(hermes, stopSends(notice, inboxView(hermes, env)), env, now);
export const markCleared = (hermes: string, key: string, env = process.env, now = new Date()) => step(hermes, clearSends(key, inboxView(hermes, env)), env, now);
export const gaveUp = (hermes: string, item: string, tries: number, env = process.env, now = new Date()) => step(hermes, [gaveUpSend(item, tries)], env, now);
