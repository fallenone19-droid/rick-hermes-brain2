/**
 * Night shift, loop side. Switched OFF by default (RICK_NIGHT_SHIFT.json "enabled": false); while it is
 * off nothing here changes what the doctor does.
 *
 * ON, during the quiet hours:
 *  - more gates may wait for Michael before Rick stops starting work (the morning report covers them all);
 *  - Rick starts only work that does not depend on unapproved work (the roadmap already guarantees that:
 *    a task is READY only after what it depends on has landed) and does not touch the same files as work
 *    that is running or waiting (the overnight selector's file table);
 *  - the launch limit is the one in the settings, not the built-in 3.
 */
import { pathsForRoadmapItem } from "../rick-worker-orchestrator/overnight";
import { SHARED_HANDOFF_PATH } from "../rick-worker-orchestrator/shared-files-rule";
import { DOCTOR_DAILY_LAUNCH_CAP, DOCTOR_WAITING_GATE_CAP } from "./decide";
import { inQuietWindow } from "../../../control-center/lib/night-shift-config.js";

export type NightShiftConfig = {
  enabled: boolean;
  quietStartHour: number;
  reportHour: number;
  timezone: string;
  waitingGateCap: number;
  dailyLaunchCap: number;
};

/** True only when the switch is on AND the clock is inside the quiet hours. */
export function nightModeNow(cfg: NightShiftConfig, now: Date): boolean {
  return cfg.enabled && inQuietWindow(now, cfg);
}

/** Caps for planDoctorPass. undefined = the plain constants (switch off). */
export function nightShiftCaps(cfg: NightShiftConfig, now: Date): { dailyLaunch: number; waitingGate: number } | undefined {
  if (!cfg.enabled) return undefined;
  return {
    dailyLaunch: cfg.dailyLaunchCap,
    waitingGate: nightModeNow(cfg, now) ? cfg.waitingGateCap : DOCTOR_WAITING_GATE_CAP,
  };
}

/** The caps in force now, as numbers: the settings when the switch is on, otherwise the built-in constants. The reports use this so they never name a stale built-in limit. */
export function effectiveCaps(cfg: NightShiftConfig, now: Date): { dailyLaunch: number; waitingGate: number } {
  const caps = nightShiftCaps(cfg, now);
  return { dailyLaunch: caps?.dailyLaunch ?? DOCTOR_DAILY_LAUNCH_CAP, waitingGate: caps?.waitingGate ?? DOCTOR_WAITING_GATE_CAP };
}

/** Files nearly every worker pull request touches, and that the doctor merges by itself (PR 604). They never count as a clash. */
export const SHARED_FILES: readonly string[] = [
  "package.json",
  "package-lock.json",
  "AGENTS.md",
  "lessons/LESSONS.json",
  "lessons/LESSONS.md",
  SHARED_HANDOFF_PATH,
];

export function withoutSharedFiles(files: readonly string[]): string[] {
  const shared = new Set(SHARED_FILES);
  return files.map(normalize).filter((f) => f && !shared.has(f));
}

function normalize(value: string): string {
  return String(value || "").replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
}

/** Work that is open: a running job or a gate waiting for Michael. `files` = what its pull request really changes, when known. */
export type OpenWork = { roadmapItem: string; pr?: number | null; files?: readonly string[] };

export type NightClash = { roadmapItem: string; reason: "SAME_ITEM" | "FILES"; byItem: string; byPr: number | null; files: string[] };

/** The paths both sides touch, for the log line. */
export function sharedPaths(left: readonly string[], right: readonly string[]): string[] {
  const out = new Set<string>();
  for (const rawA of left) {
    const a = normalize(rawA);
    for (const rawB of right) {
      const b = normalize(rawB);
      if (a === b || a.startsWith(`${b}/`)) out.add(a);
      else if (b.startsWith(`${a}/`)) out.add(b);
    }
  }
  return [...out];
}

/**
 * A task may start unless it can be shown to clash with work already open: the same roadmap item, or files in common.
 * Shared files (package.json, the handoff, AGENTS.md, lessons) are ignored. A task, or open work, whose files are not
 * known cannot be shown to clash, so it does not block; a real overlap that appears later is rebased or re-gated by the
 * usual rules (it used to block every unlisted task whenever anything was open, and the night shift sat idle for hours).
 * `onClash` is told which open work and which files caused each refusal.
 */
export function nightLaunchFilter(
  openWork: readonly (string | OpenWork)[],
  onClash?: (clash: NightClash) => void,
): (task: { roadmap_item: string }) => boolean {
  const open: OpenWork[] = openWork
    .map((w) => (typeof w === "string" ? { roadmapItem: w } : w))
    .filter((w) => w.roadmapItem);
  const known = open.map((w) => ({
    work: w,
    paths: w.files ? withoutSharedFiles(w.files) : withoutSharedFiles(pathsForRoadmapItem(w.roadmapItem)),
  }));
  return (task) => {
    if (!open.length) return true;
    const same = open.find((w) => w.roadmapItem === task.roadmap_item);
    if (same) {
      onClash?.({ roadmapItem: task.roadmap_item, reason: "SAME_ITEM", byItem: same.roadmapItem, byPr: same.pr ?? null, files: [] });
      return false;
    }
    const mine = withoutSharedFiles(pathsForRoadmapItem(task.roadmap_item));
    if (!mine.length) return true;
    for (const { work, paths } of known) {
      if (!paths.length) continue;
      const files = sharedPaths(mine, paths);
      if (files.length) {
        onClash?.({ roadmapItem: task.roadmap_item, reason: "FILES", byItem: work.roadmapItem, byPr: work.pr ?? null, files });
        return false;
      }
    }
    return true;
  };
}

/** One plain log line for a refusal. */
export function describeClash(c: NightClash): string {
  const by = `${c.byPr ? `PR ${c.byPr} ` : ""}${c.byItem}`;
  return c.reason === "SAME_ITEM" ? `${c.roadmapItem} is already open (${by}).` : `${c.roadmapItem} waits for ${by}: both touch ${c.files.slice(0, 4).join(", ")}${c.files.length > 4 ? ` and ${c.files.length - 4} more` : ""}.`;
}

export { DOCTOR_DAILY_LAUNCH_CAP, DOCTOR_WAITING_GATE_CAP };
