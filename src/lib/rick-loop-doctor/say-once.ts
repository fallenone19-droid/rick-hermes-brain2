/**
 * A log line the doctor would repeat on every pass (a security alert about the same pull request and the same head) is written ONCE, and again
 * only when the thing it is about changes (a new head, a new reason) or after a day. Keys live in rick-loop-doctor/said-once.json.
 * These lines are only written to the doctor log: nothing here sends a phone message.
 */
import fs from "node:fs";
import path from "node:path";

export const SAY_ONCE_REPEAT_MS = 24 * 3_600_000;
const KEEP_MS = 7 * 24 * 3_600_000;

/** True when `key` was not said within the last SAY_ONCE_REPEAT_MS (and records it as said now). A file that cannot be read or written says it (never silences). */
export function shouldSayOnce(hermesHome: string, key: string, now: Date = new Date()): boolean {
  const file = path.join(hermesHome, "rick-loop-doctor", "said-once.json");
  let seen: Record<string, string> = {};
  try {
    seen = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, string>;
  } catch {
    seen = {};
  }
  const last = Date.parse(seen[key] ?? "");
  if (Number.isFinite(last) && now.getTime() - last < SAY_ONCE_REPEAT_MS) return false;
  seen[key] = now.toISOString();
  for (const k of Object.keys(seen)) if (now.getTime() - Date.parse(seen[k]!) > KEEP_MS) delete seen[k];
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(seen, null, 1)}\n`, "utf8");
  } catch {
    /* the line is said; it may be said again next pass */
  }
  return true;
}
