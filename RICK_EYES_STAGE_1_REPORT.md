# RICK EYES — STAGE 1 REPORT

**Plan:** Rick Needs Eyes — Live Research Engine  
**Stage:** 1 — Research Data Contract  
**Date:** 2026-09-07  
**Status:** **PASS** — stopped for Michael review before Stage 2

---

## 1. Files changed

| File | Change |
|------|--------|
| `src/lib/rick-research/types.ts` | Extended with Eyes Stage 1 contract types |
| `src/lib/rick-research/normalize.ts` | **New** — validation + normalization helpers |
| `src/lib/rick-research/ids.ts` | **New** — `newResearchId` / `nowIso` |
| `src/lib/rick-research/score.ts` | Attach `basis: HEURISTIC` + `normalized` / `longTermScoreBasis` (formula unchanged) |
| `src/lib/rick-research/collect.ts` | Tag docs `dataKind` FIXTURE / ESTIMATE / LIVE |
| `src/lib/rick-research/recommend.ts` | Surface HEURISTIC basis on long-term score lines |
| `src/lib/rick-research/pipeline.ts` | Populate run status, evidence, interpretations, unknowns, timestamps |
| `src/lib/rick-research/index.ts` | Export contract types + normalize helpers |
| `scripts/rick-eyes-stage1-smoke.ts` | **New** — 15 contract tests + demo examples |
| `package.json` | `smoke:eyes-stage1` script |
| `rick/ACTIVE-PHASE.md` / `CONTINUE.md` | Stage 1 stop trackers |
| `RICK_EYES_STAGE_1_REPORT.md` | This report |

**Not changed (by design):** source registry capabilities, live search adapters, fetch providers, opportunity/etsy wiring, Stage 2+.

---

## 2. Types added

- `ResearchDataKind` — LIVE | CACHED | FIXTURE | HEURISTIC | ESTIMATE | REPORTED_CLAIM | INFERENCE | UNKNOWN
- `ResearchMode` — live | mixed | fixture (run-level only)
- `ResearchSourceType` — web | api | marketplace | social | news | database | user | internal | unknown
- `ResearchRunStatus` — planned | running | completed | partial | failed
- `EvidenceScore` — `{ value: 0–1, basis: ResearchDataKind, explanation? }`
- `ResearchEvidence`
- `ResearchClaim`
- `ResearchInterpretation` (`dataKind: "INFERENCE"` only)
- `ResearchUnknown`
- `ResearchConflict` (contract only — no auto engine)

---

## 3. Types modified

| Type | Modification |
|------|----------------|
| `CollectedDoc` | Optional `dataKind` |
| `ExtractedSignal` | Optional `dataKind` |
| `ResearchSource` | Optional `sourceType` |
| `DimensionScore` | Required `basis` + `normalized: EvidenceScore` |
| `OpportunityCard` | Required `longTermScoreBasis: EvidenceScore` |
| `ResearchRun` | Status, timestamps, queries, evidence[], interpretations[], conflicts[], unknowns[], warnings[] — **keeps** docs/signals/card |

`mode` on runs is now typed as `ResearchMode` (same string union as before).

---

## 4. Compatibility decisions

1. **Extend, don’t fork** — `CollectedDoc` remains; convert via `normalizeResearchEvidence()`.
2. **Legacy 0–10 scores kept** on the opportunity card for Phase 2 shape; Eyes adds parallel `EvidenceScore` (0–1) with `basis`.
3. **Scoring formula not rewritten** — only provenance fields attached (`HEURISTIC`).
4. **Book/Video** still call `runResearch`; they pick up new card fields automatically.
5. **IDs** follow Rick convention: `rr_…`, `evidence_…`, `claim_…`, `unknown_…`, `conflict_…`, `interp_…`.

---

## 5. New validation rules

| Rule | Behavior |
|------|----------|
| `normalizeEvidenceScore` | Rejects value &lt; 0 or &gt; 1 |
| `assertFixtureDataKind` | Fixture source **cannot** be LIVE/CACHED; must be FIXTURE |
| `normalizeResearchEvidence` | Enforces fixture safety; LIVE requires retrievedAt, sourceName, sourceType, query, and url **or** API metadata |
| `normalizeResearchClaim` | Requires ≥1 evidenceId; never detaches |
| `normalizeResearchInterpretation` | Always `dataKind: INFERENCE`; requires evidenceIds |
| `normalizeDataKind` / mode / status / sourceType | Reject unknown enums — **no silent UNKNOWN→LIVE** |

---

## 6. Tests added

`npm run smoke:eyes-stage1` → `scripts/rick-eyes-stage1-smoke.ts`

Tests 1–15 as specified (LIVE accept, FIXTURE label, fixture≠LIVE, UNKNOWN, HEURISTIC basis, score bounds, claims, inference, raw vs interpretation, statuses, conflicts, unknowns, phase2 path, book/video consumers).

---

## 7. Test results (Stage 1)

```text
=== Rick Eyes Stage 1 smoke PASS ===
(all 15 tests + DoD separation checks)
```

### Required demonstrations (from actual code)

**A — FIXTURE**
```text
Evidence evidence_…
DataKind: FIXTURE
```

**B — LIVE-compatible (constructed, not fetched live)**
```text
Evidence evidence_…
DataKind: LIVE
retrievedAt: 2026-09-07T…Z
source: Example News
```

**C — HEURISTIC**
```text
Demand score: 0.72
Basis: HEURISTIC
```

**D — UNKNOWN**
```text
Average monthly revenue?
UNKNOWN
Reason: No reliable evidence available.
```

**E — INFERENCE**
```text
Interpretation: Competition appears high.
Kind: INFERENCE
Supported by: evidence_…
```

### Definition of Done (five facts remain separate)

| Fact | Representation |
|------|----------------|
| Live source reported demand increased | `ResearchEvidence` LIVE + `ResearchClaim` kind=reported |
| Exact market size unknown | `ResearchUnknown` |
| Opportunity may be promising | `ResearchInterpretation` INFERENCE |
| Opportunity score is heuristic | `EvidenceScore.basis = HEURISTIC` / dimension `basis` |

---

## 8. Existing tests rerun

| Command | Result |
|---------|--------|
| `npm run smoke:eyes-stage1` | **PASS** |
| `npm run smoke:phase2` | **PASS** |
| `npm run audit:phase2` | **26 PASS / 1 PARTIAL / 0 GAP** (live adapters still PARTIAL — expected pre-Stage 3) |
| Book/video via Stage 1 Test 15 | **PASS** |
| `npx tsc --noEmit` | Pre-existing errors in unrelated phase audit scripts; **no `rick-research` / books / video errors** |
| `npm run smoke:phase3` / `phase4` | Fail early on **pre-existing STRAY copy** expecting “Phase 6” wording — **not caused by Stage 1 types** |
| `npm run smoke:foundation` | Not fully green due to same pre-existing STRAY assertion drift |

---

## 9. Known limitations

- No live multi-source search yet (Stage 3+)
- Source registry still static Phase 2 list (Stage 2)
- Conflict type exists; **no detection engine** (Stage 12)
- Freshness scoring fields exist on evidence; no auto-stale policy yet (Stage 11)
- Etsy / Opportunity / Coding still use parallel fixture stubs
- Reported claims from pipeline are keyword-derived heuristics tagged `REPORTED_CLAIM` confidence — not LLM extraction (Stage 6)

---

## 10. Stage 2 readiness

Stage 1 contract is in place. Stage 2 may:

- Build capability-based source registry on top of `ResearchSource` + `ResearchSourceType`
- Route by capability without hard-coding vendors
- Emit LIVE evidence through `normalizeResearchEvidence` / `assertLiveEvidenceRequirements`

**Do not start Stage 2 until Michael orders it.**

---

## Stop

Stage 1 complete. Awaiting review.
