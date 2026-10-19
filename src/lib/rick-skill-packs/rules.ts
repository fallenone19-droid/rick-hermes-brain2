/**
 * LEARN FROM EVERY B (Michael 2026-10-18): when a task finally passes, compare what the failed tries were told with the version that passed,
 * and keep 1 to 3 short GENERAL rules for that job type: lessons that would help the NEXT, DIFFERENT job of the type (never a file, a line, a test number or a task name). Rules live next to the skill pack's memory
 * (hermes/rick-skill-memory/<type>.rules.json), are merged with the existing ones (no duplicates; a repeat just counts), are capped, and are
 * given to the next worker of that type at the start of its job. The Inspector checks they were followed.
 * Never throws into an inspection: a rule that cannot be written is a missed lesson, not a failed inspection.
 */
import fs from "node:fs";
import path from "node:path";
import { scrubText } from "../rick-loop-doctor/mirror";

export const MAX_RULES = 10;
export const RULE_CHARS = 200;
export const RULES_PER_JOB = 3;
export const RULES_IN_PROMPT = 8;

export type Rule = { id: string; text: string; addedAt: string; item: string; seen: number };
export type FailedTry = { grade: string; wrong: string[]; fix: string[]; pattern: string };
export type PassedTry = { grade: string; ran: string[]; pattern: string };
export type DistillInput = { type: string; item: string; failed: FailedTry[]; passed: PassedTry };
export type Distiller = (input: DistillInput) => Promise<string[]>;

const file = (hermesHome: string, type: string) => path.join(hermesHome, "rick-skill-memory", `${type.replace(/[^a-z0-9-]/gi, "_")}.rules.json`);

export function readRules(hermesHome: string, type: string): Rule[] {
  try {
    const raw = JSON.parse(fs.readFileSync(file(hermesHome, type), "utf8")) as { rules?: Rule[] };
    return Array.isArray(raw.rules) ? raw.rules : [];
  } catch {
    return [];
  }
}

function writeRules(hermesHome: string, type: string, rules: Rule[]): void {
  const f = file(hermesHome, type);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify({ type, rules }, null, 1)}\n`, "utf8");
  fs.renameSync(tmp, f);
}

/** One plain sentence: no ids, no hashes, no PR numbers, no secrets, one line, capped. Empty when nothing usable is left. */
export function cleanRule(raw: string): string {
  const t = scrubText(String(raw ?? ""))
    .replace(/\bdhg_[a-f0-9]+\b/gi, "")
    .replace(/\b(?=[0-9a-f]*\d)[0-9a-f]{7,40}\b/gi, "")
    .replace(/\b(PR|pull request)\s*#?\d+\b/gi, "the pull request")
    .replace(/^[\s\-*\d.)]+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length < 15) return "";
  return t.length > RULE_CHARS ? `${t.slice(0, RULE_CHARS - 1).replace(/\s+\S*$/, "")}.` : t;
}

/**
 * Why a rule is too specific to help the next, different job (empty string when it is general): a file path or file name, a line number or range, a test or step
 * number, a roadmap task name, a code identifier, a placeholder that points at one document. Pure.
 */
const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function whyTooSpecific(text: string, item = ""): string {
  const t = String(text ?? "");
  if (/(?:^|[\s(`'"])(?:[\w.-]+\/)+[\w.-]+/.test(t) || /\b[\w-]+\.(?:ts|tsx|mts|js|mjs|json|md|sh|ps1|py|css|html)\b/i.test(t)) return "names a file or path";
  // A line reference needs the word "line" (or a file:line form): ranges like "3-5 options" or "end-to-end" are ordinary words and numbers.
  if (/\blines?\s*\d|\bat lines?\b|\.[a-z]{1,4}:\d+\b/i.test(t)) return "names a line number or range";
  if (/\b(?:test|step|section|sections|milestone|row)s?\s*#?\d+\b/i.test(t)) return "names a numbered test, step or section";
  // A task name looks like a roadmap item: a known prefix, or a hex tail, or the item itself.
  if (/\b(?:plan|loop|michael|income|skill|rick|cc|omni|lesson|loop-lesson-fix)-[a-z0-9]+(?:-[a-z0-9]+)+\b/.test(t) || /\b[a-z][a-z0-9]*(?:-[a-z0-9]+)+-[0-9a-f]{6}\b/.test(t) || (norm(item).length > 5 && norm(t).includes(norm(item.replace(/-[0-9a-f]{6}$/, ""))))) return "names a task or item";
  // A code identifier: a call, snake_case or UPPER_SNAKE, or camelCase with two humps ("iPhone" and "JavaScript" are words).
  if (/\b[a-z]+[A-Z]\w*\(|\b[a-z]+[A-Z][a-z]+[A-Z]\w*\b|\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b|\b[a-z]+_[a-z0-9_]+\b/.test(t)) return "names a code identifier";
  if (/\bthat (?:test|plan|writer|section)\b|\bthe (?:failed|failing) (?:rejection|assertion) in\b/i.test(t)) return "points at one specific document";
  return "";
}

const STOP = new Set(["the", "a", "an", "and", "or", "to", "of", "in", "on", "for", "is", "are", "be", "that", "it", "with", "every", "each", "before", "after", "first", "time", "do", "this", "make", "sure", "always"]);
const tokens = (s: string): Set<string> => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, "")));

/** Pure: two rules say the same thing when most of the smaller one's words are in the other. */
export function sameRule(a: string, b: string): boolean {
  const ta = tokens(a), tb = tokens(b);
  if (!ta.size || !tb.size) return false;
  let common = 0;
  for (const w of ta) if (tb.has(w)) common += 1;
  return common / Math.min(ta.size, tb.size) >= 0.7;
}

/** Pure. Duplicates among the rules merge into one (the one seen most keeps its words, the counts add up). */
export function consolidate(rules: readonly Rule[]): Rule[] {
  const out: Rule[] = [];
  for (const r of [...rules].sort((a, b) => b.seen - a.seen || b.addedAt.localeCompare(a.addedAt))) {
    const hit = out.find((o) => sameRule(o.text, r.text));
    if (hit) hit.seen += r.seen;
    else out.push({ ...r });
  }
  return out;
}

/**
 * Pure. Only GENERAL candidates are kept (see whyTooSpecific). A candidate that repeats an existing rule makes that rule count one more; the rest are new.
 * Existing rules that are too specific are dropped and duplicates merged. The list stays at MAX_RULES (most seen, then newest, stay).
 */
export function mergeRules(existing: readonly Rule[], candidates: readonly string[], item: string, now: Date): { rules: Rule[]; added: string[]; merged: number; rejected: Array<{ text: string; why: string }> } {
  const rules = consolidate(existing.filter((r) => !whyTooSpecific(r.text)));
  const added: string[] = [];
  const rejected: Array<{ text: string; why: string }> = [];
  let merged = 0;
  for (const raw of candidates.slice(0, RULES_PER_JOB)) {
    const text = cleanRule(raw);
    if (!text) continue;
    const why = whyTooSpecific(text, item);
    if (why) {
      rejected.push({ text, why });
      continue;
    }
    const hit = rules.find((r) => sameRule(r.text, text));
    if (hit) {
      hit.seen += 1;
      merged += 1;
      continue;
    }
    rules.push({ id: `r${Date.parse(now.toISOString()).toString(36)}${rules.length}`, text, addedAt: now.toISOString(), item: item.slice(0, 100), seen: 1 });
    added.push(text);
  }
  rules.sort((a, b) => b.seen - a.seen || b.addedAt.localeCompare(a.addedAt));
  return { rules: rules.slice(0, MAX_RULES), added, merged, rejected };
}

/** The lines a worker (and the Inspector) is shown: the most repeated first. */
export function rulesLines(hermesHome: string, type: string, n = RULES_IN_PROMPT): string[] {
  return readRules(hermesHome, type).slice(0, n).map((r) => r.text);
}

/** Without a model: the Inspector's fix lines that happen to be GENERAL (most are about one document and are skipped: no rule is better than a rule that cannot help the next job). */
export function fallbackDistill(input: DistillInput): string[] {
  const out: string[] = [];
  for (const f of [...input.failed].reverse()) for (const fix of f.fix) {
    const t = cleanRule(fix);
    if (!t || whyTooSpecific(t, input.item) || out.some((o) => sameRule(o, t))) continue;
    out.push(/^(always|never|do|make|run|check|open|add|use|write|keep|put|name|list|show|state|choose|specify)\b/i.test(t) ? t : `${t.charAt(0).toUpperCase()}${t.slice(1)}`);
  }
  return out.slice(0, RULES_PER_JOB);
}

export function distillPrompt(input: DistillInput): string {
  const tries = input.failed.map((f, i) => `FAILED TRY ${i + 1} (grade ${f.grade}, pattern: ${f.pattern})\nWhat was wrong: ${f.wrong.slice(0, 5).join(" | ")}\nHow to fix it: ${f.fix.slice(0, 5).join(" | ")}`).join("\n\n");
  return [
    `Rick's workers build jobs of type "${input.type}". One job (${input.item}) failed its quality check ${input.failed.length} time(s) and then passed.`,
    "Look at WHY the failed tries failed and write 1 to 3 GENERAL lessons for this kind of job: things a worker should do the first time on the NEXT job of this type, even if it is about something completely different from this one.",
    "A rule is general when it would still make sense if this task, its files and its subject were swapped for another. Each rule: one sentence under 200 characters, an instruction starting with a verb.",
    "NEVER put in a rule: a file name or path, a line number or range, a test or step or section number, a task or item name, a function or variable name, a pull request number, an id or a hash.",
    "Good: \"Make every break test target what its assertion actually observes.\" Good: \"Name one explicit policy for a missing setting, never two.\" Bad: \"At line 150 of the plan, construct the root without normalization.\" Bad: \"Change only the weekly card plan and add an Update-log row.\"",
    "Skip anything already obvious or true of every job, and anything that only fixes this one document.",
    "Answer with a JSON array of strings and nothing else.",
    "",
    tries,
    "",
    `PASSING TRY (grade ${input.passed.grade}, pattern: ${input.passed.pattern})\nWhat the inspector checked: ${input.passed.ran.slice(0, 6).join(" | ")}`,
  ].join("\n");
}

export function parseRules(text: string): string[] {
  const m = /\[[\s\S]*\]/.exec(text);
  if (!m) return [];
  try {
    const v = JSON.parse(m[0]);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export type LearnResult = { learned: boolean; added: string[]; merged: number; via: "model" | "fixes" | "none"; /** Candidates thrown away as too specific, with the reason. */ rejected?: Array<{ text: string; why: string }> };

/** Learn from one finally-passed job. `distill` is the model call (injected); on any failure the Inspector's own fix lines are used. */
export async function learnFromPass(opts: { hermesHome: string; type: string; item: string; failed: FailedTry[]; passed: PassedTry; distill?: Distiller; now?: Date }): Promise<LearnResult> {
  if (!opts.failed.length) return { learned: false, added: [], merged: 0, via: "none" };
  const now = opts.now ?? new Date();
  const input: DistillInput = { type: opts.type, item: opts.item, failed: opts.failed, passed: opts.passed };
  let candidates: string[] = [];
  const modelRejected: Array<{ text: string; why: string }> = [];
  let via: LearnResult["via"] = "fixes";
  if (opts.distill) {
    try {
      const cleaned = (await opts.distill(input)).map(cleanRule).filter(Boolean);
      for (const c of cleaned) {
        const why = whyTooSpecific(c, opts.item);
        if (why) modelRejected.push({ text: c, why });
        else candidates.push(c);
      }
      if (candidates.length) via = "model";
    } catch {
      candidates = [];
    }
  }
  if (!candidates.length) candidates = fallbackDistill(input);
  if (!candidates.length) return { learned: false, added: [], merged: 0, via: "none", rejected: modelRejected };
  const merged = mergeRules(readRules(opts.hermesHome, opts.type), candidates, opts.item, now);
  try {
    writeRules(opts.hermesHome, opts.type, merged.rules);
  } catch {
    return { learned: false, added: [], merged: 0, via: "none" };
  }
  return { learned: merged.added.length + merged.merged > 0, added: merged.added, merged: merged.merged, via, rejected: [...modelRejected, ...merged.rejected] };
}
