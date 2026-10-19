/**
 * Daily 8am morning summary (Goals.md · roadmap_item=rick-morning-summary), delivered to the RICK APP inbox. Discord is retired: nothing here
 * posts to Discord, needs a token, or makes a network call. ON by default (RICK_MORNING_SUMMARY.json with "enabled": false turns it off). Prints status lines only.
 *
 * Installed copy lives under %LOCALAPPDATA%\\hermes\\scripts; control-center/lib is on the
 * Windows runtime checkout — resolveMorningSummaryLib() finds it (L-044).
 */
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";
import { hermesHome } from "./rick-phone-alert-watch.mjs";
import { applyAppAlerts, readAppAlertInbox, writeAppAlertInbox } from "./rick-app-alerts.mjs";

const LOCK_STALE_MS = 2 * 60 * 1000;
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

/** Search roots for control-center/lib/morning-summary.js (scheduled env has no cwd checkout). */
export function morningSummaryRuntimeRoots(env = process.env) {
  const roots = [];
  const add = (raw) => {
    if (!raw) return;
    const resolved = path.resolve(String(raw).trim());
    if (!resolved || roots.includes(resolved)) return;
    roots.push(resolved);
  };
  add(env.RICK_WINDOWS_RUNTIME);
  add(env.RICK_REPO_ROOT);
  // RICK_MORNING_SUMMARY_NO_DEFAULT_ROOTS=1: look only at the roots given above and next to the script, never at Michael's fixed Windows folders
  // (a test that wants "no runtime root" must not find the real one on this PC).
  if (env.RICK_MORNING_SUMMARY_NO_DEFAULT_ROOTS !== "1") {
    add("C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain");
    add("/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain");
  }
  add(path.resolve(SCRIPT_DIR, ".."));
  return roots;
}

export function resolveMorningSummaryLibPath(env = process.env) {
  for (const root of morningSummaryRuntimeRoots(env)) {
    const file = path.join(root, "control-center", "lib", "morning-summary.js");
    if (existsSync(file)) return file;
  }
  return null;
}

const libCache = new Map();

export async function resolveMorningSummaryLib(env = process.env) {
  const file = resolveMorningSummaryLibPath(env);
  if (!file) return null;
  if (!libCache.has(file)) {
    libCache.set(file, import(pathToFileURL(file).href));
  }
  return libCache.get(file);
}

export function morningSummaryStatePath(home) {
  return path.join(home, "rick-morning-summary", "state.json");
}

export function loadMorningSummaryState(home) {
  try {
    return JSON.parse(readFileSync(morningSummaryStatePath(home), "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return { postedDate: "" };
  }
}

export function saveMorningSummaryState(home, state) {
  const file = morningSummaryStatePath(home);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(state)}\n`, "utf8");
}

function loadEnvFile(file) {
  const env = {};
  if (!existsSync(file)) return env;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

function publicOrigin(home, env) {
  const fileEnv = loadEnvFile(path.join(home, ".env"));
  return (
    env.RICK_PHONE_PUBLIC_ORIGIN ||
    env.RICK_CONTROL_CENTER_PUBLIC_ORIGIN ||
    fileEnv.RICK_PHONE_PUBLIC_ORIGIN ||
    fileEnv.RICK_CONTROL_CENTER_PUBLIC_ORIGIN ||
    ""
  );
}

function lockFile(home) {
  return path.join(home, "rick-morning-summary", "lock");
}

function acquireLock(home) {
  const file = lockFile(home);
  mkdirSync(path.dirname(file), { recursive: true });
  try {
    return openSync(file, "wx");
  } catch (err) {
    if (err?.code !== "EEXIST") throw err;
    try {
      const age = Date.now() - statSync(file).mtimeMs;
      if (age > LOCK_STALE_MS) {
        unlinkSync(file);
        return openSync(file, "wx");
      }
    } catch {
      return null;
    }
    return null;
  }
}

function releaseLock(fd, home) {
  try {
    closeSync(fd);
  } catch {
    /* ignore */
  }
  try {
    unlinkSync(lockFile(home));
  } catch {
    /* ignore */
  }
}

function watchNow(env, opts) {
  if (opts.now) return opts.now;
  const raw = env.RICK_MORNING_SUMMARY_NOW;
  if (raw) {
    const parsed = new Date(raw);
    if (Number.isFinite(parsed.getTime())) return parsed;
  }
  return new Date();
}

export async function runMorningSummaryWatch(opts = {}) {
  const env = opts.env || process.env;
  const home = opts.home || hermesHome(env);
  const now = watchNow(env, opts);
  const dryRun = opts.dryRun === true || env.RICK_MORNING_SUMMARY_DRY_RUN === "1";

  const lib = opts.lib || (await resolveMorningSummaryLib(env));
  if (!lib) {
    console.log("MORNING_SUMMARY_WATCH=ERROR");
    return { posted: 0, error: "NO_LIB" };
  }

  const {
    emptyMorningSummaryState,
    loadMorningSummaryInputs,
    markMorningSummaryPosted,
    planMorningSummary,
    readMorningSummaryConfig,
  } = lib;

  const cfg = opts.cfg || readMorningSummaryConfig(env);

  if (!cfg.enabled) {
    console.log("MORNING_SUMMARY_WATCH=SKIP_OFF");
    return { posted: 0, skipped: "OFF" };
  }

  const fd = opts.skipLock ? null : acquireLock(home);
  if (fd === null && !opts.skipLock) {
    console.log("MORNING_SUMMARY_WATCH=BUSY");
    return { posted: 0, busy: true };
  }

  try {
    const inputs = opts.inputs || loadMorningSummaryInputs(env, { fresh: true });
    const readJson = (...parts) => {
      try {
        return JSON.parse(readFileSync(path.join(home, ...parts), "utf8").replace(/^\uFEFF/, ""));
      } catch {
        return null;
      }
    };
    let stoppedLine = "";
    try {
      const stop = (readAppAlertInbox(home, env).alerts || []).find((a) => String(a?.id || "").startsWith("stopped:"));
      if (stop) stoppedLine = String(stop.body || "").split("\n")[0].replace(/, so Rick cannot start new work\.?$/, "").replace(/\.$/, "");
    } catch {
      stoppedLine = "";
    }
    const snapshot = {
      grades: readJson("rick-inspections", "grades.json")?.grades || [],
      spend: readJson("rick-spend", "STATUS.json"),
      stoppedLine,
      morningSummaryCfg: cfg,
      ledger: inputs.ledger,
      goalsPlan: inputs.goalsPlan,
      origin: publicOrigin(home, env),
      nightShiftEnabled: inputs.nightShiftEnabled,
      nightShiftBulkCount: inputs.nightShiftBulkCount,
      money: opts.money ?? null,
    };
    const planned = planMorningSummary(snapshot, loadMorningSummaryState(home), now, cfg);
    if (!planned.sends.length) {
      console.log(`MORNING_SUMMARY_WATCH=SKIP_${planned.skipped || "NONE"}`);
      return { posted: 0, skipped: planned.skipped || "NONE" };
    }

    let state = planned.state;
    let posted = 0;
    for (const send of planned.sends) {
      if (dryRun) {
        console.log(`MORNING_SUMMARY=DRY_RUN key=${send.key}`);
        console.log(send.content);
        continue;
      }
      // The Rick app inbox is the delivery: write the row first, and only a row that was written counts as posted (a failed write is reported, never a silent PASS).
      try {
        const inbox = applyAppAlerts(readAppAlertInbox(home, env), [{ kind: "morning", key: send.key, title: send.push?.title || send.title, message: send.push?.message || send.content }], now);
        writeAppAlertInbox(home, inbox, env);
      } catch {
        console.log(`MORNING_SUMMARY=APP_INBOX_WRITE_FAILED key=${send.key}`);
        continue;
      }
      state = markMorningSummaryPosted(state, send.dateKey);
      posted += 1;
      saveMorningSummaryState(home, state);
      console.log(`MORNING_SUMMARY=POSTED key=${send.key}`);
    }
    saveMorningSummaryState(home, state);
    console.log(`MORNING_SUMMARY_WATCH=PASS posted=${posted}`);
    return { posted, skipped: "", state };
  } catch {
    console.log("MORNING_SUMMARY_WATCH=ERROR");
    return { posted: 0, error: "EXCEPTION" };
  } finally {
    if (fd != null) releaseLock(fd, home);
  }
}

const isDirect = process.argv[1] && process.argv[1].endsWith("rick-morning-summary-watch.mjs");
if (isDirect) {
  runMorningSummaryWatch().catch(() => {
    console.log("MORNING_SUMMARY_WATCH=ERROR");
    process.exit(0);
  });
}
