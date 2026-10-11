/**
 * Health page Fix buttons.
 * Discord identity, gate poll, sync, workers, and keepalive.
 * Each button runs one fixed script. No merge. No approve. No credential values.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const SECRET_LINE = /API_KEY|TOKEN|SECRET|PASSWORD|sk-|Bearer /i;

export const HEALTH_FIX_TARGETS = Object.freeze([
  "discord",
  "gate_poll",
  "sync",
  "workers",
  "keepalive",
]);

const SCRIPT_NAMES = Object.freeze({
  discord: "rick-discord-self-heal.ps1",
  gate_poll: "rick-gates-ref-poll.ps1",
  sync: "rick-canonical-sync.ps1",
  workers: "rick-health-fix-workers.ps1",
  keepalive: "rick-control-center-keepalive.ps1",
});

const SCRIPT_ENV = Object.freeze({
  discord: "RICK_CC_DISCORD_HEAL_SCRIPT",
  gate_poll: "RICK_CC_GATE_POLL_SCRIPT",
  sync: "RICK_CC_SYNC_SCRIPT",
  workers: "RICK_CC_WORKERS_FIX_SCRIPT",
  keepalive: "RICK_CC_KEEPALIVE_SCRIPT",
});

function repoScriptsDir() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.join(here, "..", "..", "scripts");
}

export function keepaliveScriptPath(env = process.env) {
  return healthFixScriptPath("keepalive", env);
}

export function healthFixScriptPath(target, env = process.env) {
  const key = SCRIPT_ENV[target];
  if (key && env[key]) return env[key];
  const name = SCRIPT_NAMES[target];
  if (!name) return "";
  return path.join(repoScriptsDir(), name);
}

function sliceKeepalive(status) {
  if (status && typeof status === "object" && status.keepalive && typeof status.keepalive === "object") {
    return status.keepalive;
  }
  return status || { installed: false, listening: false };
}

function planKeepalive(status) {
  if (status && status.listening) {
    return { target: "keepalive", action: "NONE", reason: "LISTENER_UP" };
  }
  if (!status || !status.installed) {
    return { target: "keepalive", action: "INSTALL_AND_PROBE", reason: "NOT_INSTALLED" };
  }
  return { target: "keepalive", action: "PROBE_ONCE", reason: "LISTENER_DOWN" };
}

function planDiscord(row) {
  const state = String(row.state || "");
  if (!row.present) {
    return { target: "discord", action: "HEAL", reason: "IDENTITY_MISSING" };
  }
  if (state === "ACTIVE_VERIFIED_CURRENT" && !row.healBlocked) {
    return { target: "discord", action: "NONE", reason: "DISCORD_CURRENT" };
  }
  if (row.healBlocked) {
    return { target: "discord", action: "HEAL", reason: "HEAL_BLOCKED" };
  }
  return { target: "discord", action: "HEAL", reason: "NOT_CURRENT" };
}

function planPoll(row) {
  if (row.fresh) {
    return { target: "gate_poll", action: "NONE", reason: "POLL_FRESH" };
  }
  if (!row.installed) {
    return { target: "gate_poll", action: "INSTALL_AND_PROBE", reason: "POLL_NOT_INSTALLED" };
  }
  return { target: "gate_poll", action: "PROBE_ONCE", reason: "POLL_STALE" };
}

function planSync(row) {
  const status = String(row.status || "");
  if (status === "CURRENT") {
    return { target: "sync", action: "NONE", reason: "SYNC_CURRENT" };
  }
  if (status === "STALE_RUNTIME" || status === "MISSING_MANIFEST" || status === "INVALID_MANIFEST") {
    return { target: "sync", action: "SYNC_ONCE", reason: status };
  }
  return { target: "sync", action: "NONE", reason: "SYNC_UNKNOWN" };
}

function planWorkers(row) {
  if (row.stalled) {
    return { target: "workers", action: "RECONCILE", reason: "WORKER_STALLED" };
  }
  if (row.needsReconcile) {
    return { target: "workers", action: "RECONCILE", reason: "RECONCILE_REQUIRED" };
  }
  return { target: "workers", action: "NONE", reason: "WORKERS_OK" };
}

export function healthFixPlan(statusOrTarget, maybeStatus) {
  if (typeof statusOrTarget === "string") {
    const target = statusOrTarget;
    const status = maybeStatus && typeof maybeStatus === "object" ? maybeStatus : {};
    if (target === "keepalive") return planKeepalive(sliceKeepalive(status));
    if (target === "discord") return planDiscord(status.discord || {});
    if (target === "gate_poll") return planPoll(status.gatePoll || {});
    if (target === "sync") return planSync(status.sync || {});
    if (target === "workers") return planWorkers(status.workers || {});
    return { target, action: "REFUSED", reason: "UNKNOWN_TARGET" };
  }
  return planKeepalive(statusOrTarget);
}

function stepsFor(target, action, script) {
  if (target === "keepalive" && action === "INSTALL_AND_PROBE") {
    return [
      [script, "-InstallSchedule"],
      [script, "-Once"],
    ];
  }
  if (target === "keepalive" && action === "PROBE_ONCE") return [[script, "-Once"]];
  if (target === "discord" && action === "HEAL") return [[script]];
  if (target === "gate_poll" && action === "INSTALL_AND_PROBE") {
    return [
      [script, "-InstallSchedule"],
      [script, "-SkipAutoDispatch"],
    ];
  }
  if (target === "gate_poll" && action === "PROBE_ONCE") return [[script, "-SkipAutoDispatch"]];
  if (target === "sync" && action === "SYNC_ONCE") return [[script]];
  if (target === "workers" && action === "RECONCILE") return [[script]];
  return [];
}

function takeToken(line, pattern) {
  const match = line.match(pattern);
  return match ? match[1] : "";
}

export function extractHealthFixNote(target, stdout) {
  const text = String(stdout || "");
  let note = "";
  for (const line of text.split(/\r?\n/)) {
    if (SECRET_LINE.test(line)) continue;
    const trimmed = line.trim();
    if (target === "keepalive") {
      const token = takeToken(trimmed, /^CC_KEEPALIVE_NOTE=([A-Z0-9_]{1,40})$/);
      if (token) note = token;
    } else if (target === "discord") {
      const token = takeToken(trimmed, /^SELF_HEAL=(PASS|NOT_NEEDED|RECOVERED|FAIL|WOULD_ACTIVATE)$/);
      if (token) note = token;
    } else if (target === "gate_poll") {
      const poll = takeToken(trimmed, /^RICK_GATES_REF_POLL=(PASS|FAIL)$/);
      const installed = takeToken(trimmed, /^RICK_GATES_REF_POLL_SCHEDULE_INSTALLED=(YES|NO)$/);
      if (poll) note = poll;
      else if (installed) note = installed === "YES" ? "INSTALLED" : "FAIL";
    } else if (target === "sync") {
      const token = takeToken(trimmed, /^SYNC_RESULT\s*=\s*(PASS|BLOCKED)$/);
      if (token) note = token;
    } else if (target === "workers") {
      const token = takeToken(trimmed, /^WORKER_RECONCILE=([A-Za-z0-9_,.-]{1,80})$/);
      if (token) note = token;
    }
  }
  return note || "NO_NOTE";
}

function fixSucceeded(target, note) {
  if (target === "keepalive") return note === "LISTENER_UP" || note === "STARTED";
  if (target === "discord") return note === "PASS" || note === "NOT_NEEDED" || note === "RECOVERED";
  if (target === "gate_poll") return note === "PASS" || note === "INSTALLED";
  if (target === "sync") return note === "PASS";
  if (target === "workers") return note !== "NO_NOTE" && note !== "FAIL" && note !== "REFUSED";
  return false;
}

function defaultSpawn(args) {
  return spawnSync(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ...args],
    { encoding: "utf8", timeout: 120000, windowsHide: true },
  );
}

export function runHealthFix(opts = {}) {
  const target = typeof opts.target === "string" ? opts.target : "keepalive";
  if (!HEALTH_FIX_TARGETS.includes(target)) {
    return { ok: false, target, action: "REFUSED", note: "UNKNOWN_TARGET", listening: false };
  }
  const status =
    opts.status || (target === "keepalive" ? { installed: false, listening: false } : {});
  const plan = typeof opts.target === "string" ? healthFixPlan(target, status) : healthFixPlan(status);
  if (plan.action === "NONE") {
    return {
      ok: true,
      target,
      action: plan.action,
      note: plan.reason,
      listening: target === "keepalive",
    };
  }
  if (plan.action === "REFUSED") {
    return { ok: false, target, action: "REFUSED", note: plan.reason, listening: false };
  }
  const spawn = opts.spawn || defaultSpawn;
  const script = opts.scriptPath || healthFixScriptPath(target, opts.env);
  const steps = stepsFor(target, plan.action, script);
  if (!steps.length) {
    return { ok: false, target, action: plan.action, note: "START_FAILED", listening: false };
  }
  let last = null;
  for (const args of steps) {
    last = spawn(args);
    if (!last || last.error || last.status !== 0) {
      return {
        ok: false,
        target,
        action: plan.action,
        note: "START_FAILED",
        listening: false,
      };
    }
  }
  const note = extractHealthFixNote(target, last && last.stdout);
  const ok = fixSucceeded(target, note);
  return {
    ok,
    target,
    action: plan.action,
    note,
    listening: target === "keepalive" && ok,
  };
}
