import { MODELS, routeJob } from "./model-routing";
/**
 * Cursor cloud worker model choice. With routing ON (RICK_MODEL_ROUTING.json) the model depends on the JOB TYPE (model-routing.ts); with it OFF every first try runs on the cheap model. A 2nd try after an Inspector fail goes one tier up.
 * Loop and security tasks never go to Cursor (claude-routing.ts).
 */

export const CURSOR_CHEAP_MODEL_ID = "composer-2.5";
/**
 * The best Claude model Cursor lists for this account (read from Cursor's own list on 2026-10-17, 46 models). The old name
 * "claude-4-sonnet-thinking" is not in the list: Cursor answered HTTP 400 "not available or invalid" on every launch. Opus 5.5 costs about
 * 8 times Composer per token ($4 / $20 against $0.50 / $2.50 per million). Sonnet 5.5 ("claude-sonnet-5-5", $2 / $10) is the cheaper step
 * down. The startup check (cursor-models.ts, doctor) alerts Michael once if this name ever stops being valid.
 */
export const CURSOR_PREMIUM_MODEL_ID = "claude-opus-5-5";

const CORE_LOOP_MARKERS = [
  "scripts/rick-loop-doctor",
  "scripts/rick-permanent-watchdog",
  "scripts/rick-watchdog-pass",
  "scripts/rick-sentinel",
  "scripts/sync-hermes",
  "src/lib/rick-loop-doctor/",
  "src/lib/rick-discord-human-gate/",
  "src/lib/rick-development-supervisor/",
];

/** Security and loop tasks need a real AI coder. They never go to a scripted stand-in, whatever else is down. */
export function taskNeedsRealCoder(roadmapItem: string, title: string): boolean {
  const item = roadmapItem.toLowerCase();
  // Level 1 of the trust ladder: a PLAN for a core fix (a loop OR a security fix) is a document a Cursor worker may write: it is docs only (the PR gate
  // refuses code and loop files in an ordinary task) and Claude Code builds the fix. Tested: plan-rick-sec-* is a Cursor task, a build is not.
  if (item.startsWith("plan-") && String(title).startsWith("Level 1 plan for ")) return false;
  return taskTouchesCoreLoop(roadmapItem, title) || item.startsWith("rick-sec") || item.includes("security") || /\bsecurity\b/i.test(title);
}

export type CursorModelChoice = {
  id: string;
  params?: Array<{ id: string; value: string }>;
  reason: "default" | "retry" | "premium-refused";
};

export function taskTouchesCoreLoop(roadmapItem: string, title: string): boolean {
  const blob = `${roadmapItem}\n${title}`.toLowerCase();
  if (roadmapItem.toLowerCase().startsWith("loop-")) return true;
  return CORE_LOOP_MARKERS.some((marker) => blob.includes(marker.toLowerCase()));
}

export type RoutingInput = { enabled: boolean; available?: ReadonlySet<string> | null; overrides?: Record<string, import("./model-routing").JobType>; refused?: ReadonlySet<string>; /** Estimated Other Models percentage; null = unknown (treated as high). */ otherModelsPct?: number | null };

export function chooseCursorWorkerModel(opts: {
  roadmapItem: string;
  title: string;
  /** Any failure of this task so far (kept for callers). */
  priorFailures: number;
  /** How many times the Inspector already sent this task back (task.quality_redos): a 2nd try goes one tier up. */
  qualityRedos?: number;
  /** Cursor already refused the premium model ("not available or invalid"). Stop asking for it. */
  premiumRefused?: boolean;
  /** Routing by job type (model-routing.ts). OFF unless the switch file says enabled: then every first try is the cheap model. */
  routing?: RoutingInput;
}): CursorModelChoice & { jobType?: string; estCostUsd?: number } {
  const cheap = { id: CURSOR_CHEAP_MODEL_ID, params: [{ id: "fast", value: "false" }] };
  if (opts.routing?.enabled) {
    // The ids it may use: the account's valid list (or every known model when unknown) minus any Cursor already refused.
    const avail = new Set([...(opts.routing.available ?? Object.keys(MODELS))].filter((id) => !opts.routing!.refused?.has(id)));
    const decision = routeJob({ roadmapItem: opts.roadmapItem, title: opts.title, qualityRedos: opts.qualityRedos ?? 0, available: avail, overrides: opts.routing.overrides, otherModelsPct: opts.routing.otherModelsPct });
    if (decision.model) {
      const m = decision.model;
      return { id: m.id, params: m.params, reason: decision.tier === "first" ? "default" : "retry", jobType: decision.type, estCostUsd: m.estCostUsd };
    }
    // claude_only: the doctor never launches these on Cursor (claude-routing.ts); if one gets here anyway it runs on the cheap model rather than fail.
    return { ...cheap, reason: "default", jobType: decision.type, estCostUsd: MODELS[CURSOR_CHEAP_MODEL_ID].estCostUsd };
  }
  return { ...cheap, reason: "default", jobType: "unrouted", estCostUsd: MODELS[CURSOR_CHEAP_MODEL_ID].estCostUsd };
}

/** The model id Cursor refused for this job ("not available or invalid"), or null. */
export function jobRefusedModel(job: { failure_metadata?: unknown; result_metadata?: unknown }): string | null {
  const fail = (job.failure_metadata || {}) as { error_message?: string };
  const res = (job.result_metadata || {}) as { cursor_model?: string };
  if (!res.cursor_model || res.cursor_model === CURSOR_CHEAP_MODEL_ID) return null;
  return /not available or invalid/i.test(String(fail.error_message || "")) ? res.cursor_model : null;
}

/** True when a failed job shows Cursor refused the premium model. */
export function jobShowsPremiumRefused(job: {
  failure_metadata?: unknown;
  result_metadata?: unknown;
}): boolean {
  return jobRefusedModel(job) === CURSOR_PREMIUM_MODEL_ID;
}
