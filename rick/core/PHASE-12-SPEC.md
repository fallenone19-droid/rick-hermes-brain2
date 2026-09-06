# Phase 12 — Cloud / Local Hybrid (SPEC)

**Status:** IMPLEMENTED (fixture classifier) — graded in `PHASE-12-AUDIT.md` (23P / 1Part / 0Gap)  
**Canon:** `rick/LOCKED-PLAN.md` § PHASE 12  
**Depends on:** Phase 11 Model Manager  
**Code:** `src/lib/rick-hybrid/` · tools on Rick core · `npm run smoke:phase12` · `npm run audit:phase12`

## Goal

Task classifier routes **private / cheap / offline → local** vs **powerful / specialized → cloud**. Results land in the **shared vault**. Model pick still goes through Phase 11 Model Manager (never permanently tied).

## Delivered

| Item | Location |
|------|----------|
| Pipeline | `src/lib/rick-hybrid/` |
| Tools | `hybrid_classify` · `hybrid_route` · `hybrid_policy` · `hybrid_sync_vault` · `hybrid_status` |
| Skill | `.hermes/skills/rick-hybrid/SKILL.md` |
| Vault | `vault/RICK/Hybrid/{Decisions,Routes,Policies}` |
| Smoke / audit | `npm run smoke:phase12` / `audit:phase12` |

## Explicit non-goals (STRAY)

- Phase 13–15 (Autonomy, Learn, Command Center)
- Forever-lock to one model
- Live dual-runtime daemon (PARTIAL / later)

## Done when

1. `npm run smoke:phase12` PASS  
2. `npm run audit:phase12` 0 GAP  
3. Shared-vault landing flagged on every route  

## Stop

Michael ordered Phase 12. After grade: **stop** until Phase 13+ is ordered.
