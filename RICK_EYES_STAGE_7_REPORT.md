# Rick Eyes Stage 7 Report — Multi-Source Evidence-Backed Synthesis

**Status:** PASS  
**Date:** 2026-09-07  
**Stop condition:** Stage 7 complete — **do not start Stage 8** until Michael orders it.

---

## 1. Files changed

### New
- `src/lib/rick-research/synthesis/synthesize.ts` — deterministic synthesizer
- `src/lib/rick-research/synthesis/support.ts` — anti-hallucination / support validation
- `src/lib/rick-research/synthesis/format.ts` — user-facing display (no truth %)
- `src/lib/rick-research/synthesis/index.ts`
- `scripts/rick-eyes-stage7-smoke.ts`
- `scripts/rick-eyes-stage7-capability-audit.ts`
- `RICK_EYES_STAGE_7_REPORT.md` / `RICK_EYES_STAGE_7_AUDIT.md`

### Updated
- `src/lib/rick-research/types.ts` — `ResearchSynthesis`, `SynthesizedStatement`, `SynthesisStatus`, run `syntheses`
- `src/lib/rick-research/normalize.ts` — `normalizeResearchSynthesis` / `normalizeSynthesizedStatement`
- `src/lib/rick-research/ids.ts` — `synth` / `stmt` prefixes
- `src/lib/rick-research/pipeline.ts` — Stage 7 after claims; claims/evidence immutability checks
- `src/lib/rick-research/index.ts` — exports
- `package.json` — `smoke:eyes-stage7` / `audit:eyes-stage7`
- `scripts/rick-eyes-stage6-capability-audit.ts` — stop-check now Stage 8 planner
- `rick/ACTIVE-PHASE.md`, `CONTINUE.md`, `README.md`, `vault/RICK/Core/ACTIVE-PHASE.md`

---

## 2. Synthesis data contract

`ResearchSynthesis`: id (`synth_*`), runId, query/purpose, statements[], sourceClaimIds, sourceEvidenceIds, supportDataKinds[], warnings, unknowns, status (`SUPPORTED|LIMITED|UNRESOLVED|INSUFFICIENT_EVIDENCE`), method.

`SynthesizedStatement`: kind (`SUMMARY|SUPPORTED_INFERENCE|REPORTED_PATTERN|UNRESOLVED_DIFFERENCE|UNKNOWN`), claimIds, evidenceIds, sourceCount / distinctEvidenceCount / distinctSourceCount / distinctPublisherCount, status, warnings.

No `isTrue`, `truthProbability`, or `factScore`.

---

## 3. Claim → synthesis provenance

```text
SynthesizedStatement → claimIds → evidenceIds → source URL / assessments
```

Non-UNKNOWN statements require non-empty claimIds and evidenceIds.

---

## 4. Summary vs inference

- **SUMMARY / REPORTED_PATTERN** — faithful combination of reported claims.
- **SUPPORTED_INFERENCE** — Rick interpretation (`metadata.inferenceKind: inferred`), also mirrored as `ResearchInterpretation` (`INFERENCE`) on the run — never stored as `reported`.

---

## 5. Grouping behavior

Deterministic grouping by category + numbers / pain themes. Identical pricing claims across sources become REPORTED_PATTERN. Differing fee figures → UNRESOLVED_DIFFERENCE (no average, no winner).

---

## 6. Source-count logic

- Search snippet + fetched page of the **same URL** → **1** underlying source (`provenanceKey`).
- Distinct document URLs under one publisher → distinctSourceCount vs distinctPublisherCount separated.
- Claim count ≠ source count.

---

## 7. Data-kind handling

`supportDataKinds` retained on synthesis. Live mode blocks fixture-backed claims (`FIXTURE_CONTAMINATION_BLOCKED`).

---

## 8. Credibility / quality integration

Stage 5 assessments inform warnings (search-snippet-only, mixed credibility, official vs community for POLICY). Never averaged into truth probability.

---

## 9. Numeric handling

Numbers must appear in supporting claims. Invented midpoints (`$12B` from `$10B`/`$14B`) rejected. Comparable FORECAST year ranges allowed as SUMMARY with FORECAST warning — not current size.

---

## 10. Uncertainty / negation

Negation flips and uncertainty→certainty (`will reach` from `may reach`) rejected by validator. Temporal `as of …` preserved when present on claims.

---

## 11. Insufficient evidence

Quantitative questions with only anecdotes → `INSUFFICIENT_EVIDENCE` / UNKNOWN statement. Valid successful outcome.

---

## 12. Unresolved difference

Fee 10% vs 12% → `UNRESOLVED_DIFFERENCE` with both figures. Status UNRESOLVED. No winner.

---

## 13. Anti-hallucination

`statementSupportedByClaims` / `validateSynthesizedStatement` reject unknown IDs, empty support, invented numbers, HIPAA-style novel compliance claims, forbidden truth language, community overgeneralization.

---

## 14. User-facing formatting

`formatResearchSynthesis` shows findings, support counts, warnings, evidence-quality band label, and **Truth status: Not independently resolved**. No fake %.

---

## 15–16. Tests / regressions

```bash
npm run smoke:eyes-stage7   # PASS
npm run audit:eyes-stage7   # PASS (12 PASS / 0 GAP)
```

Eyes Stages 1–7 smoke+audit and Phase 2 smoke+audit: **PASS**. Stage 7 TypeScript paths clean.

---

## 17. Limitations

- Deterministic heuristics — not full semantic synthesis.
- Model-assisted `ResearchSynthesizer` interface exists; no live LLM wired.
- Theme clustering for pain is token-frequency based.
- Stage 12 full conflict engine not implemented (by design).

---

## 18. Stage 8 readiness

Claims + cautious multi-source synthesis are available for a query planner. **Not implemented:** Stage 8 query planning, Stage 12 conflict resolution, truth/consensus scoring, opportunity ranking changes.

---

## STOP

**Do not start Stage 8 until Michael reviews Stage 7.**
