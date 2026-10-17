/**
 * Daily 8am Discord morning summary (Goals.md · roadmap_item=rick-morning-summary).
 * Ships switched OFF by default. Prints status lines only; never prints the bot token.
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
import {
  hermesHome,
  postDiscordAlert,
  readDiscordBotToken,
} from "./rick-phone-alert-watch.mjs";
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
  add("C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain");
  add("/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain");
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

function smokeFetchImpl(env, opts) {
  if (opts.fetchImpl) return opts.fetchImpl;
  if (env.RICK_MORNING_SUMMARY_SMOKE_OK === "1") {
    return async () => ({ ok: true });
  }
  return globalThis.fetch;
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

  const fetchImpl = smokeFetchImpl(env, opts);

  try {
    const inputs = opts.inputs || loadMorningSummaryInputs(env, { fresh: true });
    const snapshot = {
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

    const token = dryRun ? "" : opts.token ?? readDiscordBotToken(home, env);
    let state = planned.state;
    let posted = 0;
    for (const send of planned.sends) {
      const result = await postDiscordAlert({
        content: send.content,
        token,
        fetchImpl,
        dryRun,
      });
      if (result.ok) {
        state = markMorningSummaryPosted(state, send.dateKey);
        posted += 1;
        saveMorningSummaryState(home, state);
        const inbox = applyAppAlerts(
          readAppAlertInbox(home, env),
          [
            {
              kind: "morning",
              key: send.key,
              title: send.title,
              message: send.content,
            },
          ],
          now,
        );
        writeAppAlertInbox(home, inbox, env);
        console.log(`MORNING_SUMMARY=POSTED key=${send.key}`);
      } else {
        console.log(`MORNING_SUMMARY=${result.reason} key=${send.key}`);
        if (result.reason === "DRY_RUN") console.log(send.content);
      }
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
