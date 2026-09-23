# RICK HANDOFF — Control Center UI final surgical art cleanup (PR #339)

**Stage:** `control-center-ui-acceptance-repair`  
**Run:** `final-surgical-art-cleanup`  
**Timestamp:** `2026-09-23T12-42-00Z`  
**Status:** SCROLL LOCKED · BAKED FAKE SIDEBAR UI REMOVED · pending owner visual OK  
**DO NOT MERGE · DO NOT BUILD INSTALLER · NO OpenAI review**

## Locked (unchanged)

- Scrolling / `cc-layout-home` / `cc-layout-inner` / `padding-bottom: calc(var(--desk-h) + 108px)`
- Home structure, five-bot orchestration, Rick panel, desk asset

## Report

```
PR_NUMBER = 339
SCROLL_CODE_CHANGED = NO
SCROLL_ACCEPTANCE_PRESERVED = YES

BAKED_FAKE_SIDEBAR_UI_REMOVED = YES
HEADER_GHOST_TEXT_REMOVED = YES
RIGHT_CHAMBER_CLEAN = YES
DESK_SEAM_SOFTENED = YES
INNER_PAGE_CHASSIS_IMPROVED = YES
TRUTHFUL_ART_CHECK = PASS

FILES_CHANGED =
  control-center/public/styles.css

SCREENSHOT_HOME_1672 = /opt/cursor/artifacts/HOME_1672_FINAL.png
SCREENSHOT_HOME_1920 = /opt/cursor/artifacts/HOME_1920_FINAL.png
SCREENSHOT_SYSTEM_TOP = /opt/cursor/artifacts/SYSTEM_TOP_FINAL.png
SCREENSHOT_SYSTEM_MID = /opt/cursor/artifacts/SYSTEM_MID_FINAL.png
SCREENSHOT_SYSTEM_BOTTOM = /opt/cursor/artifacts/SYSTEM_BOTTOM_FINAL.png

COMMIT_CREATED = YES
COMMIT_SHA = f29a40b7731e44761d6c2639dcffb1a338acf727
```

## Root cause of fake sidebar metrics

`03-left-lab-frame.png` is a crop of the **old reference sidebar** containing baked “MISSION STATUS / All Systems Operational / 99.8% / Active Agents: 12 …” pixels. It was still painted via `.lab-bg-left` and sidebar `background-image`.

## Fix

1. Hide/disable `.lab-bg-left`; remove left-frame photo from sidebar; solid `#02080d` sidebar + CSS rails only.
2. Stronger header art mask + text scrim (DOM labels sole readable header text).
3. Mask chamber/right-frame to hide baked charts/UI halves; keep tube/machinery.
4. Desk fog/lip only (no padding/scroll change).
5. Light inner chassis rails/corners (no photo tiles in cards).

## Evidence

- `lab-bg-left` visibility=hidden, opacity=0
- Sidebar `background-image: none`
- DOM has no `99.8%` / “All Systems Operational”
- Real mission DOM: Runtime UNAVAILABLE · Memory NO DATA · GPU NO DATA
- System max-scroll `clearsDesk=true`, gap ≈ 108px
- Full Control Center tests: **64/64 PASS**

HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center-ui-acceptance-repair__final-surgical-art__2026-09-23T12-42-00Z.md  
HUMAN ATTENTION REQUIRED: YES  
CURRENT STAGE: control-center-ui-acceptance-repair / FINAL_ART_CLEANUP_PENDING_OWNER  
NEXT ACTION: Owner re-check FINAL screenshots on PR #339; do not merge.
