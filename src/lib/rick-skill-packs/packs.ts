/**
 * Skill packs (Skill Packs Plan 2026-10-17). A job runs only if its item type has a pack ("NO PACK, NO JOB"); the runner pastes the pack
 * (SKILL + RUBRIC + the gold and bad examples) and the last few memory records of that type into the worker's prompt, so a worker never starts
 * blank and never invents its own bar. Shipped OFF: RICK_SKILL_PACKS.json {"enabled": true} turns it on.
 *
 * skills/index.json maps a type to its pack. A task matches by roadmap item (exact, or a prefix ending in "*") first, then by the words in its
 * item and title (`recognise`). A pack with `route: "claude"` is for Claude Code (loop and security), never a Cursor worker.
 */
import fs from "node:fs";
import path from "node:path";
import { parseRubricLines, type RubricLine } from "./rubric-lines";

export type PackMeta = { title: string; status?: string; recognise?: string[]; roadmapItems?: string[]; route?: "claude" | "cursor"; jobType?: string; files?: string[]; examples?: string[] };
export type PackIndex = { version: number; passMark?: string; types: Record<string, PackMeta> };
export type PackMatch = { type: string; meta: PackMeta; basis: string };

export function loadPackIndex(repoRoot: string): PackIndex | null {
  try {
    const idx = JSON.parse(fs.readFileSync(path.join(repoRoot, "skills", "index.json"), "utf8")) as PackIndex;
    return idx && idx.types && typeof idx.types === "object" ? idx : null;
  } catch {
    return null;
  }
}

const norm = (s: string) => String(s || "").toLowerCase();

/** Pure. The pack for a task, or null (no pack: no job). Roadmap items match first (exact or a trailing-* prefix); the longest recognised phrase wins otherwise. */
export function packForTask(task: { roadmap_item: string; title?: string }, index: PackIndex | null): PackMatch | null {
  if (!index) return null;
  const item = norm(task.roadmap_item);
  // Words match on WORD BOUNDARIES (a short phrase like "ui" must not match inside "build guide"); - and _ in the item count as spaces.
  const head = ` ${`${item} ${norm(String(task.title ?? "").split("\n")[0])}`.replace(/[-_]/g, " ")} `;
  const hasPhrase = (p: string) => new RegExp(`(^|[^a-z0-9])${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[-_]/g, " ")}($|[^a-z0-9])`).test(head);
  for (const [type, meta] of Object.entries(index.types)) {
    for (const pattern of meta.roadmapItems ?? []) {
      const p = norm(pattern);
      if (p.endsWith("*") ? item.startsWith(p.slice(0, -1)) : item === p || item.startsWith(`${p}-`)) return { type, meta, basis: `roadmap item ${pattern}` };
    }
  }
  // By words, only when the words point at ONE pack: two packs matching is ambiguous, and a wrong rubric is worse than none ("no pack" asks for one).
  const hits = new Map<string, { meta: PackMeta; phrase: string }>();
  for (const [type, meta] of Object.entries(index.types)) {
    for (const phrase of meta.recognise ?? []) {
      const p = norm(phrase);
      if (p && hasPhrase(p) && (!hits.get(type) || p.length > hits.get(type)!.phrase.length)) hits.set(type, { meta, phrase: p });
    }
  }
  const best = hits.size === 1 ? { type: [...hits.keys()][0], ...[...hits.values()][0] } : null;
  return best ? { type: best.type, meta: best.meta, basis: `words: ${best.phrase}` } : null;
}

export type PackText = { type: string; skill: string; rubric: string; gold: string; bad: string };

const cap = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n[... cut at ${n} characters]` : s);
const read = (file: string) => {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
};

/** The pack's files, each capped so a pack never swamps the job. */
export function readPack(repoRoot: string, type: string): PackText | null {
  const dir = path.join(repoRoot, "skills", type);
  const skill = read(path.join(dir, "SKILL.md"));
  const rubric = read(path.join(dir, "RUBRIC.md"));
  if (!skill.trim() || !rubric.trim()) return null;
  return { type, skill: cap(skill, 9000), rubric: cap(rubric, 7000), gold: cap(read(path.join(dir, "examples", "gold", "README.md")), 3000), bad: cap(read(path.join(dir, "examples", "bad", "README.md")), 3500) };
}

export type PackConfig = { enabled: boolean };
export function readPackConfig(hermesHome: string): PackConfig {
  try {
    return { enabled: (JSON.parse(fs.readFileSync(path.join(hermesHome, "RICK_SKILL_PACKS.json"), "utf8").replace(/^﻿/, "")) as { enabled?: boolean }).enabled === true };
  } catch {
    return { enabled: false };
  }
}

/** Pure. The text pasted into the worker's launch prompt. `memory` = the last few records of the same type (already capped). */
export function packPromptSection(pack: PackText, memory: readonly string[], rules: readonly string[] = []): string {
  return [
    `\n\n===== SKILL PACK: ${pack.type} (READ THIS FIRST: it is the bar your work is judged against; the Inspector scores EVERY rubric line) =====`,
    "Rules: build with this rubric in front of you; you never grade your own work; below the bar your work is sent back with the exact misses (up to 2 times), then the job goes to Michael.",
    "\n--- SKILL (steps that produce an A) ---\n" + pack.skill,
    "\n--- RUBRIC (MUST = needed for B, A = needed for A) ---\n" + pack.rubric,
    pack.gold ? "\n--- GOLD EXAMPLE (what good looks like) ---\n" + pack.gold : "",
    pack.bad ? "\n--- BAD EXAMPLES (Rick's real misses; do not repeat them) ---\n" + pack.bad : "",
    rules.length ? "\n--- RULES LEARNED FROM EARLIER FAILED TRIES (do these THE FIRST TIME; the Inspector checks them) ---\n" + rules.map((r) => `- ${r}`).join("\n") : "",
    memory.length ? "\n--- WHAT RICK LEARNED ON RECENT JOBS OF THIS TYPE (newest first) ---\n" + memory.map((m) => `- ${m}`).join("\n") : "",
    "===== END SKILL PACK =====",
  ].join("\n");
}

/** The rubric the Inspector scores for a type: its own RUBRIC.md plus the RUBRIC.md of every type it `requires` (security-fix requires loop-fix). */
export function rubricForType(repoRoot: string, index: PackIndex | null, type: string): { text: string; lines: RubricLine[] } | null {
  const chain = [...((index?.types[type] as { requires?: string[] } | undefined)?.requires ?? []), type];
  const parts: string[] = [];
  const lines: RubricLine[] = [];
  for (const t of chain) {
    const text = read(path.join(repoRoot, "skills", t, "RUBRIC.md"));
    if (!text.trim()) return null;
    parts.push(`## Rubric of ${t}\n${text}`);
    // A required type's lines are prefixed with its name ("loop-fix MUST 1") so two rubrics that both have a "MUST 1" are scored separately.
    for (const l of parseRubricLines(text)) lines.push(t !== type ? { ...l, id: `${t} ${l.id}` } : l);
  }
  return lines.length ? { text: parts.join("\n\n"), lines } : null;
}
