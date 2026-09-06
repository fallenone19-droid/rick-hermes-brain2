# Phase 4 — Video Intelligence + Production

**Status:** IMPLEMENTED (fixture-first; scene-by-scene) — re-audit graded in `PHASE-4-AUDIT.md` (33P / 1Part / 0Gap)  
**Canon:** `rick/LOCKED-PLAN.md`  
**Code:** `src/lib/rick-video/` · tools on Rick core · smoke `npm run smoke:phase4` · audit `npm run audit:phase4`

## Goal

Rick runs a dedicated **Video Intelligence** workflow — not a one-shot 30-minute render.
Break every mid/long episode into **many short regenerable scenes** (≤45s), assemble later.
YPP / Made-for-Kids compliance is in the path from discovery onward.

## Locked workflow

```
1. Discovery (adaptive questions)
2. Research (uses Phase 2 Research Engine)
3. Niche scores
4. Format choice (short / mid / long via scenes)
5. Concept
6. Script beats
7. Characters
8. Scenes (critical breakdown — many short clips)
9. Storyboard
10. Assets
11. Clip plans (one regenerable clip per scene)
12. Audio (VO / music / SFX, kids-safe)
13. Edit / assembly + shorts cuts
14. QC (multi-scene / no-one-shot checks)
15. Compliance (YPP / kids checklist)
16. Package (long + shorts outline)
```

## Explicit non-goals (still STRAY)

- One-shot / single-pass 30-minute video dumps
- “Video factory” bulk dumps that skip discovery → scenes
- Content Repurposing spam dumps (Phase 5 tools are active — use repurpose_*; spam-factory language stays STRAY)
- Etsy / Coding factories (Phase 6+)
- Auto-publish without Michael L3 approval

## Tools

| Tool | Purpose |
|------|---------|
| `video_discover` | Start / answer adaptive discovery |
| `video_research` | Niche research via Phase 2 engine |
| `video_niche` | Score video niches |
| `video_format` | Choose short/mid/long via scenes |
| `video_concept` | Episode / series concept |
| `video_script` | Script beats |
| `video_characters` | Character bible |
| `video_scenes` | **Many short scenes** (+ vault propose) |
| `video_storyboard` | Storyboard frames |
| `video_assets` | Asset list |
| `video_clips` | Per-scene regenerable clip plans |
| `video_audio` | VO / music / SFX plan |
| `video_edit` | Assembly order + shorts cuts |
| `video_qc` | QC including no-one-shot checks |
| `video_compliance` | YPP / kids checklist |
| `video_package` | Long + shorts package outline |
| `video_status` | Project status |

## Vault

- Scenes → `VIDEOS/Scenes/` (propose → Michael approve → apply)
- Scripts / Characters / Assets / Projects / Channels under `VIDEOS/`

## Acceptance

1. Discovery → package path works without LLM (fixture/deterministic)
2. Long format yields **many** scenes, each ≤45s
3. Sparse one-shot long plans refused
4. “Start video factory” / “one-shot 30-minute render” / whole-book dumps still STRAY
5. Scene-by-scene Video Intelligence (`video_discover`) is **not** STRAY
6. `npm run smoke:phase4` green
