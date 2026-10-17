/**
 * "Waiting for the Inspector" is not "running". A worker that has finished and opened its pull request is parked here, durably:
 * its job is closed (the worker slot is free), and every doctor pass tries the pull request again until the Inspector answers.
 * Inspector down = this list grows, building continues. More than AWAITING_INSPECTION_CAP waiting pauses launches with a plain reason.
 * (Reliability plan Fix 4. 723 sat as a RUNNING worker for 10 hours because this state did not exist.)
 */
import fs from "node:fs";
import path from "node:path";
import { AWAITING_INSPECTION_MAX_MS } from "./decide";

export type AwaitingEntry = { pr: number; branch: string; roadmapItem: string; taskId: string; jobId: string; since: string; overdueAlerted?: boolean };

const file = (hermesHome: string) => path.join(hermesHome, "rick-inspections", "awaiting.json");

export function readAwaiting(hermesHome: string): AwaitingEntry[] {
  try {
    const raw = JSON.parse(fs.readFileSync(file(hermesHome), "utf8")) as { entries?: AwaitingEntry[] };
    return Array.isArray(raw.entries) ? raw.entries : [];
  } catch {
    return [];
  }
}

function write(hermesHome: string, entries: AwaitingEntry[]): void {
  fs.mkdirSync(path.dirname(file(hermesHome)), { recursive: true });
  const tmp = `${file(hermesHome)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify({ updatedAt: new Date().toISOString(), entries }, null, 1)}\n`, "utf8");
  fs.renameSync(tmp, file(hermesHome));
}

/** Idempotent by pull request: a retried job never adds the same pull request twice. */
export function addAwaiting(hermesHome: string, e: Omit<AwaitingEntry, "since">, now: Date = new Date()): boolean {
  const all = readAwaiting(hermesHome);
  if (all.some((x) => x.pr === e.pr)) return false;
  write(hermesHome, [...all, { ...e, since: now.toISOString() }]);
  return true;
}

export function removeAwaiting(hermesHome: string, pr: number): boolean {
  const all = readAwaiting(hermesHome);
  if (!all.some((x) => x.pr === pr)) return false;
  write(hermesHome, all.filter((x) => x.pr !== pr));
  return true;
}

export function markOverdueAlerted(hermesHome: string, pr: number): void {
  write(hermesHome, readAwaiting(hermesHome).map((x) => (x.pr === pr ? { ...x, overdueAlerted: true } : x)));
}

/**
 * Pure. A retry that ends in a real answer (not "still waiting") must leave the list, or the entry is retried forever, a FAIL is handed
 * over a second time (quality_redos counted twice) and stale entries pile up to the cap and pause every launch.
 *   "send_back": the Inspector failed it (the doctor's own branch sends it back and closes the PR)
 *   "escalate": it can never be gated (loop files, already on main, supervisor said no): Michael decides
 *   null: still waiting, or a passing problem (timeout, our side): keep it
 */
export function awaitingEnds(message: string): "send_back" | "escalate" | null {
  if (/^INSPECTOR_(FAIL|ESCALATE)\b/.test(message)) return "send_back";
  if (/^(LOOP_FREEZE|SUPERVISOR_BLOCKED)\b|ALREADY_ON_MAIN|ALREADY_MERGED|REFUSE_PUSH_MAIN|REFUSE_FORCE_PUSH_MERGED/.test(message)) return "escalate";
  return null;
}

/** Pure: read the state word out of `origin pr view` ("... \u2022 open \u2022 branch -> main"). */
export function prStateFromView(text: string): "open" | "merged" | "closed" | "unknown" {
  const m = /\u2022\s*(open|draft|merged|closed)\s*\u2022/i.exec(text);
  if (!m) return "unknown";
  const w = m[1].toLowerCase();
  return w === "draft" ? "open" : (w as "open" | "merged" | "closed");
}

/** Pure. Which waiting entries are still wanted, which are done (gate exists or PR closed), which are overdue and not yet told. */
export function planAwaiting(entries: AwaitingEntry[], gatedPrs: ReadonlySet<number>, now: Date): { retry: AwaitingEntry[]; noBranch: AwaitingEntry[]; drop: AwaitingEntry[]; overdue: AwaitingEntry[] } {
  const drop = entries.filter((e) => gatedPrs.has(e.pr));
  const keep = entries.filter((e) => !gatedPrs.has(e.pr));
  return {
    // Only entries that can actually be retried take one of the per-pass slots (an entry with no branch used to burn a slot and do nothing).
    retry: keep.filter((e) => e.branch),
    noBranch: keep.filter((e) => !e.branch),
    drop,
    overdue: keep.filter((e) => !e.overdueAlerted && now.getTime() - Date.parse(e.since) >= AWAITING_INSPECTION_MAX_MS),
  };
}
