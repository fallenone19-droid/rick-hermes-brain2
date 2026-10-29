/** The local workers' own records, in the Hermes folder (outside the repo): jobs.jsonl, escalations.jsonl and one result file per job. */
import fs from "node:fs";
import path from "node:path";
import { localWorkersDir } from "./config";
import { foldJobs, type JobLogRow } from "./guards";

export type Escalation = { taskId: string; roadmapItem: string; title: string; at: string; failures: number; lastReason: string; handedTo: "claude-code" };

const file = (hermesHome: string, name: string) => path.join(localWorkersDir(hermesHome), name);

function readLines<T>(f: string): T[] {
  let text = "";
  try {
    text = fs.readFileSync(f, "utf8");
  } catch {
    return [];
  }
  const out: T[] = [];
  for (const l of text.split("\n")) {
    if (!l.trim()) continue;
    try {
      out.push(JSON.parse(l) as T);
    } catch {
      /* a half-written line is skipped */
    }
  }
  return out;
}

function appendLine(f: string, row: unknown): void {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.appendFileSync(f, `${JSON.stringify(row)}\n`, "utf8");
}

export const readJobLog = (hermesHome: string): JobLogRow[] => readLines<JobLogRow>(file(hermesHome, "jobs.jsonl"));
export const appendJobLog = (hermesHome: string, row: JobLogRow): void => appendLine(file(hermesHome, "jobs.jsonl"), row);
export const readEscalations = (hermesHome: string): Escalation[] => readLines<Escalation>(file(hermesHome, "escalations.jsonl"));
export const appendEscalation = (hermesHome: string, e: Escalation): void => appendLine(file(hermesHome, "escalations.jsonl"), e);

export function writeResult(hermesHome: string, jobId: string, result: unknown): string {
  const f = path.join(localWorkersDir(hermesHome), "results", `${jobId}.json`);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `${JSON.stringify(result, null, 1)}\n`, "utf8");
  return f;
}

/** A job is running when its lock names a live process. A lock whose process is gone is stale and is ignored. */
export function lockFile(hermesHome: string): string {
  return file(hermesHome, "running.lock.json");
}
export function runningNow(hermesHome: string): number {
  try {
    const pid = (JSON.parse(fs.readFileSync(lockFile(hermesHome), "utf8")) as { pid?: number }).pid;
    if (!pid) return 0;
    process.kill(pid, 0);
    return 1;
  } catch {
    return 0;
  }
}
/** Takes the lock by creating the file exclusively, so two runs starting at once cannot both get it. False = another live run holds it. */
export function takeLock(hermesHome: string, jobId: string): boolean {
  fs.mkdirSync(path.dirname(lockFile(hermesHome)), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(lockFile(hermesHome), JSON.stringify({ pid: process.pid, jobId, since: new Date().toISOString() }), { encoding: "utf8", flag: "wx" });
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      if (runningNow(hermesHome)) return false;
      fs.rmSync(lockFile(hermesHome), { force: true }); // its process is gone: stale
    }
  }
  return false;
}
export function releaseLock(hermesHome: string): void {
  fs.rmSync(lockFile(hermesHome), { force: true });
}

/** A RUNNING row younger than this is never closed: the runner writes it right after taking the lock, and a start must not be mistaken for a death. */
export const ORPHAN_GRACE_MS = 5 * 60_000;

/** The job named by a lock whose process is alive, or null. */
function liveLockJob(hermesHome: string): string | null {
  try {
    const lock = JSON.parse(fs.readFileSync(lockFile(hermesHome), "utf8")) as { pid?: number; jobId?: string };
    if (!lock.pid) return null;
    process.kill(lock.pid, 0);
    return lock.jobId ?? null;
  } catch {
    return null;
  }
}

/**
 * A job writes RUNNING when it starts and a final row when it ends. A PC restart (or a killed runner) leaves RUNNING with no final row, and the lane then counts that job as
 * busy up to now: GPU share reads 100% for ever and every task waits (WAITING_LOCAL_LIMIT). A RUNNING row older than the grace time whose job does not hold a live lock is closed with a
 * WAITING row, which no rule counts as an attempt or a failure (a death by restart is not the task's fault). Returns the closed job ids; safe to call often (a closed job is not touched again).
 */
export function closeOrphanRuns(hermesHome: string, now: Date = new Date(), graceMs: number = ORPHAN_GRACE_MS): string[] {
  const live = liveLockJob(hermesHome);
  const closed: string[] = [];
  for (const r of foldJobs(readJobLog(hermesHome))) {
    if (r.status !== "RUNNING" || r.jobId === live) continue;
    const started = Date.parse(r.startedAt);
    if (!Number.isFinite(started) || now.getTime() - started < graceMs) continue;
    appendJobLog(hermesHome, { jobId: r.jobId, taskId: r.taskId, startedAt: r.startedAt, at: now.toISOString(), status: "WAITING", note: "closed automatically: the runner is gone (restart or kill) and never wrote an end row; not counted as an attempt or a failure" });
    closed.push(r.jobId);
  }
  return closed;
}

/** What one round of a job did: the agent's output, the patch it made, and what the pre-check said. */
export type RoundLog = { round: number; agentSeconds: number; agentExit: number | null; timedOut: boolean; agentOutput: string; files: { path: string; status: string }[]; addedLines: number; patch: string; precheck: { status: string; failures: string[] } | null };
export type JobLog = { jobId: string; taskId: string; status: string; reason: string; rounds: RoundLog[] };

const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n)}\n[... ${t.length - n} more characters not kept]` : t);

/** One file per job in logs/, so a failed job can be read afterwards. Each field is capped, so a log stays under about 150 KB. */
export function writeJobLog(hermesHome: string, log: JobLog): string {
  const f = path.join(localWorkersDir(hermesHome), "logs", `${log.jobId}.json`);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const capped: JobLog = { ...log, reason: cut(log.reason, 600), rounds: log.rounds.slice(0, 6).map((r) => ({ ...r, agentOutput: cut(r.agentOutput, 20_000), patch: cut(r.patch, 40_000), files: r.files.slice(0, 40) })) };
  fs.writeFileSync(f, `${JSON.stringify(capped, null, 1)}\n`, "utf8");
  return f;
}
