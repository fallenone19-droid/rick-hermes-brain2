# Rick Eyes Stage 6 Report — Claim Extraction & Evidence Linking

**Status:** PASS  
**Date:** 2026-09-07  
**Stop condition:** Stage 6 complete — **do not start Stage 7** until Michael orders it.

---

## 1. Files changed

### New
- `src/lib/rick-research/claims/extract.ts` — deterministic extractor + list orchestrator
- `src/lib/rick-research/claims/support.ts` — support / anti-hallucination validator
- `src/lib/rick-research/claims/format.ts` — user-facing claim display (never TRUE)
- `src/lib/rick-research/claims/index.ts` — public Stage 6 API
- `scripts/rick-eyes-stage6-smoke.ts`
- `scripts/rick-eyes-stage6-capability-audit.ts`
- `RICK_EYES_STAGE_6_REPORT.md` / `RICK_EYES_STAGE_6_AUDIT.md`

### Updated
- `src/lib/rick-research/types.ts` — `ResearchClaim` extensions, categories, extraction result, run fields
- `src/lib/rick-research/normalize.ts` — empty `evidenceIds` forbidden; truth locked to `NOT_EVALUATED`
- `src/lib/rick-research/pipeline.ts` — extract claims beside evidence; do not mutate raw evidence
- `src/lib/rick-research/index.ts` — Stage 6 exports
- `package.json` — `smoke:eyes-stage6` / `audit:eyes-stage6`
- `rick/ACTIVE-PHASE.md`, `CONTINUE.md`, `README.md`

---

## 2. Claim data model

Extended Stage 1 `ResearchClaim` (no second competing model):

| Field | Role |
|-------|------|
| `id` | `claim_*` via existing ID system |
| `runId` | run association |
| `text` | normalized reported assertion |
| `kind` | `reported` (Stage 6 primary) \| `inferred` |
| `evidenceIds` | **never empty** for extracted claims |
| `extractionConfidence` | fidelity to source text (HEURISTIC) — **not truth** |
| `confidence` | deprecated alias of extraction confidence (Stage 1 compat) |
| `category` | lightweight `ClaimCategory` |
| `subject` | optional entity |
| `sourceText` | concise supporting excerpt |
| `truthStatus` | **only** `NOT_EVALUATED` at Stage 6 |
| `relevanceToQuery` | optional HEURISTIC overlap |

`ResearchRun` stores `extractedClaims` and `claimExtractionResults` separately from evidence and Stage 5 assessments.

---

## 3. Extraction architecture

```text
evidence (immutable)
  → claim extractor (deterministic baseline)
  → support validator
  → ResearchClaim[] + ClaimExtractionResult
```

- Prefer `PAGE_CONTENT` over `SEARCH_RESULT` for the same URL (snippets skipped when page exists).
- Bounded: default 15 / hard max 50 claims per evidence item.
- `ClaimExtractor` interface ready for optional model-assisted backends; Stage 6 ships deterministic only.
- No Claude/OpenAI/Ollama coupling.

---

## 4. Reported vs inferred

Stage 6 extracts **`reported`** claims only — what the source asserts.

Does **not** produce inferred conclusions (e.g. “too expensive for beginners”).  
`kind: inferred` remains available for later stages.

---

## 5. Extraction confidence semantics

`extractionConfidence` = how confidently the claim text reflects the source passage.

It is **not**:
- objective truth
- corroboration strength
- consensus

`truthStatus` remains `NOT_EVALUATED`. Formatter never prints `TRUE`.

---

## 6. Claim categories

`FACT | NUMBER | PRICE | DATE | POLICY | FEATURE | TREND | MARKET | OPINION | CUSTOMER_PAIN | COMPARISON | FORECAST | UNKNOWN`

Heuristic, lightweight — for later synthesis routing, not an ontology engine.

---

## 7. Source excerpt / provenance

Each claim keeps:
- `evidenceIds` → evidence → Stage 5 credibility/quality assessments (by reference)
- `sourceText` — short supporting passage (not the whole page)
- evidence URL / title / source name via evidence lookup in the formatter

Raw `rawEvidence` / excerpt / URL / metadata are **not mutated**.

---

## 8. Quantitative handling

Numbers, currencies, billing periods (`$49/month`), percentages (`20%`), and dates (`October 1, 2026`) are preserved in claim text. No “significantly increased” compression.

---

## 9. Negation / uncertainty / temporal

Preserved: `does not`, `may`, `could`, `might`, `projected`, `currently`, `effective`, `as of`, year markers.

Forecasts attributed / kept uncertain — not rewritten as bare `will`.

Community first-person scoped to “One user reports…” — not universalized.

---

## 10. Search vs page

- Snippet-only claims carry `SEARCH_SNIPPET_NOT_PAGE_VERIFIED` + weaker extraction confidence.
- When page evidence exists for the same URL, snippet extraction is skipped.

---

## 11–12. Support validation / anti-hallucination

`claimSupportedByEvidence` requires:
- supporting excerpt grounded in evidence text
- claim numbers present in evidence
- content-token overlap for longer claims
- conservative negation-flip rejection

Unsupported hallucinated claims are **rejected**.

---

## 13. User-facing formatting

`formatResearchClaim` / `formatClaimsReport` show type, source, excerpt, optional Stage 5 bands, extraction fidelity, and **Truth status: NOT_EVALUATED**.

---

## 14. Test results

```bash
npm run smoke:eyes-stage6   # PASS
npm run audit:eyes-stage6   # PASS (13 PASS / 0 GAP)
```

Criticals covered: hallucination reject, negation, uncertainty, community non-generalization, snippet warning, page preference, cross-source separation, no TRUE.

---

## 15. Regression results

```text
smoke/audit eyes-stage1 … stage6  PASS
smoke:phase2 / audit:phase2       PASS
```

TypeScript: no new errors under `src/lib/rick-research` or Stage 6 scripts. Pre-existing phase3–15 audit script TS issues remain in `KNOWN_PREEXISTING_TEST_FAILURES.md` scope (unchanged by Stage 6).

---

## 16. Known limitations

- Deterministic sentence/compound heuristics — not full NLP; long unstructured pages under-extract.
- Model-assisted extractor interface exists but is not wired to a live LLM.
- Near-duplicate dedupe is conservative (same-evidence numeric/surface); no Stage 12 semantic merge.
- Subject extraction is best-effort / often omitted.
- Character offsets not stored (excerpts only).

---

## 17. Stage 7 readiness

Stage 6 delivers reported claims linked to evidence with provenance and explicit non-truth status.

**Ready for Michael to order Stage 7** (multi-source synthesis). **Not implemented:** conflict detection, corroboration, consensus, truth scoring, opportunity ranking changes.

---

## STOP

**Do not start Stage 7 until Michael reviews Stage 6.**
