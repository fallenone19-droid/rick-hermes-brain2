# RICK HANDOFF — Control Center sticky attention banner fix

**Stage:** `control-center-sticky-attention-banner-fix`  
**Run:** `sticky-attention-banner-fix`  
**Timestamp:** `2026-09-23T18-30-43Z`  
**Status:** IMPLEMENTATION COMPLETE · TESTS PASS · pending human merge  
**DO NOT MERGE · DO NOT BUILD INSTALLER · NO OpenAI final review yet**

## Goal

Remove unwanted sticky/fixed scrolling of the red HUMAN ATTENTION REQUIRED banner on inner pages (Chat/System) so it scrolls away with content.

## Report

```
PR_NUMBER = 341
BRANCH = cursor/control-center-sticky-attention-banner-fix-ca74
BASE_MAIN = 3e8394c4879ab794c911d6d74393aa68dacd6f1d
CURRENT_HEAD = ae09ce23332d3fa9327a36062e6a7b025ee2dde5

ROOT_CAUSE = inner-layout CSS set position:sticky + top:var(--header-h) on .attention.attention-v11 (shared with sticky topbar)
BANNER_POSITION_BEFORE = sticky (top: var(--header-h), z-index: 30)
BANNER_POSITION_AFTER = static (document flow; scrolls away)

CHAT_SCROLL_OVERLAY_FIXED = YES
SYSTEM_SCROLL_PRESERVED = YES
HOME_LAYOUT_PRESERVED = YES
RICK_RUNTIME_CONNECTION_UNCHANGED = YES

FILES_CHANGED =
  control-center/public/styles.css
  control-center/test/sticky-attention-banner.test.js

FOCUSED_TESTS = sticky-attention-banner.test.js (2/2 PASS)
FULL_CONTROL_CENTER_TESTS = npm test in control-center (66/66 PASS)
TOTAL_TESTS = 66
PASSED = 66
FAILED = 0

COMMIT_CREATED = YES
COMMIT_SHA = ae09ce23332d3fa9327a36062e6a7b025ee2dde5
```

## Evidence (CDP geometry)

- Chat top: `position=static`, `inViewport=true`, `rectTop=96`
- Chat scrolled: `position=static`, `inViewport=false`, `rectTop=-375`, `scrollY=471`
- System scrolled: `inViewport=false`, `scrollY=1577`
- Home: `cc-layout-home` + orch preserved; runtime paths untouched

## Files

- `control-center/public/styles.css` — split sticky rule; attention `position:static`
- `control-center/test/sticky-attention-banner.test.js` — focused CSS + route assertions

## Next

Owner: review PR #341 on real Windows Electron app; confirm Chat scroll no longer overlays banner; then OpenAI final review / merge when ready.

HANDOFF FILE: /workspace/rick/reviews/control-center/RICK_HANDOFF__control-center-sticky-attention-banner-fix__sticky-attention-banner-fix__2026-09-23T18-30-43Z.md  
HUMAN ATTENTION REQUIRED: YES  
CURRENT STAGE: control-center-sticky-attention-banner-fix / IMPLEMENTATION_COMPLETE_PENDING_MERGE  
NEXT ACTION: Human review PR #341; do not merge until owner accepts scroll behavior on real machine.
