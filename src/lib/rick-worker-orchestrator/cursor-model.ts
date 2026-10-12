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

export type CursorModelChoice = {
  id: string;
  params?: Array<{ id: string; value: string }>;
  reason: "default" | "core-loop" | "retry";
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
}): CursorModelChoice {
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
