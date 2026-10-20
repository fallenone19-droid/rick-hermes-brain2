/**
 * One switch that stops workers, launches, posting, and spending
 * until Michael turns it off. The file is the durable signal.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export function killSwitchPath(env = process.env) {
  if (env.RICK_KILL_SWITCH_FILE) return path.resolve(env.RICK_KILL_SWITCH_FILE);
  if (env.HERMES_HOME) return path.join(env.HERMES_HOME, "RICK_KILL_SWITCH.json");
  if (env.LOCALAPPDATA) return path.join(env.LOCALAPPDATA, "hermes", "RICK_KILL_SWITCH.json");
  return path.join(process.cwd(), ".hermes", "RICK_KILL_SWITCH.json");
}

export function readKillSwitch(env = process.env) {
  try {
    const parsed = JSON.parse(readFileSync(killSwitchPath(env), "utf8").replace(/^\uFEFF/, ""));
    return parsed.enabled === true;
  } catch {
    return false;
  }
}

export function writeKillSwitch(enabled, env = process.env) {
  const file = killSwitchPath(env);
  mkdirSync(path.dirname(file), { recursive: true });
  const body = {
    enabled: enabled === true,
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(file, `${JSON.stringify(body)}\n`, "utf8");
  return body;
}

/** When the STOP was pressed (the switch file's own time); an empty text when it was never written. */
export function killSwitchSince(env = process.env) {
  try {
    return String(JSON.parse(readFileSync(killSwitchPath(env), "utf8").replace(/^\uFEFF/, "")).updatedAt || "");
  } catch {
    return "";
  }
}
