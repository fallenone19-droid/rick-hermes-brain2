# Rick Analytics Engine Stage 1 — Report

**Status:** PASS  
**Updated:** 2026-09-07  
**Module:** `src/lib/rick-analytics/`

## Purpose

Canonical analytics brain: ingest → provenance → normalize → derive → snapshot → Feedback/Trend/Control Deck — without confusing live data, manual input, estimates, and unknowns.

**No native marketplace APIs** (Etsy/TikTok/YouTube/KDP) in this stage.

## Metric contracts

- `MetricObservation` — value `number | null` (null = UNKNOWN ≠ 0)
- Mandatory `source` / `quality` / `limitations`
- Corrections via SUPERSEDED history
- Idempotency keys prevent double-count

## Metric catalog

Single registry: financial, sales, creator, merch, software/SaaS, ads. KPI bundles: `CREATOR_KPIS`, `MERCH_KPIS`, `SAAS_KPIS`, `AD_KPIS`, `BOOK_KPIS`, `FINANCIAL_KPIS`. Platform prep maps only (no APIs).

## Honesty rules

| Rule | Behavior |
|------|----------|
| Revenue ≠ profit | `profit = UNKNOWN` until all cost inputs known |
| Contribution profit | Direct costs only; labeled NOT net profit |
| ROAS | Requires `attributed_revenue`; store revenue alone → `ATTRIBUTION_UNAVAILABLE` |
| Zero denominator | `PERCENT_CHANGE_UNDEFINED` / no fake % |
| Currency mix | `CURRENCY_CONVERSION_REQUIRED` (no live FX) |
| Manual vs live | Never silently upgrade MANUAL_INPUT → LIVE |

## Integrations

- **Feedback:** `emitAnalyticsOutcome` → existing `ingestOutcome` / `processFeedback`
- **Trend:** `getInternalMetricSeries` labeled `INTERNAL_BUSINESS_TREND` (≠ market trend)
- **Workers:** Analyst may `analytics_status` / `analytics_snapshot`; denied `analytics_record`
- **Control Deck:** `analytics_*` tools + dashboard read model

## Commands

```bash
npm run smoke:analytics-stage1
npm run audit:analytics-stage1
```

## Honest re-score

| Capability | Before | After | Gap to 90 |
| ---------- | -----: | ----: | --------: |
| Analytics | 22 | **52** | 38 |
| Feedback Loops | 83 | **85** | 5 |
| Business Strategy | 81 | **84** | 6 |
| Automation | 74 | **76** | 14 |
| Autonomy | 65 | **66** | 24 |
| Opportunity Discovery | 86 | **86** | 4 |

Analytics rises as a real system capability; native BI remains constrained until platform connectors exist.

## Biggest remaining analytics gap

No native Etsy / TikTok / YouTube / KDP live metrics, thin real business history, and no content→purchase attribution graph yet.

## STOP

Do **not** add marketplace APIs, payments, autonomous spend/publish, production deploy, or external account automation.

Michael + ChatGPT review before the next stage.
