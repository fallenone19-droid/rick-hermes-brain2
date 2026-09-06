# Phase 11 — Model Manager (SPEC)

**Status:** IMPLEMENTED (fixture catalog + router; never permanently tied) — graded in `PHASE-11-AUDIT.md` (27P / 1Part / 0Gap)  
**Canon:** `rick/LOCKED-PLAN.md` § PHASE 11  
**Depends on:** Foundation 0–9 accepted; Phase 10 AI Lab shipped  
**Code:** `src/lib/rick-models/` · tools on Rick core · `npm run smoke:phase11` · `npm run audit:phase11`

## Goal

Rick Model Router across **cloud + local** model types. Never permanently tied to one model.

## Delivered

| Item | Location |
|------|----------|
| Pipeline | `src/lib/rick-models/` |
| Tools | `model_list` · `model_route` · `model_set_pref` · `model_clear_pref` · `model_health` · `model_policy` · `model_sync_vault` · `model_status` |
| Legacy | `route_model` delegates to Phase 11 manager |
| Skill | `.hermes/skills/rick-models/SKILL.md` |
| Vault | `vault/RICK/Models/{Cloud,Local,Routes,Policies}` |
| Smoke / audit | `npm run smoke:phase11` / `audit:phase11` |

## Rules

- Preferences are sticky until cleared — `permanentLock` stays false
- Every route surfaces alternatives when the catalog allows
- Forever-lock / only-ever-use-one-model → **STRAY**
- Fixture health only — no invented uptime %
- Vault writes: propose → approve → apply

## Explicit non-goals (STRAY)

- Forever-lock to a single model
- Phase 12–15 (Hybrid, Autonomy, Learn, Command Center)
- Invented live provider uptime / billing metrics

## Done when

1. `npm run smoke:phase11` PASS  
2. `npm run audit:phase11` 0 GAP  
3. Multi-model catalog + clearable prefs + alternatives on routes  

## Stop

Michael ordered Phase 11. After grade: **stop** until he unlocks Phase 12+.
