/**
 * Health page Fix. Probes or installs the keepalive. Does not merge.
 * Never returns credential values.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const SECRET_LINE = /API_KEY|TOKEN|SECRET|PASSWORD|sk-|Bearer /i;

export function keepaliveScriptPath(env = process.env) {
  if (env.RICK_CC_KEEPALIVE_SCRIPT) return env.RICK_CC_KEEPALIVE_SCRIPT;
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.join(here, "..", "..", "scripts", "rick-control-center-keepalive.ps1");
}

export function healthFixPlan(status) {
  if (status && status.listening) {
    return { action: "NONE", reason: "LISTENER_UP" };
  }
  if (!status || !status.installed) {
    return { action: "INSTALL_AND_PROBE", reason: "NOT_INSTALLED" };
  }
  return { action: "PROBE_ONCE", reason: "LISTENER_DOWN" };
}

function safeNote(stdout) {
  const text = String(stdout || "");
  let note = "";
  for (const line of text.split(/\r?\n/)) {
    if (SECRET_LINE.test(line)) continue;
    const match = line.match(/^CC_KEEPALIVE_NOTE=(.+)$/);
    if (match) note = match[1].trim();
  }
  return note || "NO_NOTE";
}

function defaultSpawn(args) {
  return spawnSync(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ...args],
    { encoding: "utf8", timeout: 45000, windowsHide: true },
  );
}

export function runHealthFix(opts = {}) {
  const status = opts.status || { installed: false, listening: false };
  const plan = healthFixPlan(status);
  if (plan.action === "NONE") {
    return { ok: true, action: plan.action, note: plan.reason, listening: true };
  }
  const spawn = opts.spawn || defaultSpawn;
  const script = opts.scriptPath || keepaliveScriptPath(opts.env);
  const steps =
    plan.action === "INSTALL_AND_PROBE"
      ? [[script, "-InstallSchedule"], [script, "-Once"]]
      : [[script, "-Once"]];
  let last = null;
  for (const args of steps) {
    last = spawn(args);
    if (!last || last.error || last.status !== 0) {
      return {
        ok: false,
        action: plan.action,
        note: "START_FAILED",
        listening: false,
      };
    }
  }
  const note = safeNote(last && last.stdout);
  const listening = note === "LISTENER_UP" || note === "STARTED";
  return {
    ok: listening,
    action: plan.action,
    note,
    listening,
  };
}
