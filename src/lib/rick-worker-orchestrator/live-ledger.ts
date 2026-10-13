/**
 * There is ONE live roadmap ledger. Every launcher must read and write it, and nothing
 * else. Old copies (rick-dev, rick-land-cwd) are stale: the post-sync smoke once ran a real
 * doctor pass from rick-dev with no env and launched work from that stale copy.
 *
 * - resolveLedgerEnv(): for entry points. Pinned to the live ledger -> ok. Not pinned ->
 *   use the live ledger (if it exists) or refuse with a clear error. Pinned to a stale
 *   copy -> refuse.
 * - assertNotStaleLedgerPath(): the path resolvers call it, so no code path can read a
 *   stale ledger by accident.
 * - retireStaleLedgers(): MOVES (never deletes) the stale ledger files into
 *   _stale_do_not_use/.
 */
import fs from "node:fs";
import path from "node:path";

export const STALE_FOLDER_NAME = "_stale_do_not_use";

export function liveLedgerDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.resolve(env.RICK_LIVE_LEDGER_DIR || "/home/omni/rick-hermes-brain2/.hermes/development");
}

export function staleLedgerDirs(env: NodeJS.ProcessEnv = process.env): string[] {
  // When RICK_STALE_LEDGER_DIRS is set (even empty) it is the whole list. Tests use this so they
  // can never move the real rick-dev files.
  if (env.RICK_STALE_LEDGER_DIRS !== undefined) {
    return env.RICK_STALE_LEDGER_DIRS.split(path.delimiter).filter(Boolean).map((p) => path.resolve(p));
  }
  return ["/home/omni/rick-dev/.hermes/development", "/home/omni/rick-land-cwd/.hermes/development"].map((p) => path.resolve(p));
}

export function isStaleLedgerPath(p: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const abs = path.resolve(p);
  if (abs.split(path.sep).includes(STALE_FOLDER_NAME)) return true;
  const live = liveLedgerDir(env);
  if (abs === live || abs.startsWith(live + path.sep)) return false;
  return staleLedgerDirs(env).some((dir) => abs === dir || abs.startsWith(dir + path.sep));
}

export class StaleLedgerError extends Error {
  failure_class = "STALE_LEDGER_REFUSED";
  constructor(p: string, env: NodeJS.ProcessEnv = process.env) {
    super(`STALE_LEDGER_REFUSED: ${p} is an old copy. The live ledger is ${liveLedgerDir(env)}. Set RICK_ROADMAP_TASKS_PATH, RICK_WORKER_JOBS_DIR and RICK_SCHEDULER_EVENTS_DIR to it (the watchdog env does).`);
  }
}

/** Used by the path resolvers: never hand out a stale ledger path. */
export function assertNotStaleLedgerPath(p: string, env: NodeJS.ProcessEnv = process.env): string {
  if (env.RICK_ALLOW_STALE_LEDGER === "1") return p;
  if (isStaleLedgerPath(p, env)) throw new StaleLedgerError(p, env);
  return p;
}

export type LedgerEnvPlan =
  | { action: "ok"; pins: Record<string, string>; message: string }
  | { action: "redirect"; pins: Record<string, string>; message: string }
  | { action: "refuse"; pins: Record<string, string>; message: string };

export function resolveLedgerEnv(env: NodeJS.ProcessEnv = process.env, exists: (p: string) => boolean = fs.existsSync): LedgerEnvPlan {
  const live = liveLedgerDir(env);
  const wanted: Record<string, string> = {
    RICK_ROADMAP_TASKS_PATH: path.join(live, "ROADMAP_TASKS.json"),
    RICK_WORKER_JOBS_DIR: path.join(live, "worker-jobs"),
    RICK_SCHEDULER_EVENTS_DIR: path.join(live, "scheduler-events"),
  };
  const given = Object.keys(wanted).filter((k) => String(env[k] || "").trim());
  for (const k of given) {
    if (isStaleLedgerPath(String(env[k]), env)) {
      return { action: "refuse", pins: {}, message: `LEDGER_REFUSED ${k}=${env[k]} is a stale copy. Live ledger: ${live}.` };
    }
  }
  if (given.length === 3) return { action: "ok", pins: {}, message: `LEDGER_OK ${env.RICK_ROADMAP_TASKS_PATH}` };
  if (!exists(wanted.RICK_ROADMAP_TASKS_PATH)) {
    return { action: "refuse", pins: {}, message: `LEDGER_REFUSED no ledger env and the live ledger is missing at ${wanted.RICK_ROADMAP_TASKS_PATH}.` };
  }
  const pins: Record<string, string> = {};
  for (const k of Object.keys(wanted)) if (!given.includes(k)) pins[k] = wanted[k];
  return { action: "redirect", pins, message: `LEDGER_REDIRECTED to the live ledger ${live} (env was not set).` };
}

/** Applies the plan to env. Returns the plan; throws on refuse. */
export function pinLiveLedgerOrThrow(env: NodeJS.ProcessEnv = process.env): LedgerEnvPlan {
  const plan = resolveLedgerEnv(env);
  if (plan.action === "refuse") {
    const err = new Error(plan.message);
    (err as Error & { failure_class: string }).failure_class = "STALE_LEDGER_REFUSED";
    throw err;
  }
  Object.assign(env, plan.pins);
  return plan;
}

export const TOMBSTONE_TEXT = "STALE_LEDGER_DO_NOT_USE";

function isTombstone(file: string): boolean {
  try {
    return fs.statSync(file).isFile() && fs.readFileSync(file, "utf8").startsWith(TOMBSTONE_TEXT);
  } catch {
    return false;
  }
}

const STALE_ITEMS = ["ROADMAP_TASKS.json", "worker-jobs", "worker-run-log", "scheduler-events", "worker-launch-records", "worker-results"];

/** MOVES stale ledger files into <dir>/_stale_do_not_use/<stamp>/. Never deletes. Returns what moved. */
export function retireStaleLedgers(env: NodeJS.ProcessEnv = process.env, now = new Date()): string[] {
  const moved: string[] = [];
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  for (const dir of staleLedgerDirs(env)) {
    if (!fs.existsSync(dir)) continue;
    const present = STALE_ITEMS.filter((name) => fs.existsSync(path.join(dir, name)) && !isTombstone(path.join(dir, name)));
    if (!present.length) continue;
    const dest = path.join(dir, STALE_FOLDER_NAME, stamp);
    fs.mkdirSync(dest, { recursive: true });
    for (const name of present) {
      fs.renameSync(path.join(dir, name), path.join(dest, name));
      moved.push(path.join(dir, name));
    }
    // An old copy of the doctor that still runs here must fail loudly, not start a fresh ledger.
    if (present.includes("ROADMAP_TASKS.json")) {
      fs.writeFileSync(
        path.join(dir, "ROADMAP_TASKS.json"),
        `${TOMBSTONE_TEXT} - moved to ${STALE_FOLDER_NAME}/${stamp}. Live ledger: ${liveLedgerDir(env)}\n`,
      );
    }
  }
  return moved;
}
