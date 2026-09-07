# Rick Eyes × Opportunity Integration Stage 1 Report

**Status:** PASS  
**Date:** 2026-09-07  
**Stop condition:** Integration Stage 1 complete — **STOP** for Michael review.

---

## 1. Existing opportunity architecture audit

### Findings (pre-change)

| Topic | Finding |
|-------|---------|
| Idea origin | Phase 9 `buildScan` emits 4 template candidates from seed question (`rick-opportunity/workflow.ts`) |
| Score calculation | Phase 9 `buildScore` hardcoded constants (demand 7, competition 7.5, …); Phase 2 `scoreOpportunity` HEURISTIC from keyword signals |
| Fixture-based | Entire Phase 9 engine fixture; Phase 2 defaults to fixture mode |
| Hardcoded | Phase 9 OppScores constants; Phase 2 DIMS defaults |
| Fake precision | `/10` LTS display without basis; mitigated by HEURISTIC labels post-integration |
| Research called? | **No** — `rick-opportunity` did not import `rick-research` before this stage |
| ResearchRun attach point | Best: post-challenge / via new `oppLinkResearch` (implemented) |
| Recommendations | Phase 9 rank/dashboard + Phase 2 `makeRecommendation` — previously disconnected |
| autonomyGate | **RESOLVED / BLOCKING** — see `RICK_AUTONOMY_ENFORCEMENT_REPORT.md` |
| Secrets | Opportunity JSON low risk; research path still uses `scrubResearchRunSecrets` |

Phase 9 and Phase 2 were parallel systems with no shared ResearchRun link.

---

## 2. Files changed

### New
- `src/lib/rick-research/research-opportunity-bridge.ts`
- `src/lib/rick-research/opportunity-scoring-eyes.ts`
- `src/lib/rick-opportunity/assessment.ts`
- `src/lib/rick-opportunity/validation.ts`
- `src/lib/rick-opportunity/format-assessment.ts`
- `src/lib/rick-opportunity/capability-awareness.ts`
- `scripts/rick-eyes-opportunity-integration-smoke.ts`
- `scripts/rick-eyes-opportunity-integration-audit.ts`
- Reports

### Updated
- `rick-opportunity/types.ts` — research status, links, dimensions, validation brief
- `workflow.ts` / `pipeline.ts` — HEURISTIC labels; `oppLinkResearch`; research-aware rank
- Eyes stage 7–13 audits — allow post-Stage-13 opportunity bridge
- ACTIVE-PHASE / CONTINUE / README / vault tracker

---

## 3–5. ResearchRun linkage, status model, gate enforcement

- `OpportunityResearchLink` stores `researchRunId` only (no duplicated research state)
- Statuses: `IDEA_ONLY` → … → `VALIDATION_REQUIRED` (not GUARANTEED / PROVEN_WINNER)
- `mayEvidenceBackedRank`: only `READY` / `READY_WITH_WARNINGS` permit evidence ranking
- Sort policy: research readiness **before** heuristic LTS (IDEA_ONLY cannot beat research-ready)

---

## 6–8. Legacy scores, dimensions, traceability

- Fixture `opp_score` now labels **Preliminary heuristic — not market validated**
- Dimensions: DEMAND, COMPETITION, CUSTOMER_PAIN, PRICING, WTP, AUTOMATION, PLATFORM, POLICY, STARTUP_COST, …
- Unsupported → `UNKNOWN` (no fabricated Demand: 82)
- Supported dims retain `evidenceIds` / `claimIds`

---

## 9–15. Domain handling

| Area | Behavior |
|------|----------|
| Demand | Evidence or UNKNOWN; native Etsy metrics called out unavailable |
| Competition | Observed competitors = activity signal, not auto-bad |
| Customer pain | Community/forum preferred; no population overclaim |
| Pricing | Respects Stage 12 HIGH unresolved conflicts |
| Automation | Reflects missing Etsy publish / YouTube native |
| Platform dependency | HIGH for etsy/video lanes |
| Unknowns | Explicit list; WTP ≠ pain |

---

## 16–20. Scores, validation, ranking, fixture/live

- Score basis: `HEURISTIC` \| `RESEARCH_EVIDENCE` \| `EXPERIMENT_DATA`
- Attractiveness coarse 1–5 when gate allows — not success %
- Validation brief mandatory kill criteria + cheapest-test-first
- Fixture-only live runs forced to gaps (cannot elevate ranking)
- No revenue forecasts / `$N/month expected`

---

## 21–22. Autonomy & secrets

| Item | Status |
|------|--------|
| autonomyGate in runAgent | **RESOLVED / BLOCKING** — `executeToolWithPolicy` |
| Secret scrub on ResearchRun | Present |
| Opportunity store secrets | Still text-only; bridge references run IDs |

---

## 23–24. Tests / regressions

`smoke:eyes-opportunity` + `audit:eyes-opportunity` PASS.  
Eyes Stages 1–13 + Opportunity Integration + Phase 2 + Phase 9: **PASS**.

---

## 25. Limitations

- Does not auto-run full Eyes deep research on every brainstormed idea
- Does not add marketplace APIs
- autonomyGate enforcement resolved separately — see `RICK_AUTONOMY_ENFORCEMENT_REPORT.md`
- Attractiveness is coarse heuristic-over-evidence, not finance model
- Obsidian opportunity notes remain thin derived projections

---

## 26. Next integration recommendation

1. Optional: wire `opp_experiment` to propose Eyes plan+execute for top candidates (bounded)
2. Review autonomy enforcement before platform publishing / spend integrations
3. Only then consider marketplace-native adapters

---

## MUST NOT CLAIM

Not market-validated winners. Not revenue predictions. Not auto-spend/publish. Not Etsy/YouTube native metrics.

**Provided:** Evidence-gated opportunity analysis with validation briefs.

---

## STOP

Michael reviews before the next integration.
