import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * L-002: a pull request that will not rebase onto main must not be retried. A real conflict is recorded under the pull request and its head (never main's
 * head: main moves all day, and a moved main must not turn the same conflict into a new attempt). While the pull request still has that head it is not
 * tried again, it is not closed, no failure is counted, and Michael is told once. Only a new commit on the branch is a different change (Michael, 10-19:
 * "leave it alone and tell once", choice (a); the plan's NEEDS_HUMAN alternative).
 */
export type ConflictRecord = { head: string; paths: string[]; at: string };
export type ConflictRead = { records: Record<string, ConflictRecord>; /** The file exists but cannot be read as a record list. */ unreadable: boolean };

export function conflictsFile(hermesHome: string): string {
  return path.join(hermesHome, "rick-loop-doctor", "rebase-conflicts.json");
}

export function readConflictFile(file: string): ConflictRead {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return { records: {}, unreadable: false }; // no file: nothing recorded yet
  }
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return { records: parsed as Record<string, ConflictRecord>, unreadable: false };
  } catch {
    /* falls through */
  }
  return { records: {}, unreadable: true };
}

export function readConflicts(file: string): Record<string, ConflictRecord> {
  return readConflictFile(file).records;
}

/** Pure. True when this pull request, at this head, already ended in a real conflict. */
export function conflictKnown(records: Record<string, ConflictRecord>, pr: number, head: string): boolean {
  const r = records[String(pr)];
  return Boolean(r && r.head === head);
}

/** A record file that cannot be read is moved aside (never deleted) so the next pass starts clean; this pass refuses. Returns the new name, or null when nothing was moved. */
export function quarantineUnreadable(file: string, now: Date = new Date()): string | null {
  const target = `${file}.unreadable-${now.toISOString().replace(/[:.]/g, "")}`;
  try {
    fs.renameSync(file, target);
    return target;
  } catch {
    return null;
  }
}

function writeAtomic(file: string, records: Record<string, ConflictRecord>): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(records, null, 1)}\n`, "utf8");
  fs.renameSync(tmp, file);
}

export function recordConflict(file: string, pr: number, head: string, paths: readonly string[], now: Date = new Date()): void {
  const records = readConflicts(file);
  records[String(pr)] = { head, paths: [...paths].sort(), at: now.toISOString() };
  writeAtomic(file, records);
}

export function clearConflict(file: string, pr: number): void {
  const records = readConflicts(file);
  if (!(String(pr) in records)) return;
  delete records[String(pr)];
  writeAtomic(file, records);
}

/** The text that names one change: the head and the conflicting paths (no main). It is the alert key, so the same conflict is told once. */
export function conflictFingerprint(head: string, paths: readonly string[]): string {
  return `${head.slice(0, 8)}:${createHash("sha1").update([...paths].sort().join("\n")).digest("hex").slice(0, 6)}`;
}

/**
 * Pure. What the pass does with a REBASE_CONFLICT message: HOLD (not a failure, never closes the pull request, nothing is retried while the pull
 * request has the same head) and whether to tell Michael now (the first time for this pull request and head only).
 */
export const RECORD_UNREADABLE = "REBASE_CONFLICT_RECORD_UNREADABLE";

export function conflictHold(message: string, prNumber: number, alreadyAlerted: Record<string, boolean>): { hold: boolean; alert: boolean; key: string; kind: "conflict" | "record-unreadable" | "none" } {
  // A damaged record file is not a conflict of the pull request: it has its own prefix, its own key and its own alert text.
  if (message.startsWith(RECORD_UNREADABLE)) {
    const key = `rebase-record-unreadable:${prNumber}`;
    return { hold: true, alert: !alreadyAlerted[key], key, kind: "record-unreadable" };
  }
  if (!message.startsWith("REBASE_CONFLICT")) return { hold: false, alert: false, key: "", kind: "none" };
  const head = /\b([0-9a-f]{8}):[0-9a-f]{6}\b/.exec(message)?.[1] ?? "unknown";
  const key = `rebase-conflict:${prNumber}:${head}`;
  return { hold: true, alert: !alreadyAlerted[key], key, kind: "conflict" };
}
