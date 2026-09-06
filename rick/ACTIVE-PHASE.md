# Active phase tracker — LOCKED PLAN

**Canon:** `rick/LOCKED-PLAN.md`  
**Active:** PHASE 2 — Research & Market Intelligence Engine (code)  
**Foundation still open for Michael live gates:** Phase 0 Ollama smoke + Phase 1 local vault  
**Updated:** 2026-09-06

## Gate

- Book / Video / Coding / Etsy factories remain **STRAY** until their phases are unlocked.
- Research recommendations must not auto-start factories.

## Stray protocol

> **STRAY:** Active work is Phase 2 Research (on top of Phase 0/1 foundation). Factories and later engines are blocked.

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
- [x] Modules: sources → collect → dedupe → credibility → extract → score → recommend → pipeline
- [x] Tools: `research_run`, `research_score`, `research_compare`, `research_promote_queue`
- [x] Fixtures under `vault/RICK/Research/fixtures/`
- [x] Hermes skill `rick-research`
- [x] `npm run smoke:phase2`
- [ ] Michael live research_run in cockpit (optional after pull-sync)

## Next

1. Michael pull-sync  
2. Michael live Ollama brainstorm + `verify_core` (Phase 0 live gate)  
3. Michael init/open local RickVault (Phase 1 live gate)  
4. Optional: `research_score` preschool niche in cockpit  
5. **Do not** start Phase 3 Book Intelligence until Research foundation is accepted
