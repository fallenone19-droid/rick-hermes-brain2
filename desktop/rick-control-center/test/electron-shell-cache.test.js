/**
 * Electron shell-cache clear — stale SW/CSS cache for local Control Center.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const walls = require("../src/walls");
const {
  SHELL_CLEAR_DATA_TYPES,
  SHELL_CLEAR_STORAGES_FALLBACK,
  FORBIDDEN_CLEAR_TARGETS,
  buildShellCacheClearPlan,
  assertPlanIsNarrow,
  clearControlCenterShellCache,
  loadControlCenterAfterShellCacheClear,
} = require("../src/electron-shell-cache");

const REPO_ROOT = path.join(__dirname, "..", "..", "..");
const SW_PATH = path.join(REPO_ROOT, "control-center", "public", "sw.js");

describe("electron shell cache clear plan", () => {
  it("targets only Control Center origin + SW/cache types", () => {
    const plan = buildShellCacheClearPlan();
    assert.equal(plan.origin, "http://127.0.0.1:8788");
    assert.deepEqual(plan.dataTypes, ["cache", "serviceWorkers"]);
    assert.deepEqual(plan.storagesFallback, ["serviceworkers", "cachestorage"]);
    assert.equal(assertPlanIsNarrow(plan), true);
    for (const forbidden of FORBIDDEN_CLEAR_TARGETS) {
      assert.equal(plan.dataTypes.includes(forbidden), false);
      assert.equal(plan.storagesFallback.includes(forbidden), false);
    }
  });

  it("declares Rick persistent paths untouched and browser PWA unchanged", () => {
    const plan = buildShellCacheClearPlan();
    assert.ok(plan.untouchedRickPaths.includes(walls.CANONICAL_CONTROL_CENTER));
    assert.ok(
      plan.untouchedRickPaths.includes(`${walls.CANONICAL_CONTROL_CENTER}/data`),
    );
    assert.ok(plan.untouchedRickPaths.includes(".env"));
    assert.ok(plan.untouchedRickPaths.includes("logs"));
    assert.equal(plan.browserPwaUnchanged, true);
  });
});

describe("clearControlCenterShellCache session API", () => {
  it("uses origin-scoped clearData for SW + cache only (no cookies/auth wipe)", async () => {
    const calls = [];
    const ses = {
      async clearData(opts) {
        calls.push({ api: "clearData", opts });
      },
      async clearStorageData() {
        calls.push({ api: "clearStorageData" });
      },
      async clearCache() {
        calls.push({ api: "clearCache" });
      },
    };
    const result = await clearControlCenterShellCache(ses);
    assert.equal(result.ok, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].api, "clearData");
    assert.deepEqual(calls[0].opts.origins, [walls.CONTROL_CENTER_ORIGIN]);
    assert.deepEqual(calls[0].opts.dataTypes, [...SHELL_CLEAR_DATA_TYPES]);
    assert.equal("cookies" in (calls[0].opts.dataTypes || {}), false);
    assert.equal(calls[0].opts.dataTypes.includes("cookies"), false);
    assert.equal(calls[0].opts.dataTypes.includes("localStorage"), false);
    assert.equal(calls[0].opts.dataTypes.includes("indexedDB"), false);
  });

  it("falls back to clearStorageData(serviceworkers,cachestorage) without broad wipe", async () => {
    const calls = [];
    const ses = {
      async clearStorageData(opts) {
        calls.push({ api: "clearStorageData", opts });
      },
      async clearCache() {
        calls.push({ api: "clearCache" });
      },
    };
    const result = await clearControlCenterShellCache(ses);
    assert.equal(result.ok, true);
    assert.equal(calls[0].api, "clearStorageData");
    assert.equal(calls[0].opts.origin, walls.CONTROL_CENTER_ORIGIN);
    assert.deepEqual(calls[0].opts.storages, [...SHELL_CLEAR_STORAGES_FALLBACK]);
    assert.equal(calls[0].opts.storages.includes("cookies"), false);
    assert.equal(calls[0].opts.storages.includes("localstorage"), false);
    assert.equal(calls[1].api, "clearCache");
  });

  it("rejects missing session", async () => {
    await assert.rejects(() => clearControlCenterShellCache(null), /SESSION_REQUIRED/);
  });
});

describe("clear before first Control Center navigation", () => {
  it("clears shell cache before loadURL", async () => {
    const order = [];
    const ses = {
      async clearData(opts) {
        order.push({ step: "clear", opts });
      },
    };
    const win = {
      webContents: { session: ses },
      async loadURL(url) {
        order.push({ step: "navigate", url });
      },
    };
    const result = await loadControlCenterAfterShellCacheClear(win);
    assert.equal(result.clearedBeforeNavigation, true);
    assert.equal(result.navigatedTo, walls.CONTROL_CENTER_ORIGIN);
    assert.equal(order.length, 2);
    assert.equal(order[0].step, "clear");
    assert.equal(order[1].step, "navigate");
    assert.equal(order[1].url, walls.CONTROL_CENTER_ORIGIN);
    assert.deepEqual(order[0].opts.origins, [walls.CONTROL_CENTER_ORIGIN]);
  });
});

describe("persistent Rick data + browser PWA untouched", () => {
  it("clear helper never references Rick runtime/data paths", async () => {
    const calls = [];
    const ses = {
      async clearData(opts) {
        calls.push(JSON.stringify(opts));
      },
    };
    await clearControlCenterShellCache(ses);
    const blob = calls.join("\n");
    assert.equal(blob.includes(walls.CANONICAL_WSL_RUNTIME), false);
    assert.equal(blob.includes(walls.CANONICAL_CONTROL_CENTER), false);
    assert.equal(blob.includes(".env"), false);
    assert.equal(blob.includes("app.db"), false);
    assert.equal(blob.includes("sqlite"), false);
  });

  it("does not modify control-center public/sw.js (browser PWA unchanged)", () => {
    assert.equal(fs.existsSync(SW_PATH), true);
    const body = fs.readFileSync(SW_PATH, "utf8");
    assert.match(body, /const CACHE = `cc-static-\$\{VERSION\}`/);
    assert.match(body, /NETWORK_TIMEOUT_MS/);
    // Desktop fix must not rewrite the shared PWA worker.
    const mainSrc = fs.readFileSync(
      path.join(__dirname, "..", "src", "main.js"),
      "utf8",
    );
    const shellSrc = fs.readFileSync(
      path.join(__dirname, "..", "src", "electron-shell-cache.js"),
      "utf8",
    );
    assert.equal(mainSrc.includes("cc-static-"), false);
    assert.equal(shellSrc.includes("writeFileSync"), false);
    assert.equal(shellSrc.includes("public/sw.js"), false);
  });

  it("main.js awaits shell-cache clear before Control Center load", () => {
    const mainSrc = fs.readFileSync(
      path.join(__dirname, "..", "src", "main.js"),
      "utf8",
    );
    assert.match(mainSrc, /loadControlCenterAfterShellCacheClear/);
    assert.match(mainSrc, /loadAndRevealMainWindow\(mainWindow, splashWindow\)/);
    // Direct loadURL of Control Center origin must not bypass the helper.
    assert.equal(
      /mainWindow\.loadURL\(\s*walls\.CONTROL_CENTER_ORIGIN\s*\)/.test(mainSrc),
      false,
    );
  });

  it("a stuck clear cannot hold the window up: it gives up after the time limit and still loads the page", async () => {
    const win = { loaded: null, loadURL: async function (u) { this.loaded = u; } };
    const stuckSession = { clearData: () => new Promise(() => {}) };
    const t0 = Date.now();
    const r = await loadControlCenterAfterShellCacheClear(win, stuckSession, { clearTimeoutMs: 50 });
    assert.ok(Date.now() - t0 < 2000);
    assert.equal(win.loaded, walls.CONTROL_CENTER_ORIGIN);
    assert.equal(r.ok, false);
    assert.match(r.error, /SHELL_CACHE_CLEAR_TIMEOUT/);
    assert.equal(r.clearedBeforeNavigation, false);
  });

  it("a failing clear is reported and the page still loads", async () => {
    const win = { loaded: null, loadURL: async function (u) { this.loaded = u; } };
    const r = await loadControlCenterAfterShellCacheClear(win, { clearData: async () => { throw new Error("boom"); } });
    assert.equal(win.loaded, walls.CONTROL_CENTER_ORIGIN);
    assert.match(r.error, /boom/);
  });
});
