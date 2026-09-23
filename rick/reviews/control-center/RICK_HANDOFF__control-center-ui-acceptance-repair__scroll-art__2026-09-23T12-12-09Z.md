# RICK HANDOFF — Control Center UI acceptance repair (scroll + lab art)

**Stage:** `control-center-ui-acceptance-repair`  
**Run:** `scroll-art`  
**Timestamp:** `2026-09-23T12-12-09Z`  
**Status:** PASS (implementation) · DO NOT MERGE · DO NOT BUILD INSTALLER · NO OpenAI review yet

## Report

```
PR_NUMBER = 339
BRANCH = cursor/cc-ui-scroll-art-acceptance-9f6d
BASE_MAIN = 6910f5d5d9cdaac39dc3752469c9422713c9b576
CURRENT_HEAD = 28ee9ed13397022de6e91d2b03d701ea6c0b293b

INNER_PAGE_SCROLL_FIXED = YES
SYSTEM_FULL_PAGE_REACHABLE = YES
BOTTOM_ART_NO_LONGER_BLOCKS_CONTENT = YES

HOME_LAYOUT_PRESERVED = YES
LAB_ART_INTEGRATION_IMPROVED = YES
HEADER_ART_FIXED = YES
RIGHT_ART_FIXED = YES
BOTTOM_ART_FIXED = YES

FILES_CHANGED =
  control-center/lib/layout.js
  control-center/lib/art.js
  control-center/public/styles.css
  control-center/test/stage1-ui-modernization.test.js
  rick/reviews/control-center/RICK_HANDOFF__control-center-ui-acceptance-repair__scroll-art__2026-09-23T12-12-09Z.md

UI_TESTS = control-center/test/stage1-ui-modernization.test.js (PASS)
FULL_CONTROL_CENTER_TESTS = node --test test/*.test.js (PASS)
TOTAL_TESTS = 64
PASSED = 64
FAILED = 0

SCREENSHOT_HOME_1672 = /opt/cursor/artifacts/cc-home-1672x941.png
SCREENSHOT_SYSTEM_TOP = /opt/cursor/artifacts/cc-system-top-1672x941.png
SCREENSHOT_SYSTEM_BOTTOM = /opt/cursor/artifacts/cc-system-bottom-1672x941.png
SCREENSHOT_HOME_1920 = /opt/cursor/artifacts/cc-home-1920x1080.png

COMMIT_CREATED = YES
COMMIT_SHA = 28ee9ed13397022de6e91d2b03d701ea6c0b293b
```

## Root cause

V8 (`overflow: hidden !important` on `.main`) + V11 (`height/max-height: 100vh; overflow: hidden` on `.app-main` / `.main`) locked **all** routes into the Home cinematic one-viewport shell. Inner pages (e.g. `/system`) could not document-scroll; fixed `.lab-fg-desk` (z50) covered unreachable content.

## Fix (layout/CSS/art integration only)

1. `cc-layout-home` (path `/`) vs `cc-layout-inner` (all other authed routes) on `<body>`.
2. Scope fixed-viewport overflow rules to **home only**.
3. Inner: `overflow-y: auto` on body, `app-main`/`main` grow with content, desk-safe `padding-bottom: calc(var(--desk-h) + 108px)`.
4. Art: header `cover` crop (not stretch), wider right chamber + housing rail, soft desk mask, hide duplicate prop layers already baked into desk PNG, instrument card left rails.

## Locked — untouched

Electron startup, runtime deploy, updater, auth, backend, safety gates, agent logic, data, routes, navigation behavior. No new artwork.

## Evidence (viewport metrics)

- Home 1672×941: `cc-layout-home`, `scrollHeight === clientHeight` (941), main overflow hidden.
- System 1672×941: `cc-layout-inner`, `scrollHeight` 2391, max `scrollY` 1450.
- At max scroll: last `.page-shell` bottom clears desk top by ~108px (`clearsDesk: true`).

## Human next

1. Review PR #339 screenshots + layout on real Windows PC after sync (optional).
2. Do **not** merge until Michael accepts.
3. Do **not** build installer / run final OpenAI review yet.

HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center-ui-acceptance-repair__scroll-art__2026-09-23T12-12-09Z.md  
HUMAN ATTENTION REQUIRED: YES  
CURRENT STAGE: control-center-ui-acceptance-repair / PASS_PENDING_HUMAN  
NEXT ACTION: Human review PR #339; do not merge until accepted.
