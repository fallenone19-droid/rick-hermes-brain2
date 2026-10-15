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
import { pathsForRoadmapItem, pathsOverlap } from "../rick-worker-orchestrator/overnight";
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

/**
 * A task may start only if it cannot clash with work already open. A task whose files are not listed is treated
 * as touching everything, so it waits until nothing else is open.
 */
export function nightLaunchFilter(openRoadmapItems: readonly string[]): (task: { roadmap_item: string }) => boolean {
  const open = [...new Set(openRoadmapItems.filter(Boolean))];
  const openPaths = open.flatMap((item) => pathsForRoadmapItem(item));
  return (task) => {
    if (!open.length) return true;
    if (open.includes(task.roadmap_item)) return false;
    return !pathsOverlap(pathsForRoadmapItem(task.roadmap_item), openPaths);
  };
}

export { DOCTOR_DAILY_LAUNCH_CAP, DOCTOR_WAITING_GATE_CAP };
