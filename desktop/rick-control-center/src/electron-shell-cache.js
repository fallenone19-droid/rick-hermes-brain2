/**
 * Clear Electron-only stale Control Center web-shell cache (SW + CSS caches).
 * Does not touch Rick SQLite/data/.env/secrets or browser PWA source files.
 */
"use strict";

const walls = require("./walls");

/** Electron session.clearData types — origin-scoped shell CSS/SW only. */
const SHELL_CLEAR_DATA_TYPES = Object.freeze(["cache", "serviceWorkers"]);

/**
 * Legacy clearStorageData storages when clearData is unavailable.
 * Intentionally excludes cookies / localstorage / indexdb / websql.
 */
const SHELL_CLEAR_STORAGES_FALLBACK = Object.freeze([
  "serviceworkers",
  "cachestorage",
]);

/** Storages / data types that must never be requested by this helper. */
const FORBIDDEN_CLEAR_TARGETS = Object.freeze([
  "cookies",
  "localstorage",
  "localStorage",
  "indexdb",
  "indexedDB",
  "websql",
  "webSQL",
  "passwords",
  "filesystem",
  "fileSystems",
  "downloads",
]);

function buildShellCacheClearPlan(opts = {}) {
  const origin = opts.origin || walls.CONTROL_CENTER_ORIGIN;
  return {
    origin,
    dataTypes: [...SHELL_CLEAR_DATA_TYPES],
    storagesFallback: [...SHELL_CLEAR_STORAGES_FALLBACK],
    clearHttpCacheFallback: true,
    neverClear: [...FORBIDDEN_CLEAR_TARGETS],
    untouchedRickPaths: [
      walls.CANONICAL_CONTROL_CENTER,
      `${walls.CANONICAL_CONTROL_CENTER}/data`,
      `${walls.CANONICAL_WSL_RUNTIME}`,
      ".env",
      ".env.local",
      "logs",
    ],
    browserPwaUnchanged: true,
  };
}

function assertPlanIsNarrow(plan) {
  for (const t of plan.dataTypes) {
    if (FORBIDDEN_CLEAR_TARGETS.includes(t)) {
      throw new Error(`SHELL_CACHE_CLEAR_FORBIDDEN_TYPE:${t}`);
    }
  }
  for (const t of plan.storagesFallback) {
    if (FORBIDDEN_CLEAR_TARGETS.includes(t)) {
      throw new Error(`SHELL_CACHE_CLEAR_FORBIDDEN_STORAGE:${t}`);
    }
  }
  if (!plan.origin || !String(plan.origin).startsWith("http://127.0.0.1:")) {
    throw new Error("SHELL_CACHE_CLEAR_ORIGIN_INVALID");
  }
  return true;
}

/** Longest the window waits for the old-cache clear before loading the page anyway. */
const CLEAR_TIMEOUT_MS = 5000;

/**
 * Clear Electron session shell cache for the Control Center origin only.
 * @param {Electron.Session} ses
 * @param {{ origin?: string }} [opts]
 */
async function clearControlCenterShellCache(ses, opts = {}) {
  const plan = buildShellCacheClearPlan(opts);
  assertPlanIsNarrow(plan);
  if (!ses) {
    throw new Error("SHELL_CACHE_CLEAR_SESSION_REQUIRED");
  }

  const calls = [];

  if (typeof ses.clearData === "function") {
    const clearOpts = {
      origins: [plan.origin],
      dataTypes: plan.dataTypes,
    };
    calls.push({ api: "clearData", ...clearOpts });
    await ses.clearData(clearOpts);
  } else if (typeof ses.clearStorageData === "function") {
    const clearOpts = {
      origin: plan.origin,
      storages: plan.storagesFallback,
    };
    calls.push({ api: "clearStorageData", ...clearOpts });
    await ses.clearStorageData(clearOpts);
    // HTTP cache is not origin-filtered on older clearCache; still only
    // disk HTTP cache — not cookies / localStorage / IndexedDB / files.
    if (plan.clearHttpCacheFallback && typeof ses.clearCache === "function") {
      calls.push({ api: "clearCache" });
      await ses.clearCache();
    }
  } else {
    throw new Error("SHELL_CACHE_CLEAR_APIS_UNAVAILABLE");
  }

  return { ok: true, plan, calls };
}

/**
 * Clear shell cache, then navigate. Guarantees clear-before-navigation.
 * @param {{ loadURL: Function, webContents?: { session: object } }} win
 * @param {object} [ses]
 * @param {{ origin?: string, url?: string }} [opts]
 */
async function loadControlCenterAfterShellCacheClear(win, ses, opts = {}) {
  const session = ses || win?.webContents?.session;
  const url = opts.url || walls.CONTROL_CENTER_ORIGIN;
  // The clear must never be able to hold the window up: if the browser engine is slow or the clear fails, say so
  // and load the page anyway (the server also replaces an old service worker on its own).
  const limitMs = opts.clearTimeoutMs ?? CLEAR_TIMEOUT_MS;
  let clearResult;
  let timer;
  try {
    clearResult = await Promise.race([
      clearControlCenterShellCache(session, opts),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("SHELL_CACHE_CLEAR_TIMEOUT")), limitMs);
      }),
    ]);
  } catch (err) {
    clearResult = { ok: false, error: String((err && err.message) || err), plan: buildShellCacheClearPlan(opts), calls: [] };
  } finally {
    clearTimeout(timer);
  }
  await win.loadURL(url);
  return { ...clearResult, navigatedTo: url, clearedBeforeNavigation: Boolean(clearResult.ok) };
}

module.exports = {
  SHELL_CLEAR_DATA_TYPES,
  SHELL_CLEAR_STORAGES_FALLBACK,
  FORBIDDEN_CLEAR_TARGETS,
  buildShellCacheClearPlan,
  assertPlanIsNarrow,
  clearControlCenterShellCache,
  loadControlCenterAfterShellCacheClear,
};
