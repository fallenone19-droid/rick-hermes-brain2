# Active phase tracker — LOCKED PLAN

**Canon:** `rick/LOCKED-PLAN.md`  
**Active:** PHASE 4 — Video Intelligence + Production (code)  
**Foundation still open for Michael live gates:** Phase 0 Ollama smoke + Phase 1 local vault  
**Updated:** 2026-09-06

## Gate

- One-shot 30-minute video dumps remain **STRAY** — use scene-by-scene Video Intelligence.
- “Video factory” dump language remains **STRAY** — redirect to `video_discover`.
- Whole-book factory dumps remain **STRAY** — use Book Intelligence chapter-by-chapter.
- Etsy / Coding / Phase 5+ remain **STRAY**.
- Research + Video recommendations must not auto-publish.

## Stray protocol

> **STRAY:** Active work is Phase 4 Video Intelligence (on Phase 0–3 foundation). One-shot long renders, Etsy/Coding factories, Phase 5+, and whole-book dumps are blocked.

## Phase 0

- [x] Core modules + tools + `npm run smoke:phase0`
- [x] Demo chat E2E (`npm run smoke:phase0:demo`) — brainstorm + STRAY + verify
- [ ] Live cockpit smoke with Ollama key (Michael)
- [ ] Pull-sync confirms `rick-core` skill (Michael)

## Phase 1

- [x] Vault schema, sync contract, read tools, approve-to-write
- [x] Templates + Hermes obsidian-vault skill
- [x] `npm run smoke:phase1`
- [ ] Michael opens local RickVault
- [ ] Discord/local retrieval smoke by Michael

## Phase 2

- [x] SPEC: `rick/core/PHASE-2-SPEC.md`
- [x] Research pipeline + tools + fixtures + `npm run smoke:phase2`
- [x] Hermes skill `rick-research`
- [ ] Michael live research_run in cockpit (optional after pull-sync)

## Phase 3

- [x] SPEC: `rick/core/PHASE-3-SPEC.md`
- [x] Modules: discovery → market → opportunity → challenge → blueprint → bible → chapter → editorial → publishing → compliance
- [x] Tools: `book_*`
- [x] Hermes skill `rick-books`
- [x] `npm run smoke:phase3`
- [ ] Michael live book_discover in cockpit (optional after pull-sync)

## Phase 4

- [x] SPEC: `rick/core/PHASE-4-SPEC.md`
- [x] Modules: discovery → research → niche → format → concept → script → characters → **scenes** → storyboard → assets → clips → audio → edit → QC → compliance → package
- [x] Tools: `video_discover`, `video_research`, `video_niche`, `video_format`, `video_concept`, `video_script`, `video_characters`, `video_scenes`, `video_storyboard`, `video_assets`, `video_clips`, `video_audio`, `video_edit`, `video_qc`, `video_compliance`, `video_package`, `video_status`
- [x] Hermes skill `rick-video`
- [x] `npm run smoke:phase4`
- [ ] Michael live video_discover in cockpit (optional after pull-sync)

## Next

1. Michael pull-sync  
2. Michael live Ollama brainstorm + `verify_core` (Phase 0 live gate)  
3. Michael init/open local RickVault (Phase 1 live gate)  
4. Optional: `video_discover` preschool robot bedtime series  
5. **Do not** start Phase 5 Content Repurposing until Video Intelligence is accepted
