# RICK HANDOFF — Exact Reference V7 Assembly

- **stageId:** control-center-ui-modernization-stage1
- **runId:** exact-ref-v7-assembly
- **timestamp:** 2026-09-22T17-03-52Z
- **PR:** #333
- **branch:** cursor/rick-command-center-ui-modernization-stage1-d930
- **LOCAL_HEAD:** `b4b905ccefdc6016036e03dfd7eba3dba72ee623`
- **status:** WAITING_HUMAN (owner visual review)

## Strategy

ARTWORK_LOCKED = YES. NEW_ART_GENERATED = NO.

Assembly only: layout, positioning, scaling, z-index, masking, panel geometry.

Scene layers:
- `.lab-background` (z1) — header / left / right / chamber
- app shell (z10–30) — sidebar + panels + bot/Rick art
- `.lab-foreground` (z50) — desk + mug/pizza/blueprint/stickies

## Fixes

- Rick: `.rick-information-layer` + `.rick-art-layer` (no overflow clip)
- Chamber: masked to far-right edge only
- Desk: bottom band only (~86px), props confined to FG zone
- KPI: 6-column row @ 1672
- Orch: 5 equal positions + rail
- Opaque right-column cards (no art bleed-through)

## Artifacts

- cc_exact_ref_v7_home.png
- cc_exact_ref_v7_compare.png
- cc_exact_ref_v7_overlay.png
- crops: header / agents / rick / right_column / bottom_desk

## Walls

BOG CLOSED · Decision D NOT_AUTHORIZED · SPEND/PUBLISH/DEPLOY DISABLED
OPENAI_FINAL_EXACT_TIP_REVIEW_RUN = NO · PR_MERGED = NO

## NEXT_ACTION

Michael reviews final asset assembly.
