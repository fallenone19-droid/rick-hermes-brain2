/**
 * Health page view of the after-land Cursor loop. No secrets.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

export const LAND_LOOP_DAILY_LAUNCH_CAP = 10;
export const LAND_LOOP_MAX_FAILURES = 2;
export const LAND_LOOP_SPEND_CAP_USD = 20;

export function cursorLoopStatusPath(env = process.env) {
  if (env.RICK_CURSOR_LOOP_STATUS) return env.RICK_CURSOR_LOOP_STATUS;
  const base = env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local";
  return path.join(base, "hermes", "rick-cursor-loop", "STATUS.json");
}

export function readCursorLoopStatus(filePath, env = process.env) {
  const empty = {
    launchesToday: 0,
    dailyLaunchCap: LAND_LOOP_DAILY_LAUNCH_CAP,
    spendCapUsd: LAND_LOOP_SPEND_CAP_USD,
    oneWorker: true,
    stopAfterFailures: LAND_LOOP_MAX_FAILURES,
    keyPresent: "NO",
    nextRoadmapItem: "",
    lastNote: "NOT_RUN",
  };
  try {
    const raw = readFileSync(filePath || cursorLoopStatusPath(env), "utf8").replace(/^\uFEFF/, "");
    const parsed = JSON.parse(raw);
    return {
      launchesToday: Number(parsed.launches_today) || 0,
      dailyLaunchCap: Number(parsed.daily_launch_cap) || LAND_LOOP_DAILY_LAUNCH_CAP,
      spendCapUsd: Number(parsed.spend_cap_usd) || LAND_LOOP_SPEND_CAP_USD,
      oneWorker: true,
      stopAfterFailures: Number(parsed.stop_after_failures) || LAND_LOOP_MAX_FAILURES,
      keyPresent: parsed.key_present === "YES" ? "YES" : "NO",
      nextRoadmapItem: String(parsed.next_roadmap_item || ""),
      lastNote: String(parsed.last_note || "NOT_RUN"),
    };
  } catch {
    return empty;
  }
}
