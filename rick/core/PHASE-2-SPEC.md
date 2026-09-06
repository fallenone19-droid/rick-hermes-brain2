# Phase 2 — Research & Market Intelligence Engine

**Status:** IMPLEMENTED (fixture-first; live web optional) — re-audit graded in `PHASE-2-AUDIT.md` (26P / 1Part / 0Gap)  
**Canon:** `rick/LOCKED-PLAN.md`  
**Code:** `src/lib/rick-research/` · tools on Rick core · smoke `npm run smoke:phase2` · audit `npm run audit:phase2`

## Goal

Rick can turn a question into scored, evidence-backed opportunity recommendations — not vibes.

## Pipeline (locked)

```
Question
  → Research sources
  → Collect information
  → Deduplicate
  → Evaluate credibility
  → Extract data
  → Identify patterns
  → Compare opportunities
  → Score opportunities
  → Make recommendation
```

## Required output shape (example)

```text
NICHE: Preschool educational stories
DEMAND: High
COMPETITION: High
PRODUCTION COST: Medium
RPM POTENTIAL: Low/Medium
REPEATABILITY: Very High
IP POTENTIAL: Very High
MERCHANDISING: High
BOOK SPINOFF: Very High
LONG TERM SCORE: 8.7/10
```

## Modules to build (when ungated)

1. `src/lib/rick-research/sources.ts` — source registry + fetch adapters  
2. `src/lib/rick-research/collect.ts` — collect + normalize  
3. `src/lib/rick-research/dedupe.ts`  
4. `src/lib/rick-research/credibility.ts`  
5. `src/lib/rick-research/extract.ts`  
6. `src/lib/rick-research/score.ts` — opportunity scoring rubric  
7. `src/lib/rick-research/recommend.ts`  
8. Tools: `research_run`, `research_score`, `research_compare`  
9. Vault writes under `RICK/Research/` and `RICK/Market Intelligence/` (approve-to-apply)

## Phase 0 stub already present

`src/lib/rick-core/research.ts` only **queues** questions via `queue_research` / `web_research_hook`.  
Phase 2 replaces the stub with real execution — do not pretend Phase 0 fetched the web.

## Safety

- No fake metrics / invented testimonials  
- Cite sources or mark confidence low  
- Do not auto-start Book/Video factories from a research result without Michael approval

## Acceptance tests (when built)

1. Queue from Phase 0 stub can be promoted into a real run  
2. One niche question returns a scored card with sources  
3. Low-credibility sources are down-ranked  
4. Recommendation does not trigger factory execution

## Explicit non-goals for Phase 2

- Book manuscript generation (Phase 3)  
- Video production (Phase 4)  
- Etsy listing creation (Phase 8)
