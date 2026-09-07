# Rick Eyes Stage 12 Report — Conflict Detection, Reconciliation & Resolution

**Status:** PASS  
**Date:** 2026-09-07  
**Stop condition:** Stage 12 complete — **STOP** for Michael review before any further Eyes work.

---

## 1. Files changed

### New
- `src/lib/rick-research/conflict-resolution.ts` — Stage 12 entry
- `src/lib/rick-research/conflict/compare.ts` — scope/comparability
- `src/lib/rick-research/conflict/detect.ts` — detection (separate from resolve)
- `src/lib/rick-research/conflict/resolve.ts` — explainable reconciliation
- `src/lib/rick-research/conflict/format.ts` — user-visible formatting
- `src/lib/rick-research/conflict/index.ts`
- `scripts/rick-eyes-stage12-smoke.ts` / `capability-audit.ts`
- `RICK_EYES_STAGE_12_REPORT.md` / `RICK_EYES_STAGE_12_AUDIT.md`

### Updated
- `types.ts` — extended `ResearchConflict`, `ConflictResolution`, statuses, corroboration, claim resolution status
- `normalize.ts` — Stage 12 statuses; maps Stage 1 `unresolved`/`resolved`
- `obsidian-research.ts` — Conflicts & Resolutions section
- `index.ts` — Stage 12 exports
- `package.json` — smoke/audit stage12
- Stages 1/7–11 audits stop-checks updated
- ACTIVE-PHASE / CONTINUE / README / vault tracker

---

## 2. Conflict model

Extended Stage 1 `ResearchConflict` (kept `claimAId`/`claimBId`) with:

- `conflictType`, `claimIds` clusters, `evidenceIds`, `severity`
- Statuses: DETECTED | RESOLVED | LIKELY_RESOLVED | UNRESOLVED | NOT_ACTUALLY_CONFLICTING | INSUFFICIENT_EVIDENCE
- `resolutionObject: ConflictResolution` with rationale, preferred/superseded claim IDs, evidence needs, refreshNeeded
- `ClaimResolutionStatus`: CURRENTLY_SUPPORTED | SUPERSEDED_FOR_CURRENT_USE | … — **never TRUE/FALSE**

---

## 3–6. Detection & comparability

`detectConflicts` vs `resolveConflict` are separate.  
Comparability checks region, plan/tier, currency, billing period, methodology, market definition, event type before declaring conflict.  
Regional / tier differences → `NOT_ACTUALLY_CONFLICTING`.

---

## 7–8. Temporal + source quality

Official-vs-official temporal change → `RESOLVED` with current vs historical; old claim retained as superseded historically — **not FALSE**.  
Stage 5 credibility bands + Stage 11 freshness inform resolution. Newer weak blogs do **not** auto-win over older primary sources.

---

## 9–11. Corroboration / no truth %

Syndicated copies counted with limited independence.  
No `truthProbability`. No averaging of forecasts. Explanations required for RESOLVED/LIKELY_RESOLVED.

---

## 12–14. Cross-run / persistence / Obsidian

Resolutions live on the **current** run; historical runs stay immutable.  
Conflicts persist in Stage 9 JSON. Stage 10 notes render Conflicts & Resolutions (derived).

---

## 15–16. Tests / regressions

`smoke:eyes-stage12` + `audit:eyes-stage12` PASS.  
Eyes Stages 1–12 + Phase 2 PASS.

---

## 17. Limitations

- Deterministic baseline only (optional model assist not wired)
- No FX conversion; no infinite research loops
- No global topic truth database
- No opportunity scoring / ranking integration
- Bounded pairwise+cluster detection — not full semantic NLP

---

## 18. Next Eyes readiness

Conflict reconciliation is run-scoped and explainable. Later stages may use resolutions for analysis — must not collapse into a silent global truth store or auto-business actions.

---

## STAGE 12 MUST NOT CLAIM

Not a truth engine. Not opportunity ranking. Not scheduled research. Not marketplace APIs.

**Provided:** Conflict detection and explainable reconciliation with historical retention.

---

## STOP

Michael reviews Stage 12 before proceeding.
