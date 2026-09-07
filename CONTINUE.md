# Saved progress

**LOCKED PLAN is canon.** See `rick/ACTIVE-PHASE.md`.

## Now
- Locked plan **0–15 complete**
- **Rick Needs Eyes — Stage 0** audit **PASS** — **STOPPED** for Michael review
- Report: `RICK_EYES_STAGE_0_AUDIT.md`
- **No research code changed** in Stage 0

## Eyes Stage 0 verdict (short)
- Research engine exists (Phase 2), **fixture-first**
- Only **1 live adapter**: static Wikipedia URL (not query-driven search)
- Scoring/extract are **heuristic**; no typed LIVE/FIXTURE/HEURISTIC provenance yet
- Books + Video call the engine; Etsy/Opportunity/Coding/Command use separate fixtures

## Verify
```bash
# Stage 0 is docs-only; existing research smoke still green:
npm run smoke:phase2
```

## Do not
- Start Eyes Stage 1 until Michael orders it
- Fake live data / silent fixture fallback
- Auto-start factories from research recommendations
