/**
 * Main-window ready-to-show race — listener must attach before loadURL.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { EventEmitter } = require("node:events");

const walls = require("../src/walls");
const {
  attachMainWindowReadyToShow,
  loadAndRevealMainWindow,
} = require("../src/main");
const {
  loadControlCenterAfterShellCacheClear,
} = require("../src/electron-shell-cache");

function makeMockWindow({ destroyed = false } = {}) {
  const ee = new EventEmitter();
  const state = {
    shown: 0,
    closed: 0,
    destroyed,
    loadURLCalls: 0,
    listenerAttachOrder: [],
  };
  const win = Object.assign(ee, {
    show() {
      state.shown += 1;
    },
    close() {
      state.closed += 1;
    },
    isDestroyed() {
      return state.destroyed;
    },
    once(event, handler) {
      state.listenerAttachOrder.push({ event, at: "once" });
      return EventEmitter.prototype.once.call(this, event, handler);
    },
    webContents: {
      session: {
        async clearData() {
          state.listenerAttachOrder.push({ event: "clearData" });
        },
      },
    },
    async loadURL(url) {
      state.loadURLCalls += 1;
      state.listenerAttachOrder.push({ event: "loadURL", url });
      // Simulate Electron emitting ready-to-show during navigation.
      this.emit("ready-to-show");
    },
    state,
  });
  return win;
}

describe("ready-to-show listener before loadURL", () => {
  it("attaches ready-to-show listener before loadURL begins", async () => {
    const mainWin = makeMockWindow();
    const splashWin = makeMockWindow();
    const order = [];

    await loadAndRevealMainWindow(mainWin, splashWin, async (win) => {
      order.push("loadFn-start");
      const listeners = win.listeners("ready-to-show");
      assert.equal(listeners.length, 1, "listener must exist before loadURL");
      order.push("loadURL");
      await win.loadURL(walls.CONTROL_CENTER_ORIGIN);
      order.push("loadFn-end");
      return { ok: true };
    });

    assert.deepEqual(order, ["loadFn-start", "loadURL", "loadFn-end"]);
    const onceIdx = mainWin.state.listenerAttachOrder.findIndex(
      (e) => e.event === "ready-to-show",
    );
    const loadIdx = mainWin.state.listenerAttachOrder.findIndex(
      (e) => e.event === "loadURL",
    );
    assert.ok(onceIdx >= 0);
    assert.ok(loadIdx >= 0);
    assert.ok(onceIdx < loadIdx, "ready-to-show once() before loadURL");
  });

  it("shows mainWindow when ready-to-show fires during loadURL", async () => {
    const mainWin = makeMockWindow();
    const splashWin = makeMockWindow();

    await loadAndRevealMainWindow(mainWin, splashWin, async (win) => {
      await win.loadURL(walls.CONTROL_CENTER_ORIGIN);
      return { ok: true };
    });

    assert.equal(mainWin.state.shown, 1);
  });

  it("closes splash after successful ready-to-show", async () => {
    const mainWin = makeMockWindow();
    const splashWin = makeMockWindow();

    await loadAndRevealMainWindow(mainWin, splashWin, async (win) => {
      await win.loadURL(walls.CONTROL_CENTER_ORIGIN);
      return { ok: true };
    });

    assert.equal(mainWin.state.shown, 1);
    assert.equal(splashWin.state.closed, 1);
  });

  it("listener fires only once", async () => {
    const mainWin = makeMockWindow();
    const splashWin = makeMockWindow();

    await loadAndRevealMainWindow(mainWin, splashWin, async (win) => {
      await win.loadURL(walls.CONTROL_CENTER_ORIGIN);
      // Spurious second emit must not re-show / re-close.
      win.emit("ready-to-show");
      win.emit("ready-to-show");
      return { ok: true };
    });

    assert.equal(mainWin.state.shown, 1);
    assert.equal(splashWin.state.closed, 1);
    assert.equal(mainWin.listeners("ready-to-show").length, 0);
  });

  it("loadURL failure does not show mainWindow", async () => {
    const mainWin = makeMockWindow();
    const splashWin = makeMockWindow();

    await assert.rejects(
      () =>
        loadAndRevealMainWindow(mainWin, splashWin, async () => {
          throw new Error("LOAD_URL_FAILED");
        }),
      /LOAD_URL_FAILED/,
    );

    mainWin.emit("ready-to-show");
    assert.equal(mainWin.state.shown, 0);
    assert.equal(splashWin.state.closed, 0);
  });

  it("ready-to-show during a rejecting loadURL does not show mainWindow", async () => {
    const mainWin = makeMockWindow();
    const splashWin = makeMockWindow();
    mainWin.loadURL = async function loadURLFail() {
      this.emit("ready-to-show");
      throw new Error("NAV_REJECTED");
    };

    await assert.rejects(
      () =>
        loadAndRevealMainWindow(mainWin, splashWin, async (win) => {
          await win.loadURL(walls.CONTROL_CENTER_ORIGIN);
        }),
      /NAV_REJECTED/,
    );

    assert.equal(mainWin.state.shown, 0);
    assert.equal(splashWin.state.closed, 0);
    // Late emit after cancel still must not show.
    mainWin.emit("ready-to-show");
    assert.equal(mainWin.state.shown, 0);
  });

  it("cache clearing still occurs before Control Center navigation", async () => {
    const order = [];
    const ses = {
      async clearData(opts) {
        order.push({ step: "clear", opts });
      },
    };
    const mainWin = makeMockWindow();
    mainWin.webContents = { session: ses };
    mainWin.loadURL = async function loadURL(url) {
      order.push({ step: "navigate", url });
      this.emit("ready-to-show");
    };
    const splashWin = makeMockWindow();

    const result = await loadAndRevealMainWindow(
      mainWin,
      splashWin,
      loadControlCenterAfterShellCacheClear,
    );

    assert.equal(result.clearedBeforeNavigation, true);
    assert.equal(order.length, 2);
    assert.equal(order[0].step, "clear");
    assert.equal(order[1].step, "navigate");
    assert.equal(order[1].url, walls.CONTROL_CENTER_ORIGIN);
    assert.equal(mainWin.state.shown, 1);
    assert.equal(splashWin.state.closed, 1);
  });

  it("shows when ready-to-show fires after successful load returns", async () => {
    const mainWin = makeMockWindow();
    const splashWin = makeMockWindow();
    // loadURL does not emit; event comes after load succeeds.
    mainWin.loadURL = async function loadURLNoEmit(url) {
      this.state.listenerAttachOrder.push({ event: "loadURL", url });
    };

    await loadAndRevealMainWindow(mainWin, splashWin, async (win) => {
      await win.loadURL(walls.CONTROL_CENTER_ORIGIN);
      return { ok: true };
    });

    assert.equal(mainWin.state.shown, 0);
    mainWin.emit("ready-to-show");
    assert.equal(mainWin.state.shown, 1);
    assert.equal(splashWin.state.closed, 1);
  });
});

describe("attachMainWindowReadyToShow unit", () => {
  it("cancel() prevents show and splash close", () => {
    const mainWin = makeMockWindow();
    const splashWin = makeMockWindow();
    const ready = attachMainWindowReadyToShow(mainWin, splashWin);
    ready.cancel();
    mainWin.emit("ready-to-show");
    assert.equal(mainWin.state.shown, 0);
    assert.equal(splashWin.state.closed, 0);
  });

  it("skips splash close when splash already destroyed", () => {
    const mainWin = makeMockWindow();
    const splashWin = makeMockWindow({ destroyed: true });
    const ready = attachMainWindowReadyToShow(mainWin, splashWin);
    ready.markLoadSucceeded();
    mainWin.emit("ready-to-show");
    assert.equal(mainWin.state.shown, 1);
    assert.equal(splashWin.state.closed, 0);
  });
});

describe("main.js source order (ready-to-show race)", () => {
  it("createMainWindow uses loadAndRevealMainWindow (listener before load)", () => {
    const mainSrc = fs.readFileSync(
      path.join(__dirname, "..", "src", "main.js"),
      "utf8",
    );
    assert.match(mainSrc, /function attachMainWindowReadyToShow/);
    assert.match(mainSrc, /async function loadAndRevealMainWindow/);
    assert.match(
      mainSrc,
      /await loadAndRevealMainWindow\(mainWindow, splashWindow\)/,
    );
    // Anti-regression: must not await cache-load then attach ready-to-show.
    const bad =
      /await loadControlCenterAfterShellCacheClear\(mainWindow\);\s*mainWindow\.once\(\s*["']ready-to-show["']/;
    assert.equal(bad.test(mainSrc), false);
    // Helper must register once before invoking loadFn.
    const helper = mainSrc.slice(
      mainSrc.indexOf("async function loadAndRevealMainWindow"),
      mainSrc.indexOf("async function createMainWindow"),
    );
    const attachPos = helper.indexOf("attachMainWindowReadyToShow");
    const loadPos = helper.indexOf("await loadFn(mainWin)");
    assert.ok(attachPos >= 0 && loadPos > attachPos);
  });
});
