# Rick Eyes Stage 11 Report — Freshness, Historical Reuse & Staleness Control

**Status:** PASS  
**Date:** 2026-09-07  
**Stop condition:** Stage 11 complete — **do not start Stage 12** until Michael orders it.

---

## 1. Files changed

### New
- `src/lib/rick-research/freshness.ts` — Stage 11 entry
- `src/lib/rick-research/freshness/policy.ts` — purpose policies (HEURISTIC)
- `src/lib/rick-research/freshness/purpose.ts` — includes `HISTORICAL`
- `src/lib/rick-research/freshness/assess.ts` — `FreshnessAssessment`
- `src/lib/rick-research/freshness/reuse.ts` — `HistoricalReuseDecision`
- `src/lib/rick-research/freshness/finder.ts` — historical candidate finder
- `src/lib/rick-research/freshness/refresh.ts` — content hash / refresh outcomes / new evidence
- `src/lib/rick-research/freshness/currentness.ts` — currentness language guard
- `src/lib/rick-research/freshness/format.ts` — user-visible formatters
- `src/lib/rick-research/freshness/index.ts`
- `scripts/rick-eyes-stage11-smoke.ts` / `capability-audit.ts`
- `RICK_EYES_STAGE_11_REPORT.md` / `RICK_EYES_STAGE_11_AUDIT.md`

### Updated
- `types.ts` — Stage 11 contracts; `ResearchPurpose` includes `HISTORICAL`; run fields for assessments/refs/outcomes
- `ids.ts` — `fresh` / `reuse` / `refresh` prefixes
- `obsidian-research.ts` — Freshness & Historical Reuse section
- `index.ts` — Stage 11 exports
- `package.json` — `smoke:eyes-stage11` / `audit:eyes-stage11`
- Stages 7–10 audits → Stage 12 stop-check
- ACTIVE-PHASE / CONTINUE / README / vault tracker

---

## 2. Freshness architecture

Stage 5 credibility still has a contextual `freshness` score dimension.  
Stage 11 adds a **separate** `FreshnessAssessment` beside evidence:

- `freshnessClass`: FRESH | AGING | STALE | TIMELESS | UNKNOWN  
- `basis`: RETRIEVED_AT | PUBLISHED_AT | BOTH | UNKNOWN  
- Injectable `currentDate` for deterministic tests  
- Never invents `publishedAt`

---

## 3. Contextual policies

Deterministic HEURISTIC windows per purpose (`DEFAULT_FRESHNESS_POLICIES`):

| Purpose | Fresh / Aging / Refresh-after (approx) |
|---------|----------------------------------------|
| PRICING | 14d / 60d / 90d |
| POLICY | 30d / 120d / 180d |
| TREND | 7d / 30d / 45d |
| HISTORICAL | wide windows; TIMELESS when founding-fact heuristic matches |
| CUSTOMER_PAIN | looser; reuse-with-warning for old pain reports |

---

## 4. Data-kind preservation

Historical `LIVE` stays `LIVE`. Freshness/reuse sit beside it.  
Never rewrite to `CACHED` because time passed or evidence was persisted.

---

## 5–6. Historical reuse

`decideHistoricalReuse` → REUSE | REUSE_WITH_WARNING | REFRESH_REQUIRED | DO_NOT_REUSE | UNKNOWN  

`findHistoricalEvidenceCandidates` scans Stage 9 history with HEURISTIC token relevance — no auto-merge.  
`ReusedEvidenceReference` stores `sourceRunId`, `sourceEvidenceId`, `originalRetrievedAt`, `originalDataKind`, decision, freshness.  
Old runs are never mutated.

---

## 7–8. Refresh path & failure

`createRefreshedEvidence` → new evidence ID + new `retrievedAt`.  
`compareHistoricalContent` → UNCHANGED | CONTENT_CHANGED | SOURCE_NO_LONGER_AVAILABLE | REDIRECTED | FETCH_FAILED.  
On refresh failure / missing live capability: `formatRefreshFailureMessage` → current UNKNOWN; historical dated; no “current price is $X”.

---

## 9–10. Old vs new / content change

Both versions preserved. CONTENT_CHANGED recorded without choosing a winner (Stage 12).

---

## 11. Currentness language

`validateCurrentnessLanguage` rejects currently/today/now/latest/trending now when support is only stale/aging/REFRESH_REQUIRED. Rewrites to date-qualified historical wording.  
`dateQualifyHistoricalClaim` for prices/policies.

---

## 12–13. Stage 9 / 10 integration

Assessments, decisions, reuse refs, and refresh outcomes persist on `ResearchRun`.  
Obsidian projection renders a Freshness & Historical Reuse section (still derived).

---

## 14. Missing Brave key

`liveRefreshAvailable: false` → honest refresh-failure messaging. No real API key required for Stage 11 tests.

---

## 15–16. Tests / regressions

`smoke:eyes-stage11` + `audit:eyes-stage11` PASS.  
Eyes Stages 1–11 + Phase 2 PASS.

---

## 17. Known limitations

- No automatic pipeline injection of history into every new run (API available; deliberate apply)
- No conflict winner / truth resolution
- No scheduled refresh jobs
- Matching is deterministic text/topic — not full semantic memory
- Thresholds are operational heuristics, not scientific claims

---

## 18. Stage 12 readiness

Freshness and reuse provenance are ready for conflict/evolution reasoning. Stage 12 must not collapse freshness into truth.

---

## STAGE 11 MUST NOT CLAIM

Not provided: truth resolution, conflict winners, cross-run consensus, opportunity ranking, scheduled refresh, Cloud/Local `.hermes` sync.

**Provided:** Controlled, transparent reuse of historical research based on context and freshness.

---

## STOP

Michael reviews Stage 11 before proceeding.
