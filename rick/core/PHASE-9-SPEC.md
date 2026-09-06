# Phase 9 — Opportunity Engine (Passive-Income Discovery)

**Status:** IMPLEMENTED (fixture-first; scored dashboard; no invented revenue) — re-audit graded in `PHASE-9-AUDIT.md` (26P / 1Part / 0Gap)  
**Canon:** `rick/LOCKED-PLAN.md`  
**Code:** `src/lib/rick-opportunity/` · tools on Rick core · smoke `npm run smoke:phase9`

## Goal

Continuous opportunity search with a **scored dashboard** — not random “make money online” lists.

## Locked workflow

```
scan → collect → score → rank → challenge → experiment → dashboard → track
```

## Explicit non-goals (still STRAY)

- “Opportunity factory” / random MMO lists
- Invented revenue / orders
- Auto-start of book/video/etsy/coding/website factories
- AI Lab / Phase 10+

## Tools

`opp_start`, `opp_scan`, `opp_collect`, `opp_score`, `opp_rank`, `opp_challenge`,
`opp_experiment`, `opp_dashboard`, `opp_track`, `opp_status`

## Vault

- `BUSINESS/Research/`
- `BUSINESS/Opportunities/`
- `BUSINESS/Experiments/`

Writes: propose → Michael approve → apply.

## Acceptance

1. Scan → track path works without LLM
2. Experiment requires Michael L3
3. “Opportunity factory” / MMO lists still STRAY; `opp_start` is not
4. `npm run smoke:phase9` green
