# RICK HANDOFF — Control Center Exact Reference V5

- **stageId:** control-center-ui-modernization-stage1
- **runId:** exact-ref-v5
- **timestamp:** 2026-09-22T16-31-37Z
- **PR:** #333
- **branch:** cursor/rick-command-center-ui-modernization-stage1-d930
- **CURRENT_PR_HEAD:** `e2b0c4ea02444ae839cfbd9729e3809454eb09b7`
- **status:** WAITING_HUMAN (owner visual review)

## Strategy

STOP redrawing. Use `RICK_CONTROL_CENTER_EXACT_REFERENCE.png` (1672×941) as SOURCE ASSET.

Architecture: EXACT REFERENCE ART + REAL HTML/CSS PANELS + REAL RICK DATA + REAL INTERACTION.

## Exact art pack

`control-center/public/art/exact-reference/`

Required crops present (webp+png): header, portal-header, left/right frames, bottom desk, Rick orchestrator, science chamber, stickies, mug, pizza, blueprint.

Bot art: `agents/agent-{spark,byte,gear,volt,orbit}.{png,webp}`

Map (decorative only): Spark→Scout · Byte→Analyst · Gear→Forge · Volt→Navigator · Orbit→Operations

## Checklist

| Flag | Value |
|------|-------|
| EXACT_REFERENCE_ASSET_EXTRACTION | YES |
| RICK_REFERENCE_ART_USED | YES |
| REFERENCE_BOT_ART_USED | YES |
| REFERENCE_LAB_FRAME_USED | YES |
| REFERENCE_BOTTOM_DESK_USED | YES |
| REFERENCE_RIGHT_CHAMBER_USED | YES |
| REAL_DATA_ONLY | YES |
| BACKEND_REWRITE | NO |
| SECOND_CONTROL_CENTER | NO |
| BUSINESS_OPERATIONS_GATE | CLOSED |
| LIVE_AUTHORITY_DECISION_D | NOT_AUTHORIZED |
| OPENAI_FINAL_EXACT_TIP_REVIEW_RUN | NO |
| PR_MERGED | NO |

## Owner visual criteria (human)

REFERENCE_LAYOUT_MATCH / COLOR / DENSITY / ART_ASSET / LAB_DETAIL / AGENT_VISUAL / RICK_PANEL → **pending owner**

## Artifacts (1672×941)

- `/opt/cursor/artifacts/cc_exact_ref_v5_home.png`
- `/opt/cursor/artifacts/cc_exact_ref_v5_compare.png`
- `/opt/cursor/artifacts/cc_exact_ref_v5_overlay.png`
- crops: header / rick_panel / agent_orchestration / bottom_desk (`*_v5.png`)

## Tests

CONTROL_CENTER_TESTS / UI_TESTS: Stage 1 modernization — PASS

## Walls

PR #314 / #315 untouched. SPEND/PUBLISH/DEPLOY DISABLED.

## NEXT_ACTION

Michael performs V5 visual approval.
