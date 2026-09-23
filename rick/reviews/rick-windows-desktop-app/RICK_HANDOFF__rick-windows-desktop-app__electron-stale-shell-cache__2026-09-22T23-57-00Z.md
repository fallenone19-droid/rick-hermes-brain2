# RICK HANDOFF — Electron stale SW/CSS shell cache fix

**Stage:** rick-windows-desktop-app / Electron shell cache  
**RunId:** electron-stale-shell-cache  
**Timestamp:** 2026-09-22T23-59-16Z  
**Status:** PR open (not merged)

## Summary

Electron retained `cc-shell-v1` CacheStorage for `/styles.css` across Control Center payload updates. Hard refresh showed V11; normal nav restored stale CSS. Desktop now clears Electron-only SW + cache for `http://127.0.0.1:8788` **before** first `loadURL`. Browser/PWA `public/sw.js` unchanged.

## Files changed

- `desktop/rick-control-center/src/electron-shell-cache.js` (new)
- `desktop/rick-control-center/src/main.js`
- `desktop/rick-control-center/test/electron-shell-cache.test.js` (new)
- this handoff

## Behavior

1. `createMainWindow` awaits `loadControlCenterAfterShellCacheClear`.
2. Prefer `session.clearData({ origins, dataTypes: ['cache','serviceWorkers'] })`.
3. Fallback: `clearStorageData(serviceworkers,cachestorage)` + `clearCache`.
4. Never clears cookies / localStorage / indexedDB / Rick SQLite / `.env` / logs.

## Tests

```
cd desktop/rick-control-center
node --test test/electron-shell-cache.test.js
# tests 9, pass 9

npm test
# tests 84, pass 84
```

## Report

```
PR_NUMBER = 337
BRANCH = cursor/fix-electron-stale-shell-cache-fd81
BASE_MAIN = 9206f7998e424937ee30939f49e7911c5497b4dc
CURRENT_HEAD = 57683f47bfc649b749ce42bfc757e74919e38fee

ROOT_CAUSE_FIXED = YES
SERVICE_WORKER_STATE_CLEARED = YES
CACHE_STORAGE_CLEARED = YES
CLEAR_BEFORE_NAVIGATION = YES
PERSISTENT_RICK_DATA_UNTOUCHED = YES
BROWSER_PWA_BEHAVIOR_CHANGED = NO

FILES_CHANGED = electron-shell-cache.js, main.js, electron-shell-cache.test.js (+ handoff)

FOCUSED_TESTS = electron-shell-cache.test.js (9 pass)
FULL_DESKTOP_TESTS = npm test (84 pass)
TOTAL_TESTS = 84
PASSED = 84
FAILED = 0

COMMIT_CREATED = YES
COMMIT_SHA = 57683f47bfc649b749ce42bfc757e74919e38fee

INSTALLER_REBUILT = NO
MERGED = NO
OPENAI_FINAL_REVIEW_RUN = NO
```

HUMAN ATTENTION REQUIRED: YES (merge PR #337; rebuild Windows installer; verify nav keeps V11 without hard refresh)
NEXT ACTION: Merge PR #337, rebuild installer, confirm Electron nav retains V11 CSS without Ctrl+Shift+R.
