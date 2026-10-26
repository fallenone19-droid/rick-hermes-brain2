/** The local workers' own records, in the Hermes folder (outside the repo): jobs.jsonl, escalations.jsonl and one result file per job. */
import fs from "node:fs";
import path from "node:path";
import { localWorkersDir } from "./config";
import type { JobLogRow } from "./guards";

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
