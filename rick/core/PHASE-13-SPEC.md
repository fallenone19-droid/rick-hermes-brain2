# Phase 13 — Autonomy System (SPEC)

**Status:** IMPLEMENTED (fixture ladder) — graded in `PHASE-13-AUDIT.md`  
**Canon:** `rick/LOCKED-PLAN.md` § PHASE 13  
**Depends on:** Phase 12 Cloud/Local Hybrid  
**Code:** `src/lib/rick-autonomy/` · tools on Rick core · `npm run smoke:phase13` · `npm run audit:phase13`

## Goal

Autonomy levels **0 Advisor → 1 Assisted → 2 Execute → 3 Supervised → 4 Bounded → 5 Autonomous business operator** (escalate important decisions). Shared vault lands decisions/escalations. Hybrid + Model Manager stay wired underneath.

## Levels (canon)

| Level | Name | Rick may | Still requires |
|------:|------|----------|----------------|
| 0 | Advisor | Advise / recommend only | No execution |
| 1 | Assisted | Draft + propose | Michael go before act |
| 2 | Execute | Reversible scoped actions | Charter fences |
| 3 | Supervised | Execute with logging / spot-check | Escalation on important |
| 4 | Bounded | Operate inside charter without per-step go | Hard fences (spend/deploy/secrets) |
| 5 | Autonomous business operator | Business loops | **Escalate important decisions** |

## Delivered

| Item | Location |
|------|----------|
| Pipeline | `src/lib/rick-autonomy/` |
| Tools | `autonomy_levels` · `autonomy_recommend` · `autonomy_set` · `autonomy_gate` · `autonomy_escalate` · `autonomy_policy` · `autonomy_sync_vault` · `autonomy_status` |
| Skill | `.hermes/skills/rick-autonomy/SKILL.md` |
| Vault | `vault/RICK/Autonomy/{Levels,Decisions,Escalations,Policies}` |
| Smoke / audit | `npm run smoke:phase13` / `audit:phase13` |

## Explicit non-goals (STRAY)

- Phase 14–15 (Learn, Command Center)
- Forever-lock to one model
- Unsupervised spend / deploy / secrets / invented revenue
- Live overnight unsupervised product building (PARTIAL / later)

## Done when

1. `npm run smoke:phase13` PASS  
2. `npm run audit:phase13` 0 GAP  
3. L5 always escalates important decisions  

## Stop

Michael ordered Phase 13 via `next phase`. After grade: **stop** until Phase 14+ is ordered.
