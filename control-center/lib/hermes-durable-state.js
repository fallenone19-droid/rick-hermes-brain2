/**
 * Resolve live Hermes durable state roots for Control Center.
 *
 * Windows AppData Hermes (%LOCALAPPDATA%\hermes) is the live store.
 * Repo .hermes/development is fallback only and must be labeled NOT live.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO =
  process.env.RICK_REPO_ROOT ||
  path.resolve(HERE, "..", "..");

/** Known Windows Hermes home as seen from WSL (/mnt/c). */
export const DEFAULT_WINDOWS_HERMES_WSL_MOUNT =
  "/mnt/c/Users/falle/AppData/Local/hermes";

/** Known Windows LOCALAPPDATA as seen from WSL (/mnt/c). */
export const DEFAULT_WINDOWS_LOCALAPPDATA_WSL_MOUNT =
  "/mnt/c/Users/falle/AppData/Local";

/**
 * Resolve Hermes home directory (may not exist yet).
 * Order: HERMES_HOME → LOCALAPPDATA/hermes → WSL /mnt/c AppData mount.
 */
export function resolveHermesHome(opts = {}) {
  const env = opts.env || process.env;
  if (env.HERMES_HOME && String(env.HERMES_HOME).trim()) {
    return path.resolve(String(env.HERMES_HOME).trim());
  }
  if (env.LOCALAPPDATA && String(env.LOCALAPPDATA).trim()) {
    return path.resolve(path.join(String(env.LOCALAPPDATA).trim(), "hermes"));
  }
  const mount =
    (env.RICK_WINDOWS_HERMES_WSL_MOUNT &&
      String(env.RICK_WINDOWS_HERMES_WSL_MOUNT).trim()) ||
    DEFAULT_WINDOWS_HERMES_WSL_MOUNT;
  const platform = opts.platform || process.platform;
  if (platform !== "win32") {
    return path.resolve(mount);
  }
  return null;
}

/** True when Hermes home exists as a directory and is not explicitly disabled. */
export function preferHermesDurableState(hermesHome, opts = {}) {
  const env = opts.env || process.env;
  if (env.RICK_CONTROLLER_USE_HERMES_STATE === "0") return false;
  if (!hermesHome) return false;
  const existsFn = opts.existsSync || ((p) => fs.existsSync(p));
  try {
    if (!existsFn(hermesHome)) return false;
    const st = (opts.statSync || ((p) => fs.statSync(p)))(hermesHome);
    return Boolean(st && st.isDirectory && st.isDirectory());
  } catch {
    return false;
  }
}

export function hermesDurableRoot(hermesHome) {
  return {
    kind: "HERMES_APP_DATA",
    live: true,
    label: "LIVE Hermes AppData",
    hermesHome,
    roadmap:
      process.env.RICK_ROADMAP_TASKS_PATH ||
      path.join(hermesHome, "rick-roadmap-tasks", "ROADMAP_TASKS.json"),
    jobs:
      process.env.RICK_WORKER_JOBS_DIR ||
      path.join(hermesHome, "rick-worker-jobs"),
    events:
      process.env.RICK_SCHEDULER_EVENTS_DIR ||
      path.join(hermesHome, "rick-scheduler-events"),
    waiting: path.join(
      hermesHome,
      "rick-waiting-tasks",
      "WAITING_TASKS.json",
    ),
    controller: path.join(
      hermesHome,
      "rick-autonomous-controller",
      "AUTONOMOUS_CONTROLLER.json",
    ),
  };
}

export function repoHermesFallbackRoot(repoRoot = REPO) {
  return {
    kind: "REPO_HERMES_FALLBACK",
    live: false,
    label: "REPO FALLBACK (not live Windows Hermes state)",
    hermesHome: null,
    roadmap: path.join(repoRoot, ".hermes", "development", "ROADMAP_TASKS.json"),
    jobs: path.join(repoRoot, ".hermes", "development", "worker-jobs"),
    events: path.join(repoRoot, ".hermes", "development", "scheduler-events"),
    waiting: path.join(
      repoRoot,
      ".hermes",
      "development",
      "WAITING_TASKS.json",
    ),
    controller: path.join(
      repoRoot,
      ".hermes",
      "development",
      "AUTONOMOUS_CONTROLLER.json",
    ),
  };
}

/**
 * Ordered durable roots. When Hermes AppData exists, it is authoritative
 * (even if empty) — never silently present repo fallback as live.
 */
export function durableRoots(opts = {}) {
  const roots = [];
  const hh = resolveHermesHome(opts);
  if (preferHermesDurableState(hh, opts)) {
    roots.push(hermesDurableRoot(hh));
    return roots;
  }
  roots.push(repoHermesFallbackRoot(opts.repoRoot || REPO));
  return roots;
}

export function resolveControllerJsonPath(opts = {}) {
  const roots = durableRoots(opts);
  return roots[0]?.controller || null;
}
