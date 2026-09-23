# RICK HANDOFF — Main-window ready-to-show race fix

**Stage:** rick-windows-desktop-app / ready-to-show race  
**RunId:** mainwindow-ready-to-show-race  
**Timestamp:** 2026-09-23T11-34-37Z  
**Status:** PR open (not merged)

## Summary

Real-machine failure: backend healthy, splash stayed visible (520×360), mainWindow loaded but remained hidden (1440×900). Root cause: `createMainWindow` awaited `loadControlCenterAfterShellCacheClear` (which calls `loadURL`) **before** attaching `ready-to-show`, so the event could fire during navigation and be missed.

Fix: register `ready-to-show` **before** any `loadURL`; reveal (show main + close splash) only after successful load; cancel on load failure so a broken window stays hidden. PR #337 shell-cache clear-before-navigation preserved.

## Files changed

- `desktop/rick-control-center/src/main.js`
- `desktop/rick-control-center/test/main-window-ready-to-show.test.js` (new)
- `desktop/rick-control-center/test/electron-shell-cache.test.js` (source assertion update)
- this handoff

## Behavior

1. `attachMainWindowReadyToShow` registers `once("ready-to-show")` before load.
2. `loadAndRevealMainWindow` then calls `loadControlCenterAfterShellCacheClear`.
3. On success: show mainWindow once + close splash safely.
4. On load failure: never show mainWindow; error still bubbles to boot → splash Error.
5. No auth / runtime deploy / updater / UI / Rick data / cookies / security-gate changes.

## Tests

```
cd desktop/rick-control-center
node --test test/main-window-ready-to-show.test.js
# tests 11, pass 11

npm test
# tests 95, pass 95
```

## Report

```
PR_NUMBER = 338
BRANCH = cursor/fix-mainwindow-ready-to-show-race-4cbc
BASE_MAIN = 65bfabc197636e3f7a2569eee0333048d502e0ce
CURRENT_HEAD = b1e52c4a7e511108c2abfc8ceb727512ad7013b4

ROOT_CAUSE_FIXED = YES
READY_LISTENER_BEFORE_LOADURL = YES
MAIN_WINDOW_SHOWN = YES
SPLASH_CLOSE_PATH = YES
LOAD_FAILURE_SAFE = YES
CACHE_CLEAR_ORDER_PRESERVED = YES

FILES_CHANGED = main.js, main-window-ready-to-show.test.js, electron-shell-cache.test.js (+ handoff)

FOCUSED_TESTS = main-window-ready-to-show.test.js (11 pass)
FULL_DESKTOP_TESTS = npm test (95 pass)
TOTAL_TESTS = 95
PASSED = 95
FAILED = 0

COMMIT_CREATED = YES
COMMIT_SHA = 068353fec8428ddd61d66927b3e7bb77e56e8f8e

INSTALLER_REBUILT = NO
MERGED = NO
OPENAI_FINAL_REVIEW_RUN = NO
```

HUMAN ATTENTION REQUIRED: YES (merge PR #338; rebuild Windows installer; verify mainWindow shows and splash closes on real PC)
NEXT ACTION: Merge PR #338, rebuild installer, confirm mainWindow visible after boot (no stuck splash).
