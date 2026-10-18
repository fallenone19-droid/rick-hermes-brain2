/**
 * Model routing by JOB TYPE (Michael 2026-10-17), REPLACED 2026-10-18 (Other Models read 48% at 2:50 PM ET, 100% USED at 5:35 PM ET):
 *
 *   small_simple                          1 Composer 2.5 Fast   2 Grok 4.6   3 Grok 4.7
 *   code, plans, research, writing        1 Grok 4.6 (Medium)   2 Grok 4.7   3 Composer 2.5 Fast
 *   claude_only (loop and security)       NOT Cursor: Claude Code builds it (claude-routing.ts)
 *
 * The try number is how often the Inspector already sent the task back; after the third failed try the task goes to the Claude Code queue
 * or to Michael (the redo limit), as before. Grok and Composer draw on Cursor Models. NOTHING may use Other Models (Opus, Argon, GPT-5.6 Sol,
 * Gemini, Sonnet) until the reset on 2026-11-15 (OTHER_MODELS_OFF_UNTIL), and not afterwards while the level is unknown or at 85% or more.
 * On-demand is never used. Muse Wonder and Claude Fable stay OFF (NEVER_ROUTE). Auto ("default") is not used: it may pick an Other Models model.
 *
 * Tie-breaker (CODING_SCORES / pickBest) is kept for the report only.
 *
 * Every launch is counted at its estimated cost against the buckets. Estimates are CursorBench cost per task times SPEND_CALIBRATION;
 * they are ESTIMATES, never Cursor's invoice (the reading file RICK_CURSOR_SPEND.json carries Michael's real dashboard numbers).
 * Nothing here is used unless RICK_MODEL_ROUTING.json says {"enabled": true}; until then the cheap model runs every first try, as now.
 */
import fs from "node:fs";
import path from "node:path";
import { taskNeedsRealCoder } from "./cursor-model";
import { bucketOfModel } from "../rick-loop-doctor/spend-buckets";

/** Same value as CURSOR_CHEAP_MODEL_ID in cursor-model.ts (a literal here so the two files can import each other without an initialisation cycle). */
const CHEAP = "composer-2.5";

export type JobType = "code_build" | "research_writing" | "small_simple" | "claude_only";

/** Models Rick never routes to unless Michael says so (2026-10-18). */
export const NEVER_ROUTE: ReadonlySet<string> = new Set(["muse-wonder-1.0", "claude-fable-5-1", "claude-fable-5"]);

/** No daily Grok limit any more (Grok is the first-line model since 2026-10-18; the old limit of 2 a day applied when it was only a third try). */
export const MAX_GROK_PER_DAY = 1_000_000;

/** Other Models at or above this estimated percentage (or unknown): nothing routes to it. */
export const OTHER_MODELS_GUARD_PCT = 85;
/** Michael 2026-10-18 5:35 PM ET: Other Models is 100% used until it resets on Nov 15. Nothing routes to it before this moment, whatever the level says. */
export const OTHER_MODELS_OFF_UNTIL = Date.parse("2026-11-15T00:00:00Z");

/** Michael's dashboard (2026-10-17): real spend about $41 against Rick's tracked $31.57. Estimates are multiplied by this and always labelled estimates. */
export const SPEND_CALIBRATION = 1.3;

export type RoutedModel = { id: string; params?: Array<{ id: string; value: string }>; label: string; estCostUsd: number; billing: "pool" | "credit"; claude: boolean };

const est = (usd: number) => Math.round(usd * SPEND_CALIBRATION * 100) / 100;

/** Estimated cost of one Rick task per model (CursorBench figure times SPEND_CALIBRATION): CursorBench 4.0 "cost per task" at High effort (cursor.com/cursorbench, read 2026-10-17). An ESTIMATE, not Rick's own measurement. */
export const MODELS: Record<string, RoutedModel> = {
  // The params are the Medium variants from Cursor's own model list (read 2026-10-18 with --cursor-model-details).
  "composer-2.5": { id: "composer-2.5", params: [{ id: "fast", value: "true" }], label: "Composer 2.5 (Fast)", estCostUsd: est(0.68), billing: "pool", claude: false },
  // Standard = Medium effort, not Fast (Cursor's list for grok-4.6 offers fast=false). The cost is a guess (no CursorBench figure): half of Grok 4.7 High.
  "grok-4.6": { id: "grok-4.6", params: [{ id: "effort", value: "medium" }, { id: "fast", value: "false" }], label: "Grok 4.6 (Medium)", estCostUsd: est(2.4), billing: "pool", claude: false },
  default: { id: "default", label: "Auto", estCostUsd: est(1), billing: "pool", claude: false },
  "gemini-4-argon": { id: "gemini-4-argon", params: [{ id: "reasoning_effort", value: "medium" }], label: "Gemini 4 Argon (Medium)", estCostUsd: est(4.57), billing: "credit", claude: false },
  "gpt-5.6-sol": { id: "gpt-5.6-sol", params: [{ id: "context", value: "272k" }, { id: "reasoning", value: "medium" }, { id: "fast", value: "false" }], label: "GPT-5.6 Sol (Medium)", estCostUsd: est(2.85), billing: "credit", claude: false },
  "claude-opus-5-5": { id: "claude-opus-5-5", params: [{ id: "context", value: "300k" }, { id: "effort", value: "medium" }, { id: "fast", value: "false" }], label: "Claude Opus 5.5 (Medium)", estCostUsd: est(3.97), billing: "credit", claude: true },
  "grok-4.7": { id: "grok-4.7", params: [{ id: "context", value: "256k" }, { id: "reasoning_effort", value: "high" }, { id: "fast", value: "false" }], label: "Grok 4.7 (High)", estCostUsd: est(4.69), billing: "pool", claude: false },
  "claude-sonnet-5-5": { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", estCostUsd: est(1.2), billing: "credit", claude: true },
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

/** The model ids per try. Each try lists fallbacks in order (used when the first is not valid for the account). */
export type Ladder = { tries: [string[], string[], string[]] };
// Cursor Models only (Grok and Composer). Opus 5.5 is out until Other Models resets (OTHER_MODELS_OFF_UNTIL).
const GROK_TRY2 = ["grok-4.7"];
const COMPOSER_TRY3 = ["composer-2.5"];
const GROK_TRY3 = ["grok-4.7"];
/** Ids the ladders try first when the account lists them, but that are not required to exist (no alert when absent). */
export const OPTIONAL_MODEL_IDS: ReadonlySet<string> = new Set([]);

/** Every required model id in the ladders (what the startup check validates). */
export function requiredLadderModelIds(): string[] {
  return [...new Set(Object.values(LADDERS).flatMap((l) => l.tries.flat()))].filter((id) => !OPTIONAL_MODEL_IDS.has(id));
}

export const LADDERS: Record<Exclude<JobType, "claude_only">, Ladder> = {
  code_build: { tries: [["grok-4.6"], GROK_TRY2, COMPOSER_TRY3] },
  research_writing: { tries: [["grok-4.6"], GROK_TRY2, COMPOSER_TRY3] },
  small_simple: { tries: [[CHEAP], ["grok-4.6"], GROK_TRY3] },
};

/** Try number from how often the Inspector sent the task back: 0 -> try 1, 1 -> try 2, 2 or more -> try 3 (Grok). */
export function tryIndex(qualityRedos: number): 0 | 1 | 2 {
  return qualityRedos >= 2 ? 2 : qualityRedos >= 1 ? 1 : 0;
}

/** Pure. How many Grok launches were made on the UTC day of `now`. */
export function grokLaunchesToday(jobs: ReadonlyArray<{ created_at?: string | null; result_metadata?: { cursor_model?: string | null } | null }>, now: Date): number {
  const day = now.toISOString().slice(0, 10);
  return jobs.filter((j) => String(j.created_at || "").slice(0, 10) === day && String(j.result_metadata?.cursor_model || "").startsWith("grok")).length;
}

/** The notice for a launch, or null when it is not a Grok launch. */
export function grokNoticeForLaunch(modelId: string | null | undefined, task: string): string | null {
  return String(modelId || "").startsWith("grok") ? grokNotice(task) : null;
}

/** The doctor's one log line for tasks that only wait for tomorrow's Grok allowance, or null. */
export function grokWaitLine(items: readonly string[], used: number): string | null {
  return items.length ? `${items.length} task(s) wait for tomorrow's Grok allowance (${used} of ${MAX_GROK_PER_DAY} used today): ${items.slice(0, 4).join(", ")}.` : null;
}

/** The notice Michael gets in the app when a third try runs on Grok. */
export function grokNotice(task: string): string {
  return `Used Grok on ${task}: tries 1-2 failed the Inspector.`;
}

/** Pure. The roadmap items of runnable tasks that are only waiting for tomorrow's Grok allowance. */
export function grokWaiting(tasks: ReadonlyArray<{ roadmap_item: string; quality_redos?: number | null }>, jobs: Parameters<typeof grokLaunchesToday>[0], now: Date): string[] {
  return tasks.filter((t) => !grokAllowance({ enabled: true, qualityRedos: t.quality_redos ?? 0, jobs, now }).allowed).map((t) => t.roadmap_item);
}

/** Pure. May this task start now? A third try (Grok) waits for tomorrow once MAX_GROK_PER_DAY Grok launches were made today. Routing off: always. */
export function grokAllowance(opts: { enabled: boolean; qualityRedos: number; jobs: ReadonlyArray<{ created_at?: string | null; result_metadata?: { cursor_model?: string | null } | null }>; now: Date }): { allowed: boolean; usedToday: number } {
  const used = grokLaunchesToday(opts.jobs, opts.now);
  if (!opts.enabled || tryIndex(opts.qualityRedos) < 2) return { allowed: true, usedToday: used };
  return { allowed: used < MAX_GROK_PER_DAY, usedToday: used };
}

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

export type RouteDecision = { type: JobType; basis: string; model: RoutedModel | null; tier: "first" | "tier_up" | "grok"; try: 1 | 2 | 3; reason: string };

/** Pure. The model for one launch. `available` = ids valid for the account (null = unknown: trust the table). `qualityRedos` = how often the Inspector sent this task back. */
export function routeJob(opts: { roadmapItem: string; title: string; qualityRedos: number; available?: ReadonlySet<string> | null; overrides?: Record<string, JobType>; /** Estimated Other Models percentage; null or undefined = unknown, treated as high. */ otherModelsPct?: number | null; now?: Date }): RouteDecision {
  const { type, basis } = classifyJobType(opts.roadmapItem, opts.title, opts.overrides);
  const idx = tryIndex(opts.qualityRedos);
  const tier = idx === 2 ? "grok" : idx === 1 ? "tier_up" : "first";
  const tryNo = (idx + 1) as 1 | 2 | 3;
  if (type === "claude_only") return { type, basis, model: null, tier: "first", try: 1, reason: "loop and security work goes to Claude Code, not Cursor" };
  // The account list is only trusted when it is known; an id on the NEVER_ROUTE list is never chosen, whatever the table or an override says.
  // Other Models guard: before the Nov 15 reset, at 85% or more, or when the level is not known, nothing routes to a model that draws on Other Models.
  const guardOn = (opts.now ?? new Date()).getTime() < OTHER_MODELS_OFF_UNTIL || !(typeof opts.otherModelsPct === "number" && Number.isFinite(opts.otherModelsPct) && opts.otherModelsPct < OTHER_MODELS_GUARD_PCT);
  const ok = (id: string) => !NEVER_ROUTE.has(id) && (!opts.available || opts.available.has(id)) && id !== "default" && Boolean(MODELS[id]) && !(guardOn && bucketOfModel(id) === "other_models");
  const ladder = LADDERS[type].tries[idx];
  // Nothing valid in the rung: Composer (Cursor Models), never Auto (it may pick an Other Models model) and never an id the account refuses.
  // If not even Composer passes (the account refuses it), no model is returned: a guard-rejected candidate is never handed back (the caller then uses its own cheap Composer default).
  const id = ladder.find(ok) ?? (ok("composer-2.5") ? "composer-2.5" : null);
  if (!id) return { type, basis, model: null, tier, try: tryNo, reason: "no model this account may use that is also safe for the buckets: the caller's own Composer default runs" };
  const model = MODELS[id]!;
  const reason = idx === 2 ? `3rd try: tries 1 and 2 both failed the Inspector, so ${model.label}` : idx === 1 ? `2nd try after an Inspector fail: ${model.label}` : "first try";
  return { type, basis, model, tier, try: tryNo, reason };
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

/** The estimated Other Models percentage the doctor wrote this pass (rick-spend/BUCKETS.json), or null when it is missing, unreadable or older than 3 hours: unknown means high. */
export function readOtherModelsPct(hermesHome: string, now: Date = new Date()): number | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(hermesHome, "rick-spend", "BUCKETS.json"), "utf8")) as { updated_at?: string; buckets?: Array<{ id?: string; pct?: number | null }> };
    const at = Date.parse(String(raw.updated_at || ""));
    if (!Number.isFinite(at) || now.getTime() - at > 3 * 3_600_000) return null;
    const pct = raw.buckets?.find((b) => b.id === "other_models")?.pct;
    return typeof pct === "number" && Number.isFinite(pct) ? pct : null;
  } catch {
    return null;
  }
}
