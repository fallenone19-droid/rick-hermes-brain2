/**
 * Lessons learned: one entry per failure type (lessons/LESSONS.json). Three uses:
 *  - the doctor names the matching lesson when it logs a failure, and counts a REPEAT when a failure shows
 *    up again after the lesson's fix landed;
 *  - worker prompts carry the rule of every lesson marked worker_prompt, so a worker does not repeat it;
 *  - Health shows how many lessons exist and which ones repeated.
 */
import fs from "node:fs";
import path from "node:path";

export type Lesson = {
  id: string;
  title: string;
  area: string;
  /** Recognises the problem in an error message (the "known problem" hint next to it). */
  signature: string;
  /** Optional. What counts as a REPEAT in the doctor log: the line written when the guard itself fails. Without it the signature counts, which also counts the guard working. */
  repeat_signature?: string;
  root_cause: string;
  fix: string;
  fixed_in: string;
  fixed_at: string;
  rule: string;
  worker_prompt: boolean;
  source: string;
};

export type LessonHits = Record<string, { count: number; lastSeen: string; repeats: number }>;

const REQUIRED: Array<keyof Lesson> = ["id", "title", "area", "signature", "root_cause", "fix", "fixed_in", "fixed_at", "rule", "source"];

export function lessonsPath(root = process.env.RICK_REPO_ROOT || process.cwd()): string {
  return path.join(root, "lessons", "LESSONS.json");
}

/** Problems with a lessons list, empty when it is sound. */
export function validateLessons(lessons: unknown): string[] {
  const problems: string[] = [];
  if (!Array.isArray(lessons)) return ["lessons must be a list"];
  const seen = new Set<string>();
  for (const [i, raw] of lessons.entries()) {
    const l = raw as Record<string, unknown>;
    const where = `lesson ${i + 1}${l && l.id ? ` (${l.id})` : ""}`;
    for (const key of REQUIRED) {
      if (typeof l?.[key] !== "string" || !String(l[key]).trim()) problems.push(`${where}: "${key}" is missing`);
    }
    if (typeof l?.worker_prompt !== "boolean") problems.push(`${where}: "worker_prompt" must be true or false`);
    if (typeof l?.id === "string") {
      if (!/^L-\d{3}$/.test(l.id)) problems.push(`${where}: id must look like L-001`);
      if (seen.has(l.id)) problems.push(`${where}: duplicate id`);
      seen.add(l.id);
    }
    if (typeof l?.signature === "string") {
      try {
        new RegExp(l.signature, "i");
      } catch {
        problems.push(`${where}: signature is not a valid pattern`);
      }
    }
    if (typeof l?.repeat_signature === "string") {
      try {
        new RegExp(l.repeat_signature, "i");
      } catch {
        problems.push(`${where}: repeat_signature is not a valid pattern`);
      }
    }
    if (typeof l?.fixed_at === "string" && !Number.isFinite(Date.parse(l.fixed_at))) problems.push(`${where}: fixed_at is not a date`);
  }
  return problems;
}

export function loadLessons(file = lessonsPath()): Lesson[] {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
    const list = parsed?.lessons;
    return validateLessons(list).length ? [] : (list as Lesson[]);
  } catch {
    return [];
  }
}

export function matchLessons(text: string, lessons: Lesson[], field: "signature" | "repeat" = "signature"): Lesson[] {
  return lessons.filter((l) => {
    try {
      return new RegExp(field === "repeat" ? l.repeat_signature ?? l.signature : l.signature, "i").test(text);
    } catch {
      return false;
    }
  });
}

/** " (known problem L-006: <rule>)" for the first lesson that matches, or "". */
export function lessonNote(text: string, lessons: Lesson[]): string {
  const hit = matchLessons(text, lessons)[0];
  return hit ? ` (known problem ${hit.id}: ${hit.rule})` : "";
}

/** Longest rule line a worker sees in the always-on list. Longer rules are cut at a sentence end; the full text stays in the lessons file. */
export const WORKER_RULE_MAX_CHARS = 260;
/** Hard budget for the always-on lessons block. A test fails if every worker lesson no longer fits, so lessons are merged or shortened, never silently dropped. */
export const WORKER_LESSONS_MAX_CHARS = 9000;

function compactRule(rule: string): string {
  const one = rule.replace(/\s+/g, " ").trim();
  if (one.length <= WORKER_RULE_MAX_CHARS) return one;
  const cut = one.slice(0, WORKER_RULE_MAX_CHARS);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "));
  return end > 80 ? cut.slice(0, end + 1) : `${cut.trimEnd()}...`;
}

/**
 * The lessons a worker must read: EVERY worker_prompt lesson, one line each. (It used to take only the first 12, so the newer
 * lessons, L-026 among them, never reached a worker; audit 2026-10-16.) The task-specific block adds the most relevant ones
 * in more detail.
 */
export function workerLessonsPrompt(lessons: Lesson[]): string {
  const picked = lessons.filter((l) => l.worker_prompt);
  if (!picked.length) return "";
  return ["Lessons learned (do not repeat these mistakes):", ...picked.map((l) => `- ${l.id}: ${compactRule(l.rule)}`)].join("\n");
}

const SELF = /known problem L-\d{3}|Repeat of a known problem/i;

/**
 * Count lesson matches in new log lines. A match whose line is dated after the lesson's fix is a repeat.
 * Lines the scanner itself wrote are skipped, so it cannot count its own output.
 */
export function scanLogLines(lines: string[], lessons: Lesson[], prev: LessonHits): { hits: LessonHits; newRepeats: Lesson[] } {
  const hits: LessonHits = JSON.parse(JSON.stringify(prev || {}));
  const newRepeats: Lesson[] = [];
  for (const line of lines) {
    if (SELF.test(line)) continue;
    const stamp = /^(\d{4}-\d{2}-\d{2}T[\d:.]+Z)\s/.exec(line)?.[1] ?? "";
    for (const l of matchLessons(line, lessons, "repeat")) {
      const h = (hits[l.id] ||= { count: 0, lastSeen: "", repeats: 0 });
      h.count += 1;
      if (stamp) h.lastSeen = stamp;
      if (stamp && Date.parse(stamp) > Date.parse(l.fixed_at)) {
        if (h.repeats === 0) newRepeats.push(l);
        h.repeats += 1;
      }
    }
  }
  return { hits, newRepeats };
}

export function renderLessonsMarkdown(lessons: Lesson[]): string {
  const out = [
    "# Rick lessons learned",
    "",
    "Generated from `lessons/LESSONS.json` in the repo. Do not edit this file; change the JSON through a PR.",
    "",
    `${lessons.length} lessons. One per failure type: how to recognise it, why it happened, what fixed it, and the rule that stops it coming back.`,
    "",
  ];
  for (const l of lessons) {
    out.push(`## ${l.id}: ${l.title}`, "", `- **Area:** ${l.area}`, `- **Looks like:** \`${l.signature}\``, `- **Why it happened:** ${l.root_cause}`, `- **Fix:** ${l.fix} (${l.fixed_in})`, `- **Rule:** ${l.rule}`, `- **Worker prompts carry it:** ${l.worker_prompt ? "yes" : "no"}`, `- **Source:** ${l.source}`, "");
  }
  return out.join("\n");
}
