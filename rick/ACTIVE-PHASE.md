# Active phase tracker — LOCKED PLAN

**Canon:** `rick/LOCKED-PLAN.md`  
**Active:** PHASE 5 — Content Repurposing Engine (code)  
**Foundation still open for Michael live gates:** Phase 0 Ollama smoke + Phase 1 local vault  
**Updated:** 2026-09-06

## Gate

- One-shot 30-minute video dumps remain **STRAY** — use scene-by-scene Video Intelligence.
- “Video factory” / “content repurposing factory” dump language remains **STRAY** — redirect to `video_discover` / `repurpose_start`.
- Whole-book factory dumps remain **STRAY** — use Book Intelligence chapter-by-chapter.
- Etsy / Coding / Phase 6+ remain **STRAY**.
- Research + Video + Repurpose recommendations must not auto-publish / auto-post.

## Stray protocol

> **STRAY:** Active work is Phase 5 Content Repurposing (on Phase 0–4 foundation). One-shot long renders, spam-factory dumps, Etsy/Coding factories, Phase 6+, and whole-book dumps are blocked.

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
- [x] Book Intelligence modules + tools + `npm run smoke:phase3`
- [x] Hermes skill `rick-books`
- [ ] Michael live book_discover (optional)

## Phase 4

- [x] SPEC: `rick/core/PHASE-4-SPEC.md`
- [x] Video Intelligence scene-by-scene + tools + `npm run smoke:phase4`
- [x] Hermes skill `rick-video`
- [ ] Michael live video_discover (optional)

## Phase 5

- [x] SPEC: `rick/core/PHASE-5-SPEC.md`
- [x] Modules: ingest → analyze → shorts → tiktok → facebook → quotes → blog → email → pinterest → package → compliance
- [x] Tools: `repurpose_start`, `repurpose_analyze`, `repurpose_shorts`, `repurpose_tiktok`, `repurpose_facebook`, `repurpose_quotes`, `repurpose_blog`, `repurpose_email`, `repurpose_pinterest`, `repurpose_package`, `repurpose_compliance`, `repurpose_status`
- [x] Hermes skill `rick-repurpose`
- [x] `npm run smoke:phase5`
- [ ] Michael live repurpose_start in cockpit (optional after pull-sync)

## Next

1. Michael pull-sync  
2. Michael live Ollama brainstorm + `verify_core` (Phase 0 live gate)  
3. Michael init/open local RickVault (Phase 1 live gate)  
4. Optional: `repurpose_start` from a preschool robot long episode  
5. **Do not** start Phase 6 Coding Engine until Content Repurposing is accepted
