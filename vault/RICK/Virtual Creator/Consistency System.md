# Virtual Creator — Consistency System

**Status:** PLANNED (Stage 1)  
**Stage id:** `virtual-creator-consistency-system`  
**Depends on:** `virtual-creator-character-engine` PASS · `virtual-creator-content-factory` PASS

## Purpose

Keep a fictional virtual creator coherent across posts, image/video prompts, scripts, captions, recurring series, campaigns, and future content batches. Detect drift from Character Engine identity and recommend repairs before content is approved.

## Boundaries

- Not a publishing system
- No live platform writes / account creation / spend / ads / publish / deploy
- Character Engine remains canonical identity
- Content Factory remains canonical content packages
- Deterministic rules are authoritative for hard constraints
- UNKNOWN / NOT_CONSTRAINED is first-class — never invent missing canon
- Stage-bound auto-approval / auto-merge only — lane not mass-enabled

## Canonical modules

- `src/lib/rick-virtual-creator/consistency-system/`
- `npm run smoke:virtual-creator-consistency-system`
- `npm run audit:virtual-creator-consistency-system`
