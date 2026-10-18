/** Where inspections live: verdicts per PR, the waiting queue, and Claude usage. All in the Hermes folder, outside the repo. */
import fs from "node:fs";
import path from "node:path";
import { INSPECTOR_DEFAULTS, type InspectionVerdict, type InspectorConfig } from "./types";

export const inspectorDir = (hermesHome: string) => path.join(hermesHome, "rick-inspections");

function writeAtomic(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, file);
}

export function readConfig(hermesHome: string): InspectorConfig {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(hermesHome, "RICK_INSPECTOR.json"), "utf8").replace(/^﻿/, "")) as Partial<InspectorConfig>;
    return {
      enabled: raw.enabled === true,
      passGrade: raw.passGrade === "A" ? "A" : "B",
      timeoutMinutes: Number.isFinite(raw.timeoutMinutes) && (raw.timeoutMinutes as number) >= 2 && (raw.timeoutMinutes as number) <= 60 ? (raw.timeoutMinutes as number) : INSPECTOR_DEFAULTS.timeoutMinutes,
    };
  } catch {
    return { ...INSPECTOR_DEFAULTS };
  }
}

export function saveVerdict(hermesHome: string, v: InspectionVerdict): string {
  const file = path.join(inspectorDir(hermesHome), `pr-${v.pr}.json`);
  const history = readVerdicts(hermesHome, v.pr);
  writeAtomic(file, `${JSON.stringify({ latest: v, history: [...history, v].slice(-10) }, null, 1)}\n`);
  return file;
}

export function readVerdicts(hermesHome: string, pr: number): InspectionVerdict[] {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(inspectorDir(hermesHome), `pr-${pr}.json`), "utf8")) as { history?: InspectionVerdict[] };
    return Array.isArray(raw.history) ? raw.history : [];
  } catch {
    return [];
  }
}

/** Every FAILED verdict ever saved for a roadmap item, oldest first (the failed tries a later pass is compared with). */
export function failedVerdictsFor(hermesHome: string, roadmapItem: string, before: string): InspectionVerdict[] {
  const out: InspectionVerdict[] = [];
  try {
    for (const name of fs.readdirSync(inspectorDir(hermesHome))) {
      if (!/^pr-\d+\.json$/.test(name)) continue;
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(inspectorDir(hermesHome), name), "utf8")) as { history?: InspectionVerdict[] };
        for (const v of raw.history ?? []) if (v.roadmapItem === roadmapItem && v.verdict === "FAIL" && String(v.inspectedAt) < before) out.push(v);
      } catch {
        /* skip an unreadable file */
      }
    }
  } catch {
    return [];
  }
  return out.sort((a, b) => String(a.inspectedAt).localeCompare(String(b.inspectedAt)));
}

export type QueueEntry = { pr: number; branch: string; roadmapItem: string; reason: "LIMIT" | "NOT_SIGNED_IN" | "ERROR"; detail: string; since: string; lastTried: string; tries: number };

export function readQueue(hermesHome: string): QueueEntry[] {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(inspectorDir(hermesHome), "queue.json"), "utf8")) as { queue?: QueueEntry[] };
    return Array.isArray(raw.queue) ? raw.queue : [];
  } catch {
    return [];
  }
}

export function queueAdd(hermesHome: string, e: Omit<QueueEntry, "since" | "lastTried" | "tries">, now = new Date()): void {
  const q = readQueue(hermesHome);
  const mine = q.find((x) => x.pr === e.pr);
  if (mine) Object.assign(mine, { reason: e.reason, detail: e.detail, lastTried: now.toISOString(), tries: mine.tries + 1 });
  else q.push({ ...e, since: now.toISOString(), lastTried: now.toISOString(), tries: 1 });
  writeAtomic(path.join(inspectorDir(hermesHome), "queue.json"), `${JSON.stringify({ updatedAt: now.toISOString(), queue: q }, null, 1)}\n`);
}

export function queueRemove(hermesHome: string, pr: number, now = new Date()): void {
  const q = readQueue(hermesHome).filter((x) => x.pr !== pr);
  writeAtomic(path.join(inspectorDir(hermesHome), "queue.json"), `${JSON.stringify({ updatedAt: now.toISOString(), queue: q }, null, 1)}\n`);
}

/** One line per inspection: what it cost in Claude usage. */
export function recordUsage(hermesHome: string, v: Pick<InspectionVerdict, "pr" | "model" | "tokensIn" | "tokensOut" | "costUsd" | "inspectedAt" | "verdict" | "grade">): void {
  const file = path.join(inspectorDir(hermesHome), "usage.jsonl");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify(v)}\n`, "utf8");
}

export function readUsage(hermesHome: string): Array<{ pr: number; model: string; tokensIn: number; tokensOut: number; costUsd: number | null; inspectedAt: string; verdict: string; grade: string }> {
  try {
    return fs.readFileSync(path.join(inspectorDir(hermesHome), "usage.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}
