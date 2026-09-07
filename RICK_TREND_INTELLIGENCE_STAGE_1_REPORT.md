# RICK TREND INTELLIGENCE STAGE 1 REPORT

**Date:** 2026-09-07  
**STOP:** No YouTube/Etsy/Google Trends APIs · no extra search engines · no scheduler · no publishing · no payments · no autonomy increase · no auto-spend

---

## Outcome

```text
TREND INTELLIGENCE STAGE 1: PASS
```

Rick can distinguish **snapshot** (“what appears true now”) from **trend** (“how it appears to be changing over time”) using evidence-backed structures — without fabricating growth percentages from search-result counts or anecdotes.

---

## Pipeline delivered

```text
Question
→ Trend Research Plan (budget-capped historical + current queries)
→ ResearchRun (Eyes)
→ Signal Extraction → TrendObservation[]
→ Time Bucketing (day/week/month/quarter/year; no invented empties)
→ Source Independence / syndication dedupe
→ Channel Direction Analysis
→ Velocity (comparable numeric only) / Momentum
→ Confidence bands + Conflicts retained
→ Trend Classification + Readiness gate
→ Opportunity / Books / Video / Etsy / Software / Strategy consumers
→ Persistence + Obsidian projection (rebuildable)
```

## Module

`src/lib/rick-trend/` — standalone engine (not buried in Opportunity).

| File | Role |
|------|------|
| `types.ts` | TrendObservation, TrendProfile, windows, signals, readiness |
| `windows.ts` | Periods, bucketing, publication vs retrieval date |
| `independence.ts` | Independence keys + syndication dedupe |
| `observations.ts` | From ResearchRun; search-count ≠ trend metric |
| `analyze.ts` | Channels, direction, momentum, velocity, confidence, spikes |
| `gate.ts` | TREND_READY / WITH_WARNINGS / INSUFFICIENT; compareTrendRuns |
| `profile.ts` | buildTrendProfile + explanation text |
| `engine.ts` | runTrendAnalysis (maxQueries ≤ 12) |
| `persistence.ts` | `.hermes/memory/trends/` |
| `obsidian.ts` | `RICK/Research/Trends/` |
| `consumers.ts` | Lane wrappers + native-data honesty |

Tool: `trend_analyze` (lanes: general / books / video / etsy / software / strategy).

Scripts: `smoke:trend-stage1`, `audit:trend-stage1`.

---

## Hard rules enforced

| Rule | Behavior |
|------|----------|
| No fake % | Qualitative → no numeric growth rate |
| Search count ≠ trend | Explicit guard + limitation text |
| Retrieval ≠ event date | `resolveObservationDate` kinds |
| Incomparable metrics | Velocity only same name+unit |
| Anecdote ≠ market growth | Pain channel ≠ fabricated % |
| EVENT_SPIKE | Blocks durable RISING alone |
| FIXTURE labeled | Never shown as LIVE market |
| Validation | STRONG TREND ≠ VALIDATED BUSINESS |
| Native gaps | BookScan / YouTube / Etsy-native = UNAVAILABLE/UNKNOWN |

---

## Score re-audit (evidence-based)

| Capability | Before | After | Gap to 90 | Specific blocker |
| ---------- | -----: | ----: | --------: | ---------------- |
| Trend Analysis | 42 | **70** | 20 | No native longitudinal providers (Trends/BookScan/YT/Etsy analytics); web evidence still sparse for many niches |
| Research | 78 | **80** | 10 | Deeper multi-window live corpus + official-source depth |
| Opportunity Discovery | 76 | **78** | 12 | Trend fit informs ranking; still needs more live dimension coverage + validation experiments |
| Business Strategy | 72 | **75** | 15 | Trend brief present; investigate/wait still advisory — validation required |
| Books Market Research | 68 | **71** | 19 | BookScan / retailer ranks unavailable; general-web genre signals only |
| Video Market Research | 65 | **68** | 22 | YouTube-native analytics unavailable |
| Etsy Market Research | 52 | **56** | 34 | Etsy-native sales/search metrics UNKNOWN |

**BIGGEST REMAINING TREND GAP:** Lack of **native time-series / marketplace analytics providers** (Google Trends–class indexes, BookScan, YouTube Analytics, Etsy metrics). Stage 1 correctly refuses to invent those from Brave result counts.

Network/Host cybersecurity **90** and Action Safety **95** unchanged (not re-scored).

---

## Verification

```text
npm run smoke:trend-stage1   → PASS
npm run audit:trend-stage1   → PASS (with this report present)
```

Regressions run separately: security, autonomy, Eyes, Opportunity, Brave live (when key present).

---

## STOP condition

Stage 1 complete. **Do not** proceed to Trend Stage 2 or add platform APIs / scheduler / publish / payments / autonomy without Michael + ChatGPT review.
