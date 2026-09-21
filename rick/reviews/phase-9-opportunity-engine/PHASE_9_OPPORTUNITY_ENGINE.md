# Phase 9 — Opportunity Engine

**Authorization:** `APPROVE_PHASE_9_OPPORTUNITY_ENGINE`  
**Base:** `09a9580` (Control Center Stage E merge)  
**PR branch:** `cursor/phase-9-opportunity-engine-d930`

## Historical naming

Repo canon already had **Phase 9 Opportunity Engine** scaffolding (`src/lib/rick-opportunity/*`, Eyes bridge, Scout memory, `smoke:phase9`). This run **extends** that engine — it does **not** create a second Opportunity Engine.

Legacy labels (Stage 9 / Passive-Income Integration / Budget-aware planning) map to the same opportunity lane; this authorization uses `PHASE_9_OPPORTUNITY_ENGINE`.

## What shipped

| Area | Change |
| --- | --- |
| Research source registry | `phase9-hardening.ts` + CC `buildResearchSourceRegistry` |
| Evidence classification | LIVE / HEURISTIC / FIXTURE labeled; fixtures never presented as live |
| Dedup | Exact duplicate seed+lane suppressed; rejected not re-promoted without new evidence |
| Explainable ranking | `explainRanking` / CC detail score components |
| Scan receipts | `.hermes/memory/rick-opportunity-scans.json` + HEURISTIC_ONLY label |
| Validation / experiment | Existing briefs + CC prepare-only; no authority bypass |
| Control Center | `/opportunities`, detail, Home card, chat answers, task conversion |
| Walls | No spend/publish/BOG/Decision D/Multi-Agent/Night Shift |

## Live research

`LIVE_RESEARCH_STATUS = UNAVAILABLE` when Brave credentials absent — engine still works with Control Center data + labeled heuristics.

## Tests

- Control Center npm test (includes `phase9-opportunity.test.js`)
- Stage 1/2/3 smokes
- `security:regression`
- `smoke:phase9` (existing fixture pipeline)

## Human merge

`HUMAN_MERGE_REQUIRED = YES` · Do not auto-merge.
