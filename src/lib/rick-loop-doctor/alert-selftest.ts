/**
 * Alerts must not break silently again. The Rick app alert watcher crashed on 76% of passes
 * because one script (rick-app-alerts.mjs) was never installed, and nothing noticed.
 *
 * - ALERT_SCRIPTS: the files that must sit together in the Hermes scripts folder.
 * - missingAlertScripts: which of them are not installed (the doctor copies them from its own tree).
 * - alertFingerprint: changes whenever the installed alert code changes, so the self-test runs
 *   once per change, not on every pass (a test row would nag the phone).
 * - inboxHasFreshTestAlert: the proof that a test alert really reached the Rick app inbox.
 */
import { createHash } from "node:crypto";

export const ALERT_SCRIPTS = [
  "ntfy-push.mjs",
  "rick-app-alerts.mjs",
  "rick-ntfy-watch.mjs",
  "rick-phone-alerts.mjs",
  "rick-phone-alert-watch.mjs",
] as const;

export const TEST_ALERT_ID = "alert:test";

export function missingAlertScripts(has: (name: string) => boolean): string[] {
  return ALERT_SCRIPTS.filter((name) => !has(name));
}

export function alertFingerprint(read: (name: string) => string | null): string {
  const hash = createHash("sha256");
  for (const name of ALERT_SCRIPTS) {
    const text = read(name);
    hash.update(`${name}\n${text == null ? "MISSING" : text}\n`);
  }
  return hash.digest("hex");
}

export function inboxHasFreshTestAlert(inboxJson: string | null, notBefore: Date): boolean {
  if (!inboxJson) return false;
  try {
    const parsed = JSON.parse(inboxJson.replace(/^﻿/, ""));
    const rows: Array<{ id?: string; at?: string }> = Array.isArray(parsed?.alerts) ? parsed.alerts : [];
    return rows.some((row) => row?.id === TEST_ALERT_ID && Date.parse(String(row.at || "")) >= notBefore.getTime());
  } catch {
    return false;
  }
}

export type SelfTestStep =
  | { kind: "none" }
  | { kind: "run"; key: string; fingerprint: string };

export function planAlertSelfTest(fingerprint: string, done: Record<string, boolean>): SelfTestStep {
  const key = `alert-selftest:${fingerprint.slice(0, 16)}`;
  return done[key] ? { kind: "none" } : { kind: "run", key, fingerprint };
}
