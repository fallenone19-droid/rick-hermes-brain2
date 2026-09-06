# Phase 8 — Etsy Business Engine

**Status:** IMPLEMENTED (fixture-first; human L3 before publish; no invented revenue) — re-audit graded in `PHASE-8-AUDIT.md` (29P / 1Part / 0Gap)  
**Canon:** `rick/LOCKED-PLAN.md`  
**Code:** `src/lib/rick-etsy/` · tools on Rick core · smoke `npm run smoke:phase8`

## Goal

Rick runs an **Etsy Business Engine**:

research → evaluate → design → create → mockups → listing → SEO → marketing → publish → monitor → improve

Human approval first. Autonomy only after proven. Never invent sales/revenue metrics.

## Explicit non-goals (still STRAY)

- “Etsy factory” dump language
- Auto-publish without Michael L3
- Invented traffic/revenue
- Phase 9+ Opportunity engine

## Tools

`etsy_start`, `etsy_research`, `etsy_evaluate`, `etsy_design`, `etsy_create`,
`etsy_mockups`, `etsy_listing`, `etsy_seo`, `etsy_marketing`, `etsy_publish`,
`etsy_monitor`, `etsy_improve`, `etsy_status`

## Vault

- `ETSY/Research/`
- `ETSY/Products/`
- `ETSY/Listings/`
- `ETSY/Marketing/`
- `ETSY/Analytics/`

Writes: propose → Michael approve → apply.

## Acceptance

1. Research → improve path works without LLM
2. Publish not auto-ready without Michael L3
3. “Start etsy factory” still STRAY; `etsy_start` is not
4. `npm run smoke:phase8` green
