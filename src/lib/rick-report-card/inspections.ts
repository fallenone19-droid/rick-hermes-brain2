/**
 * Work grades: what an inspector found when it RAN or OPENED the work (not how smoothly the paperwork went).
 * Sources: the 2026-10-16 audit (seeded from rick/quality/audit-2026-10-16-grades.json) and, later, agent_inspector.
 * Stored in the Hermes folder at rick-inspections/grades.json so the report card, Health and the training data all read one place.
 */
import fs from "node:fs";
import path from "node:path";
import type { Grade } from "./grade";

export type WorkInspection = {
  pr: number;
  grade: Grade;
  /** 3 to 6 words: the mistake pattern, or "clean". */
  pattern: string;
  source: "audit-2026-10-16" | "inspector" | "manual";
  inspectedAt?: string;
};

const GRADES: readonly string[] = ["A", "B", "C", "D", "F"];

export function inspectionsFile(hermesHome: string): string {
  return path.join(hermesHome, "rick-inspections", "grades.json");
}

export function parseInspections(raw: unknown, source: WorkInspection["source"]): WorkInspection[] {
  const rows = Array.isArray((raw as { grades?: unknown })?.grades) ? (raw as { grades: unknown[] }).grades : [];
  const out: WorkInspection[] = [];
  for (const r of rows) {
    const x = r as { pr?: unknown; grade?: unknown; pattern?: unknown; source?: unknown; inspectedAt?: unknown };
    const pr = Number(x.pr);
    if (!Number.isInteger(pr) || !GRADES.includes(String(x.grade))) continue;
    out.push({ pr, grade: x.grade as Grade, pattern: String(x.pattern ?? "").slice(0, 120), source: (x.source as WorkInspection["source"]) || source, inspectedAt: typeof x.inspectedAt === "string" ? x.inspectedAt : undefined });
  }
  return out;
}

export function readInspections(hermesHome: string): Map<number, WorkInspection> {
  try {
    const raw = JSON.parse(fs.readFileSync(inspectionsFile(hermesHome), "utf8").replace(/^﻿/, ""));
    return new Map(parseInspections(raw, "manual").map((i) => [i.pr, i]));
  } catch {
    return new Map();
  }
}

/** Save (merge) inspections. A newer inspection of the same PR replaces the older one. Atomic write. */
export function writeInspections(hermesHome: string, rows: readonly WorkInspection[], now = new Date()): string {
  const merged = readInspections(hermesHome);
  for (const r of rows) merged.set(r.pr, { ...r, inspectedAt: r.inspectedAt ?? now.toISOString() });
  const file = inspectionsFile(hermesHome);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify({ updatedAt: now.toISOString(), grades: [...merged.values()].sort((a, b) => a.pr - b.pr) }, null, 1)}\n`, "utf8");
  fs.renameSync(tmp, file);
  return file;
}
