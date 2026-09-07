# Rick Eyes Stage 8 Report — Query Planning & Research Decomposition

**Status:** PASS  
**Date:** 2026-09-07  
**Stop condition:** Stage 8 complete — **do not start Stage 9** until Michael orders it.

---

## 1. Files changed

### New
- `src/lib/rick-research/planning/plan.ts` — deterministic planner + goal normalization
- `src/lib/rick-research/planning/validate.ts` — budgets, circular deps, ordering
- `src/lib/rick-research/planning/format.ts` — user-visible plan formatter
- `src/lib/rick-research/planning/execute.ts` — bounded executor over Stages 2–7
- `src/lib/rick-research/planning/index.ts`
- `scripts/rick-eyes-stage8-smoke.ts`
- `scripts/rick-eyes-stage8-capability-audit.ts`
- `RICK_EYES_STAGE_8_REPORT.md` / `RICK_EYES_STAGE_8_AUDIT.md`

### Updated
- `types.ts` — `ResearchPlan`, subquestions, queries, coverage, budgets; `ResearchRun.researchPlan`
- `ids.ts` — `plan` / `subq` / `query` / `req` / `assume` / `constraint`
- `pipeline.ts` — `planFirst`, attach plan, record planned queries
- `index.ts` — Stage 8 exports
- `package.json` — `smoke:eyes-stage8` / `audit:eyes-stage8`
- Stage 7 audit stop-check → Stage 9
- `rick/ACTIVE-PHASE.md`, `CONTINUE.md`, `README.md`, vault tracker

---

## 2. Plan contract

`ResearchPlan`: goal, normalizedGoal, purpose (`ResearchPurpose` = Stage 5 `CredibilityPurpose`), status (`READY|PARTIAL|BLOCKED|INSUFFICIENT_CAPABILITY`), subquestions, plannedQueries, evidenceRequirements, capabilityBindings, stopCriteria, budget, constraints, assumptions, criticalUnknowns, stages (DISCOVERY→SCREENING→DEEP_DIVE).

---

## 3. Subquestion model

Priority, purpose, capabilities, preferred source classes, optional dependencies, PLANNED/READY/BLOCKED. Intent text is **not** the search string.

---

## 4. Query-generation architecture

`PlannedSearchQuery` is separate from `ResearchSubquestion.question`. Official `site:` queries for policy/fees; community queries for pain; budget + dedupe enforced.

---

## 5–7. Purpose / evidence / source-seeking

Deterministic templates for Etsy, YouTube, SaaS/passive-AI, books, POLICY, PRICING, TREND, CUSTOMER_PAIN. Evidence requirements encode primary-official for POLICY/PRICING, community for pain, recency for TREND.

---

## 8–9. Capability availability & fallback

Router introspection per desired capability. `ETSY_RESEARCH` / `YOUTUBE_RESEARCH` / etc. stay **UNAVAILABLE** with explicit `executionCapability: GENERAL_WEB_SEARCH` + fallback reason. Never silently labeled AVAILABLE.

---

## 10–11. Budget & dependencies

Defaults: maxSubquestions 10, maxQueries 24, maxPages 24. Enforced at plan time. Circular deps → `INVALID_RESEARCH_PLAN`. Ordered by priority + dependencies.

---

## 12–13. Unknowns / assumptions / stop criteria

Critical unknowns (e.g. true profit margins not publicly measurable). Income guarantees normalized. Stop criteria allow insufficient evidence.

---

## 14. Plan execution integration

`executeResearchPlan` / `planAndExecuteResearch` / `runResearch({ planFirst: true })`. Bounded single primary run via Stages 2–7; planned queries recorded; per-subquestion coverage + optional Stage 7 syntheses. Original plan frozen on the run.

---

## 15. User-visible formatting

`formatResearchPlan` shows goal, questions, evidence targets, available/unavailable caps, fallbacks, unknowns, and explicitly states the plan does not pick a winner.

---

## 16–17. Tests / regressions

```bash
npm run smoke:eyes-stage8   # PASS
npm run audit:eyes-stage8   # PASS (13 PASS / 0 GAP)
```

Eyes Stages 1–8 + Phase 2: **PASS**. Stage 8 TypeScript paths clean.

---

## 18. Limitations

- Deterministic templates — not full LLM planning (interface ready).
- Executor does not fan out every planned query live (budget-gated; primary run + recorded queries).
- No Stage 9 persistence / Stage 10 Obsidian / Stage 12 conflict.

---

## 19. Stage 9 readiness

Plans are attachable to runs. **Not implemented:** persistent ResearchRun history.

---

## STOP

**Do not start Stage 9 until Michael reviews Stage 8.**
