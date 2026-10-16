/** Cursor cloud worker model choice. Cheap pool unless the task is core-loop or already failed once. */

export const CURSOR_CHEAP_MODEL_ID = "composer-2.5";
export const CURSOR_PREMIUM_MODEL_ID = "claude-4-sonnet-thinking";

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
  reason: "default" | "core-loop" | "retry" | "premium-refused";
};

export function taskTouchesCoreLoop(roadmapItem: string, title: string): boolean {
  const blob = `${roadmapItem}\n${title}`.toLowerCase();
  if (roadmapItem.toLowerCase().startsWith("loop-")) return true;
  return CORE_LOOP_MARKERS.some((marker) => blob.includes(marker.toLowerCase()));
}

export function chooseCursorWorkerModel(opts: {
  roadmapItem: string;
  title: string;
  priorFailures: number;
  /** Cursor already refused the premium model ("not available or invalid"). Stop asking for it. */
  premiumRefused?: boolean;
}): CursorModelChoice {
  if (opts.premiumRefused) {
    return { id: CURSOR_CHEAP_MODEL_ID, params: [{ id: "fast", value: "false" }], reason: "premium-refused" };
  }
  if (taskTouchesCoreLoop(opts.roadmapItem, opts.title)) {
    return { id: CURSOR_PREMIUM_MODEL_ID, reason: "core-loop" };
  }
  if (opts.priorFailures >= 1) {
    return { id: CURSOR_PREMIUM_MODEL_ID, reason: "retry" };
  }
  return {
    id: CURSOR_CHEAP_MODEL_ID,
    params: [{ id: "fast", value: "false" }],
    reason: "default",
  };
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
