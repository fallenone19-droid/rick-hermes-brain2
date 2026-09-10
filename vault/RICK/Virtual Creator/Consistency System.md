# Virtual Creator — Consistency System

**Status:** PASS / COMPLETED (Stage 1)  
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

## Evidence

- OpenAI review: APPROVE (`rev_feba442113854101`)
- AUTO_POLICY: `auto_6b226e9133f14346`
- Run: `run_virtual-creator-consistency-system_mtvqw6fq_0y46`
- Smoke / audit / security / autonomy: PASS

## Canonical modules

- `src/lib/rick-virtual-creator/consistency-system/`
- `npm run smoke:virtual-creator-consistency-system`
- `npm run audit:virtual-creator-consistency-system`
