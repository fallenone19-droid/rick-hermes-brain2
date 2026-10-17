/**
 * Cursor cloud worker model choice. FIRST tries always run on the cheap model. The premium model is used only on a task's next try after the
 * Inspector sent it back (quality_redos >= 1): a second try is worth paying for, a first try is not. Loop and security tasks no longer go to
 * Cursor at all (see worker-routing.ts).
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

export function chooseCursorWorkerModel(opts: {
  roadmapItem: string;
  title: string;
  /** Any failure of this task so far (kept for callers; it no longer buys a premium model). */
  priorFailures: number;
  /** How many times the Inspector already sent this task back (task.quality_redos). Only this earns the premium model. */
  qualityRedos?: number;
  /** Cursor already refused the premium model ("not available or invalid"). Stop asking for it. */
  premiumRefused?: boolean;
}): CursorModelChoice {
  const cheap = { id: CURSOR_CHEAP_MODEL_ID, params: [{ id: "fast", value: "false" }] };
  if ((opts.qualityRedos ?? 0) >= 1) {
    if (opts.premiumRefused) return { ...cheap, reason: "premium-refused" };
    return { id: CURSOR_PREMIUM_MODEL_ID, reason: "retry" };
  }
  return { ...cheap, reason: "default" };
}

/** True when a failed job shows Cursor refused the premium model. */
export function jobShowsPremiumRefused(job: {
  failure_metadata?: unknown;
  result_metadata?: unknown;
}): boolean {
  const fail = (job.failure_metadata || {}) as { error_message?: string };
  const res = (job.result_metadata || {}) as { cursor_model?: string };
  return (
    res.cursor_model === CURSOR_PREMIUM_MODEL_ID &&
    /not available or invalid/i.test(String(fail.error_message || ""))
  );
}
