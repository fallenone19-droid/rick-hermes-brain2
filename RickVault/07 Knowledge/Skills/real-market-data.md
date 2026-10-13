---
title: Real market data — YouTube, Etsy, Trends
type: knowledge
project: income
status: live
updated: 2026-10-13
authority: read-only
owner: Michael
confidence: high
tags:
  - market-data
  - youtube
  - etsy
  - trends
source: 01 Human/Goals.md
roadmap_item: real-market-data
task_id: rt_a11ce0da7a01
live_vault_rel: 07 Knowledge/Skills/real-market-data.md
---

# Real market data

Read-only demand signals for printable/planner niches. Every number keeps its **source** and **observedAt**. Missing live data is **NO DATA** — never a sample or fixture on the Market page.

## Libraries

| Area | Module |
| --- | --- |
| Etsy active listings | `src/lib/rick-market/etsy.ts` |
| YouTube search + view counts | `src/lib/rick-market/youtube.ts` |
| Google Trends interest (unofficial endpoint) | `src/lib/rick-market/trends.ts` |
| Report builder + markdown | `src/lib/rick-market/report.ts` |

## Command Center

- Page: `/market` (`control-center/lib/market-page.js`)
- Reads: `07 Knowledge/Skills/real-market-data-report.json` (override with `RICK_MARKET_REPORT_PATH`)
- Nav badge: READY only when at least one of Etsy or YouTube sections is LIVE in the report file

## Keys (Hermes `.env`, never logged)

| Variable | Purpose |
| --- | --- |
| `RICK_YOUTUBE_API_KEY` | YouTube Data API v3 (quota-aware in client) |
| `RICK_ETSY_API_KEY` | Etsy Open API key |
| `RICK_ETSY_SHARED_SECRET` | Optional; appended as `key:secret` when key has no colon |

Hidden prompts (synced to Desktop + Hermes):

- `scripts/set-youtube-key.ps1`
- `scripts/set-etsy-key.ps1`

## Generate a report

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
npx tsx scripts/rick-market-report.mts
```

Writes `real-market-data-report.json` and `.md` under the vault `07 Knowledge/Skills/`. Trends calls are paced (~1.2s) to reduce rate limits.

## Tests

```bash
npm run smoke:real-market-data
node --test control-center/test/market-page.test.js
```

## Walls

No paid tools (eRank, Keepa) without a spending gate. No invented revenue or search volume. Paid-tools note is included in every report.
