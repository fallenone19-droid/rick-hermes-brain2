# Rick Eyes Stage 5 Report — Source Credibility & Evidence Quality

**Status:** PASS  
**Date:** 2026-09-07  
**Stop condition:** Stage 5 complete — **do not start Stage 6** until Michael orders it.

---

## 1. Files changed

### New
- `src/lib/rick-research/source-classify.ts`
- `src/lib/rick-research/assess-credibility.ts`
- `src/lib/rick-research/assess-evidence-quality.ts`
- `src/lib/rick-research/assess.ts`
- `scripts/rick-eyes-stage5-smoke.ts`
- `scripts/rick-eyes-stage5-capability-audit.ts`
- `RICK_EYES_STAGE_5_REPORT.md` / `RICK_EYES_STAGE_5_AUDIT.md`

### Updated
- `src/lib/rick-research/types.ts` — Stage 5 assessment types + `ResearchRun` fields
- `src/lib/rick-research/ids.ts` — `assess` prefix
- `src/lib/rick-research/pipeline.ts` — attach assessments without mutating evidence
- `src/lib/rick-research/index.ts` — exports
- `package.json` — `smoke:eyes-stage5` / `audit:eyes-stage5`
- `rick/ACTIVE-PHASE.md`, `CONTINUE.md`, `README.md`

---

## 2. Existing credibility logic reused

**Kept (Phase 2):**
- `credibility.ts` — `CredibilityTier` sort weights + `rankDocsByCredibility`
- Registry `trustWeight` / `trustScore` (HEURISTIC) for routing preference
- Opportunity `score.ts` HEURISTIC dimension scoring (unchanged)

**Added (Stage 5):** contextual source credibility + evidence quality assessments as **separate objects** alongside evidence — not a replacement for Phase 2 ranking.

---

## 3. Source classification design

Conservative heuristics:

| Signal | Class |
|--------|--------|
| `.gov` | GOVERNMENT |
| `.edu` | ACADEMIC (conservative) |
| Small official allowlist (YouTube/Etsy/Google help, etc.) | PRIMARY_OFFICIAL |
| reddit / HN / Quora / SO | FORUM |
| twitter/x/facebook/… | SOCIAL |
| Major news hosts | MAJOR_NEWS |
| `.com`/`.io`/`.co` commercial | COMPANY |
| `.org` (default) | **UNKNOWN** (not auto-authority) |
| manual / user | USER_SUPPLIED |
| fixture | INTERNAL_FIXTURE |

---

## 4. Credibility dimensions

All HEURISTIC `EvidenceScore` (0–1):

- authority (purpose-contextual)
- topicalRelevance
- freshness (contextual; never invents `publishedAt`)
- independence (purpose-contextual)
- evidenceTransparency
- commercialBiasRisk
- overall + **band** HIGH|MEDIUM|LOW|UNKNOWN

---

## 5. Evidence-quality dimensions

Separate structure:

- directness
- specificity
- completeness
- verifiability
- overall + band

Search snippets: `SEARCH_SNIPPET_NOT_PAGE_VERIFIED`  
Fetched pages: stronger directness + `FETCHED_PAGE_NOT_AUTOMATICALLY_TRUE`

---

## 6. Contextual scoring behavior

Same company page:

- `PRODUCT_FEATURE` → high authority / independence OK for own specs  
- `PRODUCT_QUALITY` → lower authority / independence; higher commercial-bias risk  

Community (Reddit):

- `CUSTOMER_PAIN` → useful firsthand  
- `POLICY` → weak official authority  

Freshness:

- `TREND`/`PRICING` penalize multi-year-old `publishedAt`  
- `GENERAL` background does not auto-discard age  

---

## 7. Heuristic basis enforcement

Every generated numeric component uses `basis: "HEURISTIC"`. Smoke asserts overall basis.

---

## 8. User-facing bands

`formatCredibilityAssessment` shows `Credibility: MEDIUM` (etc.), not `87.43%`.

---

## 9. Search vs page

| Evidence kind | Quality stance |
|---------------|----------------|
| SEARCH_RESULT | Snippet warning; weaker directness/completeness |
| PAGE_CONTENT | Stronger directness; still not automatically true |

---

## 10. Business research examples (encoded)

- Etsy/YouTube official docs → HIGH for POLICY/PRICING  
- Company site → strong features/pricing; weak independent quality  
- Seller forums → useful CUSTOMER_PAIN; weak POLICY  

---

## 11. Test results

| Script | Result |
|--------|--------|
| `smoke:eyes-stage5` | PASS |
| `audit:eyes-stage5` | **11P / 0Part / 0Gap** |

Critical tests 30–34 PASS.

---

## 12. Regression results

Eyes Stage 1–4 + Phase 2 smoke/audit: PASS (Stage 3 optional Brave PARTIAL unchanged).

---

## 13. Limitations

- Deterministic heuristics only — no LLM trust oracle  
- Small official-domain allowlist  
- No claim-level truth (Stage 6)  
- No conflict engine (Stage 12)  
- Topical relevance is token-overlap, not semantic  

---

## 14. Stage 6 readiness

Stage 5 DoD met. Ready for Michael review before claim extraction.

**STOP.**
