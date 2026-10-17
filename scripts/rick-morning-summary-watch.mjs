/**
 * Daily 8am Discord morning summary (Goals.md · roadmap_item=rick-morning-summary).
 * Ships switched OFF by default. Prints status lines only; never prints the bot token.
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
import {
  emptyMorningSummaryState,
  loadMorningSummaryInputs,
  markMorningSummaryPosted,
  planMorningSummary,
  readMorningSummaryConfig,
} from "../control-center/lib/morning-summary.js";
import {
  hermesHome,
  postDiscordAlert,
  readDiscordBotToken,
} from "./rick-phone-alert-watch.mjs";

const LOCK_STALE_MS = 2 * 60 * 1000;

export function morningSummaryStatePath(home) {
  return path.join(home, "rick-morning-summary", "state.json");
}

export function loadMorningSummaryState(home) {
  try {
    return JSON.parse(readFileSync(morningSummaryStatePath(home), "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return emptyMorningSummaryState();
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

export async function runMorningSummaryWatch(opts = {}) {
  const env = opts.env || process.env;
  const home = opts.home || hermesHome(env);
  const now = opts.now || new Date();
  const cfg = opts.cfg || readMorningSummaryConfig(env);
  const dryRun = opts.dryRun === true || env.RICK_MORNING_SUMMARY_DRY_RUN === "1";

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
        fetchImpl: opts.fetchImpl,
        dryRun,
      });
      if (result.ok) {
        state = markMorningSummaryPosted(state, send.dateKey);
        posted += 1;
        saveMorningSummaryState(home, state);
        console.log(`MORNING_SUMMARY=POSTED key=${send.key}`);
      } else {
        console.log(`MORNING_SUMMARY=${result.reason} key=${send.key}`);
        if (result.reason === "DRY_RUN") console.log(send.content);
      }
    }
    saveMorningSummaryState(home, state);
    console.log(`MORNING_SUMMARY_WATCH=PASS posted=${posted}`);
    return { posted, skipped: "", state };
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
