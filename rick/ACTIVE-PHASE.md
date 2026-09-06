# Active phase tracker — LOCKED PLAN

**Canon:** `rick/LOCKED-PLAN.md`  
**Audit focus (now):** **PHASE 0 Core** (accept) → **PHASE 1 Obsidian** (automated done)  
**Code implemented through:** Phase 9 Opportunity Engine (paused for foundation audit)  
**Phase 10+:** **blocked** until foundation audits complete and Michael accepts  
**Updated:** 2026-09-06

## Current work

Ordered foundation audits. Phase 10 AI Lab **not** under construction.

| Phase | Audit doc | Automated |
|-------|-----------|-----------|
| 0 Core | `rick/core/PHASE-0-AUDIT.md` | 23 PASS / 4 PARTIAL / 0 GAP |
| 1 Obsidian | `rick/core/PHASE-1-AUDIT.md` | 16 PASS / 2 PARTIAL / 0 GAP |
| 2+ | pending | — |

Probes: `npm run audit:phase0` · `npm run audit:phase1`

## Gate

- Phase 10 AI Lab and later remain **STRAY / blocked** during foundation audit
- Factory dumps / one-shot 30-min video / whole-book dumps / random MMO lists remain **STRAY**
- Shared vault Cloud Rick ↔ Local Rick is fundamental

## Phase 0 checklist status

- [x] Automated capability audit (PASS/PARTIAL documented)
- [x] `smoke:phase0` + `smoke:phase0:demo`
- [ ] Michael live Ollama brainstorm gate
- [ ] Michael pull-sync + local RickVault gate (with Phase 1)

## Phase 1 checklist status

- [x] Automated capability audit
- [x] `smoke:phase1`
- [ ] Michael opens local RickVault on locked schema
- [ ] Michael retrieval smoke against local vault

## Next

1. Michael accepts Phase 0 + Phase 1 automated audits (and runs live gates when ready)  
2. Then audit Phase 2 Research Engine the same way  
3. Only after foundation acceptance → resume later phases in order
