# Control Deck Live Acceptance — Stage 2.1 Report

## Verdict

```text
CONTROL DECK LIVE ACCEPTANCE STAGE 2.1:
PASS
```

YouTube is **LIVE_VERIFIED** end-to-end (real provider → Control Deck → analytics API → Rick bridge → MetricObservation → AnalyticsSnapshot → Analyst read).

## Status logic correction

`LIVE_VERIFIED` is granted only after:

- real credentials
- real provider response
- parsed + persisted LIVE source rows
- analytics API exposes `LIVE_PLATFORM_DATA`
- Rick bridge ingestion
- MetricObservation + AnalyticsSnapshot
- Analyst Worker read without OAuth secrets

Connector-only success is **LIVE_CONNECTED** / **CONNECTED** with detail `LIVE sync ok — pending Rick verification`.

## Platforms

| Platform | Status |
| -------- | ------ |
| YouTube | `LIVE_VERIFIED` |
| Meta | `NOT_CONFIGURED` |
| TikTok | `NOT_CONFIGURED` |
| Etsy | `NOT_CONFIGURED` |

## Evidence (non-sensitive)

- Provider endpoint class: `youtube/v3/channels`
- Records received (latest sync): 1
- LIVE content rows persisted: ≥1
- Analytics LIVE metrics: `views`, `followers_gained`
- Rick observations (LIVE upstream): 2
- AnalyticsSnapshots: 2
- Fixture contamination: NONE
- Platform writes / budgets / publish / spend: DISABLED

## Commands

```bash
npm run smoke:control-deck-live-acceptance-stage21
npm run audit:control-deck-live-acceptance-stage21
```

## STOP

No write-capable platform stages. Michael + ChatGPT review before Ad Intelligence.
