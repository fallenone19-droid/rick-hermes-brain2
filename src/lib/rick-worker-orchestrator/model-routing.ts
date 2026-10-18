/**
 * Model routing by JOB TYPE (Michael 2026-10-17, extends Rick's hybrid routing #22). ONE-DAY TEST, shipped OFF.
 *
 *   code_build        apps, sites, games, product pipelines           the strongest coding model on the account's list
 *   research_writing  market research, skill notes, listings, proposals   the strongest reasoning model (Grok if available)
 *   small_simple      small, simple jobs                              composer-2.5
 *   claude_only       loop and security                               NOT Cursor: Claude Code builds it (claude-routing.ts)
 *   a 2nd try after an Inspector fail                                 one tier up (the next model in the type's ladder)
 *
 * Tie-breaker: when two models are equal on the benchmark, the non-Claude one wins, because the Inspector is Claude and a judge should not
 * mostly grade its own family's work. "Equal" = within EQUAL_WITHIN_POINTS on CursorBench.
 *
 * Every launch is counted at its estimated cost (below, from CursorBench's own cost per task) against the cap, not at one flat number.
 * Nothing here is used unless RICK_MODEL_ROUTING.json says {"enabled": true}; until then the cheap model runs every first try, as now.
 */
import fs from "node:fs";
import path from "node:path";
import { taskNeedsRealCoder } from "./cursor-model";

/** Same value as CURSOR_CHEAP_MODEL_ID in cursor-model.ts (a literal here so the two files can import each other without an initialisation cycle). */
const CHEAP = "composer-2.5";

export type JobType = "code_build" | "research_writing" | "small_simple" | "claude_only";

export type RoutedModel = { id: string; params?: Array<{ id: string; value: string }>; label: string; estCostUsd: number; billing: "pool" | "credit"; claude: boolean };

/** Estimated cost of one Rick task per model: CursorBench 4.0 "cost per task" at High effort (cursor.com/cursorbench, read 2026-10-17). An ESTIMATE, not Rick's own measurement. */
export const MODELS: Record<string, RoutedModel> = {
  "composer-2.5": { id: "composer-2.5", params: [{ id: "fast", value: "false" }], label: "Composer 2.5", estCostUsd: 0.68, billing: "pool", claude: false },
  "grok-4.7": { id: "grok-4.7", label: "Grok 4.7", estCostUsd: 4.69, billing: "pool", claude: false },
  "gemini-4-argon": { id: "gemini-4-argon", label: "Gemini 4 Argon", estCostUsd: 4.57, billing: "credit", claude: false },
  "claude-opus-5-5": { id: "claude-opus-5-5", label: "Claude Opus 5.5", estCostUsd: 3.97, billing: "credit", claude: true },
  "claude-sonnet-5-5": { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", estCostUsd: 1.2, billing: "credit", claude: true },
  "gpt-5.6-sol": { id: "gpt-5.6-sol", label: "GPT-5.6 Sol", estCostUsd: 2.85, billing: "credit", claude: false },
};

export const EQUAL_WITHIN_POINTS = 5;

/** CursorBench 4.0 coding scores (High effort) of the strongest models on this account's list. Coding only: Cursor publishes no writing or research benchmark. */
export const CODING_SCORES: Array<{ id: string; score: number }> = [
  { id: "claude-opus-5-5", score: 56.0 },
  { id: "gemini-4-argon", score: 52.9 },
  { id: "claude-sonnet-5-5", score: 47.8 },
  { id: "grok-4.7", score: 43.9 },
  { id: "gpt-5.6-sol", score: 35.7 },
];

/** Pure. The best model by score, except that a non-Claude model within `within` points of the best wins (the Inspector is Claude). `available` limits the choice to valid ids. */
export function pickBest(scores: ReadonlyArray<{ id: string; score: number }>, available?: ReadonlySet<string>, within = EQUAL_WITHIN_POINTS): string | null {
  const pool = scores.filter((s) => !available || available.has(s.id)).sort((a, b) => b.score - a.score);
  if (!pool.length) return null;
  const best = pool[0];
  const nonClaude = pool.find((s) => !MODELS[s.id]?.claude && best.score - s.score <= within);
  return (nonClaude ?? best).id;
}

/** The ladder per type, first = first try, second = one tier up. Each rung lists fallbacks in order (used when the first is not valid for the account). */
export const LADDERS: Record<Exclude<JobType, "claude_only">, { first: string[]; tierUp: string[] }> = {
  // Coding: best by benchmark with the non-Claude tie-break (Argon within 5 points of Opus), one tier up = Opus 5.5.
  code_build: { first: ["gemini-4-argon", "claude-opus-5-5", "grok-4.7"], tierUp: ["claude-opus-5-5", "gemini-4-argon"] },
  // Research and writing: Michael's pick, Grok (Cursor's flagship, in the plan pool). Cursor has no writing benchmark, so this is a choice, not a score. One tier up = Opus 5.5.
  research_writing: { first: ["grok-4.7", "gemini-4-argon"], tierUp: ["claude-opus-5-5", "gemini-4-argon"] },
  // Small jobs: the cheap pool model; one tier up = Grok 4.7.
  small_simple: { first: [CHEAP], tierUp: ["grok-4.7", "claude-sonnet-5-5"] },
};

const CODE_MARKERS = /\b(app|apps|site|sites|website|game|games|pipeline|builder|generator|page|pages|ui|command center|phone|script|src\/|code|test|tests|api|integration|bot|wire|wired)\b/i;
const RESEARCH_MARKERS = /\b(research|market|skill|skills|playbook|listing|listings|proposal|proposals|notes?|score|scoring|idea|ideas|summary|copy|write|writing|report|analysis|compare|survey|brief|outline|setup|adopt|evals?|economics)\b/i;
const SMALL_MARKERS = /\b(typo|rename|readme|docs?|wording|label|one line|tweak|small|trivial)\b/i;
/** Words that mean the job's OUTPUT is code, whatever else the title says. */
const STRONG_CODE = /\b(pipeline|command center|phone app|in the app|app card|page|ui|src\/|script|game|games|website|site|builder|generator|dashboard|card)\b/i;
/** Words that mean the job's OUTPUT is a document or a decision. */
const STRONG_RESEARCH = /\b(research|playbook|skill notes?|listings?|proposals?|scoring|ideas?|market|survey|economics|adopt|setup|pilot)\b/i;

/** Pure. A job's type from its roadmap item and title. `override` (from RICK_MODEL_ROUTING.json) wins. */
export function classifyJobType(roadmapItem: string, title: string, overrides: Readonly<Record<string, JobType>> = {}): { type: JobType; basis: string } {
  const item = roadmapItem.toLowerCase();
  for (const [prefix, type] of Object.entries(overrides)) if (item.startsWith(prefix.toLowerCase())) return { type, basis: `override ${prefix}` };
  if (taskNeedsRealCoder(roadmapItem, title)) return { type: "claude_only", basis: "loop or security work" };
  // A trust-ladder plan task (`plan-<item>`) writes ONE document, never code, whatever the title's subject is
  // (its title names the thing the plan is about, e.g. "coloring book pages", which would look like building words).
  if (item.startsWith("plan-")) return { type: "research_writing", basis: "trust-ladder plan: a document, not code" };
  const head = `${roadmapItem} ${String(title).split("\n")[0]}`;
  if (SMALL_MARKERS.test(head) && !CODE_MARKERS.test(head)) return { type: "small_simple", basis: "small-job words" };
  const sc = STRONG_CODE.test(head);
  const sr = STRONG_RESEARCH.test(head);
  if (sc && !sr) return { type: "code_build", basis: "output is code (building words)" };
  if (sr && !sc) return { type: "research_writing", basis: "output is a document or decision (research or writing words)" };
  if (sc && sr) {
    // Both: a document noun (playbook, skill note, research, ideas) wins unless the title says the output lives in the product.
    return /\b(command center|phone app|in the app|app card|pipeline|src\/|script)\b/i.test(head) ? { type: "code_build", basis: "both kinds of words; the output lives in the product" } : { type: "research_writing", basis: "both kinds of words; a document is the output" };
  }
  if (CODE_MARKERS.test(head)) return { type: "code_build", basis: "weak building words" };
  if (RESEARCH_MARKERS.test(head)) return { type: "research_writing", basis: "weak research or writing words" };
  return { type: "small_simple", basis: "default (nothing matched; cheapest)" };
}

export type RoutingConfig = { enabled: boolean; overrides: Record<string, JobType> };

export function readRoutingConfig(hermesHome: string): RoutingConfig {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(hermesHome, "RICK_MODEL_ROUTING.json"), "utf8").replace(/^﻿/, "")) as Partial<RoutingConfig>;
    return { enabled: raw.enabled === true, overrides: raw.overrides && typeof raw.overrides === "object" ? (raw.overrides as Record<string, JobType>) : {} };
  } catch {
    return { enabled: false, overrides: {} };
  }
}

export type RouteDecision = { type: JobType; basis: string; model: RoutedModel | null; tier: "first" | "tier_up"; reason: string };

/** Pure. The model for one launch. `available` = ids valid for the account (null = unknown: trust the table). `qualityRedos` = how often the Inspector sent this task back. */
export function routeJob(opts: { roadmapItem: string; title: string; qualityRedos: number; available?: ReadonlySet<string> | null; overrides?: Record<string, JobType> }): RouteDecision {
  const { type, basis } = classifyJobType(opts.roadmapItem, opts.title, opts.overrides);
  if (type === "claude_only") return { type, basis, model: null, tier: "first", reason: "loop and security work goes to Claude Code, not Cursor" };
  const tier = opts.qualityRedos >= 1 ? "tier_up" : "first";
  const ladder = LADDERS[type][tier === "tier_up" ? "tierUp" : "first"];
  const ok = (id: string) => !opts.available || opts.available.has(id);
  const id = ladder.find(ok) ?? (ok(CHEAP) ? CHEAP : ladder[0]);
  const model = MODELS[id] ?? { id, label: id, estCostUsd: 1, billing: "credit" as const, claude: id.startsWith("claude") };
  return { type, basis, model, tier, reason: tier === "tier_up" ? "2nd try after an Inspector fail: one tier up" : "first try" };
}

/** The account's valid model ids as last read by the doctor's startup check (rick-loop-doctor/cursor-models.json), or null when unknown. */
export function readAvailableModelIds(hermesHome: string): Set<string> | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(hermesHome, "rick-loop-doctor", "cursor-models.json"), "utf8")) as { ok?: boolean; ids?: string[] };
    return raw.ok && Array.isArray(raw.ids) && raw.ids.length ? new Set(raw.ids) : null;
  } catch {
    return null;
  }
}
