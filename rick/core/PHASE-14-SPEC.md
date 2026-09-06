# Phase 14 — Learn from results (SPEC)

**Status:** IMPLEMENTED (fixture loop) — graded in `PHASE-14-AUDIT.md` (24P / 1Part / 0Gap)  
**Canon:** `rick/LOCKED-PLAN.md` § PHASE 14  
**Depends on:** Phase 13 Autonomy System  
**Code:** `src/lib/rick-learn/` · tools on Rick core · `npm run smoke:phase14` · `npm run audit:phase14`

## Goal

Closed loop: **AI → action → result → measure → learn → update strategy → next action**.  
Apply across **Etsy, YouTube, books, apps, businesses**. Results/lessons land in the **shared vault**. Never invent metrics.

## Loop (canon)

| Step | Tool | Purpose |
|------|------|---------|
| Action | `learn_record` | Log what Rick/AI did |
| Result | (same / follow-up) | Log what happened |
| Measure | `learn_measure` | Score vs stated metrics — no invented numbers |
| Learn | `learn_lesson` | Extract durable lesson |
| Strategy | `learn_strategy` | Update domain strategy |
| Next | `learn_next` | Propose next action from strategy |

## Domains

`etsy` · `youtube` · `books` · `apps` · `businesses`

## Delivered

| Item | Location |
|------|----------|
| Pipeline | `src/lib/rick-learn/` |
| Tools | `learn_record` · `learn_measure` · `learn_lesson` · `learn_strategy` · `learn_next` · `learn_policy` · `learn_sync_vault` · `learn_status` |
| Skill | `.hermes/skills/rick-learn/SKILL.md` |
| Vault | `vault/RICK/Learn/{Cycles,Lessons,Strategies,Policies}` |
| Smoke / audit | `npm run smoke:phase14` / `audit:phase14` |

## Explicit non-goals (STRAY)

- (Phase 15 Command Center — shipped separately)
- Invented revenue / RPM / accuracy claims
- Auto-apply strategy without vault propose→approve→apply
- Live overnight unsupervised learning daemon (PARTIAL / later)

## Done when

1. `npm run smoke:phase14` PASS  
2. `npm run audit:phase14` 0 GAP  
3. Full loop works; all five domains supported  

## Stop

Michael ordered Phase 14. Phase 14 accepted; Phase 15 Command Center follows when ordered.
