/**
 * Skill-pack memory: one short record per inspected job, stored OUTSIDE the repo (hermes/rick-skill-memory/<type>.jsonl), size-capped (no disk
 * growth), retrieved by type and recency (never the whole history). A record says: item type, what was asked, what changed, grade and failed
 * checks, one line on what made it good or what to do differently. Secrets are scrubbed before anything is written.
 */
import fs from "node:fs";
import path from "node:path";
import { scrubText } from "../rick-loop-doctor/mirror";

export const MEMORY_MAX_RECORDS = 200;
export const MEMORY_FIELD_CHARS = 300;
export const MEMORY_RECENT = 5;

export type MemoryRecord = { at: string; type: string; item: string; asked: string; changed: string; grade: string; failed: string[]; lesson: string };

const file = (hermesHome: string, type: string) => path.join(hermesHome, "rick-skill-memory", `${type.replace(/[^a-z0-9-]/gi, "_")}.jsonl`);
const clip = (s: string, n = MEMORY_FIELD_CHARS) => scrubText(String(s ?? "")).replace(/\s+/g, " ").trim().slice(0, n);

export function readMemory(hermesHome: string, type: string): MemoryRecord[] {
  try {
    return fs.readFileSync(file(hermesHome, type), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as MemoryRecord);
  } catch {
    return [];
  }
}

/** Appends one record, keeps only the newest MEMORY_MAX_RECORDS (atomic rewrite). Returns the stored (scrubbed, capped) record. */
export function appendMemory(hermesHome: string, rec: MemoryRecord): MemoryRecord {
  const clean: MemoryRecord = { at: rec.at, type: clip(rec.type, 40), item: clip(rec.item, 100), asked: clip(rec.asked), changed: clip(rec.changed), grade: clip(rec.grade, 4), failed: rec.failed.slice(0, 8).map((f) => clip(f, 160)), lesson: clip(rec.lesson) };
  const all = [...readMemory(hermesHome, rec.type), clean].slice(-MEMORY_MAX_RECORDS);
  const f = file(hermesHome, rec.type);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${all.map((r) => JSON.stringify(r)).join("\n")}\n`, "utf8");
  fs.renameSync(tmp, f);
  return clean;
}

/** Pure. One line per record for the prompt: newest first, capped. */
export function memoryLines(records: readonly MemoryRecord[], n = MEMORY_RECENT): string[] {
  return [...records].reverse().slice(0, n).map((r) => `${r.item} (${r.grade}${r.failed.length ? `; missed: ${r.failed.slice(0, 3).join(" / ")}` : ""}): ${r.lesson}`.slice(0, 420));
}

export function recentMemoryLines(hermesHome: string, type: string, n = MEMORY_RECENT): string[] {
  return memoryLines(readMemory(hermesHome, type), n);
}
