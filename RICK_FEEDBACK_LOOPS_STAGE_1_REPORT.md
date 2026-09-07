# RICK Feedback Loops — Stage 1 Report

**Status:** PASS (implementation + smoke/audit)  
**Date:** 2026-09-07  
**Scope:** Expected-vs-actual learning, confidence/status updates, kill/revisit recommendations, bounded re-research, decision history. **Not** money execution.

## Contracts implemented

| Contract | Location |
|----------|----------|
| `RickExpectation` (frozen, anti-hindsight) | `src/lib/rick-feedback/types.ts`, `persistence.ts` |
| `RickOutcome` (provenance, profit honesty) | `types.ts`, `persistence.ts` |
| Comparison engine | `compare.ts` |
| Confidence + promote/demote/kill/revisit | `confidence.ts`, `engine.ts` |
| Opportunity feedback profile | `types.ts` + profiles in store |
| Events + attention | `events.ts` |
| Bounded research/trend refresh | `refresh.ts` |
| Scout bridge | `scout-bridge.ts` (wired in `rick-scout/engine.ts`) |
| Control Deck read model | `read-model.ts` |
| Obsidian projection | `obsidian.ts` → `RICK/Feedback/` |
| Future `OutcomeIngestAdapter` | `adapters.ts` (stub only) |
| Tools | `feedback_expect`, `feedback_outcome`, `feedback_process`, `feedback_status`, `feedback_history` |

## Persistence

- Canonical store: `.hermes/memory/feedback/store.json`
- Events: `.hermes/memory/feedback/events.jsonl`
- Expectations marked `frozen: true`; core fields not rewritten after create
- Evaluations keyed by `eval:{expectationId}:{outcomeId}` for idempotency
- Outcome ingest supports `idempotencyKey`

## Comparison logic

Results: `EXCEEDED` | `MET` | `MISSED` | `INCONCLUSIVE` | `INCOMPARABLE` | `PENDING` | `MIXED_RESULTS`

- Numeric thresholds and ranges
- Qualitative comparison when no numeric criteria
- Incompatible metrics/units → `INCOMPARABLE` (no fake conversion)
- `LOW_SAMPLE_SIZE` → prefer `INCONCLUSIVE` over strong success/miss
- `EXECUTION_FAILURE` / `DATA_FAILURE` → inconclusive, **not** market failure
- Revenue vs profit: missing cost → `profit = UNKNOWN`

## Confidence updates

Bands only: `HIGH` | `MEDIUM` | `LOW` | `UNKNOWN`  
Changes: `CONFIDENCE_UP` | `CONFIDENCE_DOWN` | `NO_CHANGE` | `RESEARCH_REQUIRED`  
Belief history preserved (old → new, reason, outcome/evidence ids).

## Status transitions / actions

Recommendations (internal only):

- `PROMOTION_RECOMMENDED` / `DEMOTION_RECOMMENDED`
- `KILL_RECOMMENDED` (may mark scout memory `KILLED` internally — **no** live shutdown)
- `REVISIT_RECOMMENDED`
- `RESEARCH_REFRESH_RECOMMENDED` / `TREND_REFRESH_RECOMMENDED`
- `AWAITING_DATA`

Validation status: `UNVALIDATED` → `VALIDATING` / `PARTIALLY_VALIDATED` / `VALIDATED` / `FAILED_VALIDATION` / `INCONCLUSIVE`  
Research alone does not mark `VALIDATED`. **VALIDATED ≠ guaranteed revenue.**

## Kill / revisit

- Kill criteria on expectation + hard miss → `KILL_RECOMMENDED` + attention
- Kill reason persisted via decision history
- Revisit via explicit `revisitSignal` / new evidence path for Scout
- Dedupe: revisit existing opportunity identity (Scout memory), do not invent duplicates

## Scout / Trend / Research refresh

- Scout promotion gated by `shouldBlockScoutPromotion` (explainable failure history)
- Meaningful new evidence may override blind-promote block
- Trend RISING + weak validation: **both preserved** (no forced reconcile); may recommend trend refresh
- Refresh work tasks: cooldown 6h + max 2/day/opportunity

## Events & attention

Events suitable for Control Deck (no fake events).  
Attention for meaningful changes only (`KILL_RECOMMENDED`, validation fail, inconclusive, manual data).

## Security / autonomy boundaries

| Allowed (internal) | Not allowed |
|--------------------|-------------|
| Record outcomes, compare, update confidence/status | Spend money / change budgets |
| Recommend kill/revisit | Publish / launch ads |
| Bounded research refresh | Deploy production / delete live products |
| Attention + Obsidian notes | Marketplace APIs / unrestricted browser |

Tools registered in consequence registry as `LOCAL_REVERSIBLE_WRITE` / `READ_ONLY` with `PLAN` semantics.

## Commands

```bash
npm run smoke:feedback-stage1
npm run audit:feedback-stage1
```

## Known limitations

1. **Limited real-world outcome history** — Stage 1 uses synthetic/manual/system fixtures; no native marketplace analytics.
2. **No live ad / publish execution loop** — recommendations only.
3. **No autonomous business execution** — external shutdown never auto-runs.
4. Sample-size and qualitative rules are honest heuristics, not statistical inference.
5. Portfolio cross-opportunity generalization is prepared via lessons/scopes but not auto-applied broadly.

## Honest re-score (post Stage 1)

| Capability | Before | After | Notes |
|------------|-------:|------:|-------|
| Feedback Loops | 62 | **78** | Full loop implemented; still thin live data |
| Business Strategy | 78 | **80** | Can consume feedback briefs |
| Opportunity Discovery | 85 | **86** | Scout uses failure history |
| Automation | 32 | **34** | Internal feedback automation only |
| Research | 85 | **85** | Unchanged (refresh hooks only) |
| Autonomy (research/planning) | ~35 | **38** | Safe internal autonomy; money still 0 |

Do **not** force 90 — live business outcome volume is the main remaining gap.
