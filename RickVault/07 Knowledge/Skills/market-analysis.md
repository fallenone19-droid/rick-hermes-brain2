---
title: Market analysis — what works
type: knowledge
project: income
status: audit
updated: 2026-10-19
authority: audit-only
owner: Michael
confidence: high
tags:
  - market-analysis
  - selling
  - trending
  - video-views
source: 01 Human/Goals.md
roadmap_item: income-audit-market-analysis
task_id: rt_fd394d4eadaa
live_vault_rel: 07 Knowledge/Skills/market-analysis.md
---

# Market analysis — what actually works

**Research method:** every claim about what the market is buying, what is trending, or which videos get views must follow [`research-method.md`](research-method.md) (source + date; two independent sources for money-dependent facts; `[STALE]` after 90 days; no invented numbers). This file is a **repo-tooling audit**, not a substitute for that method. It answers what Command Center and the research tools can report today; it does **not** report live marketplace bestsellers. Confidence: **high** for the audit of code paths; **low** for any live market claim (the repo cannot read those).

Audit of tools already in this repo and in Command Center. No new tool was added.

`01 Human/Goals.md` is the job source. It is not in this git checkout, and the Windows vault path was not mounted here, so this note answers the three questions the job named from that file: what is selling, what is trending, and which videos get views.

Checked against the tree at the parent of this change (`c380cadcbc50636b9269085545da878c0e636db0`).

## Short answers

| Question | What you can use today | What it does not do |
| --- | --- | --- |
| What is selling | Manual income rows in Command Center. Control Deck can read one shop's Etsy receipts only when that process already has `ETSY_CLIENT_ID`, `ETSY_ACCESS_TOKEN`, and `ETSY_SHOP_ID`. | Marketplace bestsellers, Etsy search demand, Amazon/BookScan/KDP ranks. Command Center Sync Now does not call the Etsy connector. |
| What is trending | `trend_analyze` can classify direction from evidence. Default tool mode is fixture. Live mode needs Brave and still is general web, not a trend index. | Google Trends, YouTube trending, Etsy search volume. Search-result counts are not a trend. |
| Which videos get views | Control Deck can read one channel's lifetime view total when a YouTube access token is already in that process. | Which video got the views. Watch time. Revenue. Command Center always stores views as `NOT_AVAILABLE`. |

## What is selling

Nothing in the repo reports what the market is buying.

Eyes capability `ETSY_RESEARCH` has no source in `src/lib/rick-research/registry.ts`. `etsyNativeAvailable()` therefore returns `UNAVAILABLE`. `trend_analyze` with `lane: "etsy"` says Etsy-native sales and search metrics are `UNKNOWN` (`src/lib/rick-trend/consumers.ts`).

`book_market_research` defaults to `mode: "fixture"` unless the caller passes `live` or `mixed` (`src/lib/rick-core/tools.ts`). The books trend consumer states BookScan and retailer sales ranks are unknown without native data.

Command Center income (`/income`):

- `books_kdp` is manual/import only. `liveCapable` is false. There is no KDP Retail client (`control-center/lib/provider-adapters.js`).
- Affiliate, websites, sponsorships, digital products, and creator brand are manual only.
- Manual entries persist. `MANUAL_COUNTS_AS_PROVIDER_VERIFIED` is false. Settled, pending, and estimated stay separate (`control-center/lib/income-providers.js`).
- Project analytics sums those manual rows. It does not read orders or views (`control-center/lib/project-analytics.js`).

Control Deck Etsy connector (`control-deck/lib/connectors/etsy.js`) is the only sales HTTP client:

- Read-only shop receipts, limit 25.
- Needs client id, access token, and shop id together. Missing any of them returns `UNAVAILABLE` / `AUTH_REQUIRED`.
- USD `grandtotal` can become `revenueCents`. Any other currency is skipped (`CURRENCY_CONVERSION_REQUIRED`). Fees stay null.
- `liveVerified` is false even when credentials are present. Ads sync is `NOT_SUPPORTED`.
- Fixture receipts exist and are labeled `FIXTURE`. They are not live sales.

Command Center does not call that connector. `syncProvider` (`control-center/lib/provider-sync.js`) never imports it. When a source looks `CONNECTED`, sync still returns `recordsReceived: 0` and sets views, orders, and revenue to `NOT_AVAILABLE`. The Income page can still show Analytics: YES for `merch_store` because `control-center/lib/provider-capability-matrix.js` sets `analyticsSupported: true`, `revenueSupported: true`, and `liveSyncAvailable: true`. That matrix also omits `ETSY_SHOP_ID`, which the connector requires. The page overclaims what Sync Now does.

## What is trending

`trend_analyze` is the trend tool (`src/lib/rick-core/tools.ts`):

- It builds an evidence-backed profile: direction, momentum, confidence.
- It does not invent a growth percent. `src/lib/rick-trend/observations.ts` refuses to treat a search-result count as a trend metric.
- The tool defaults to `fixture` unless `mode` is `live` or `mixed`. Fixture output is not the live market.
- Live mode uses the Research Engine (Brave Search when `BRAVE_SEARCH_API_KEY` is set, plus page fetch). The engine function `runTrendAnalysis` defaults to live; the tool wrapper does not.
- Lanes `books`, `video`, and `etsy` append the native-data disclaimers above.
- Stale support cannot be worded as "trending now" (`src/lib/rick-research/freshness/currentness.ts`).

`TREND_RESEARCH` in the Eyes registry is only the preschool fixture (`fixture_preschool_patterns`, modes `fixture` and `mixed`). There is no Google Trends (or other trend-index) adapter.

Command Center has no trending screen. Opportunity scoring can attach research and trend fit. That fit is not a sales or view series, and a strong trend label is not a validated business (`src/lib/rick-trend/consumers.ts`).

## Which videos get views

`video_research` defaults to fixture. `video_niche` then scores demand, competition, and monetization from the research card's long-term score plus discovery answers (`src/lib/rick-video/research.ts`). Those are 0–10 heuristics. They are not view counts.

`YOUTUBE_RESEARCH` has one source: `fixture_yt_kids_constraints`. Its own notes say it is policy and constraint text, not viewership. Modes are `fixture` and `mixed` only. `youtubeNativeAvailable()` is `FIXTURE_ONLY`.

Control Deck YouTube connector (`control-deck/lib/connectors/youtube.js`):

- With `GOOGLE_CLIENT_ID` or `YOUTUBE_CLIENT_ID`, plus an access token already in env, it calls `youtube/v3/channels?part=snippet,statistics&mine=true`.
- It stores that channel's lifetime `statistics.viewCount`.
- It stores lifetime `subscriberCount` in the field `followersGained`. That field is not subscribers gained in the period.
- `watchTime` and `creatorRevenueCents` stay null. There is no YouTube Analytics request and no `videos.list` call anywhere in the repo, so this path cannot say which video got the views.
- Refresh token without an access token returns `AUTH_REQUIRED` ("refresh not automated").
- `liveVerified` stays false. Fixture mode returns 8400 views on a fake video and is labeled `FIXTURE`.

Command Center `youtube_ads` does not call this connector. Sync Now writes `views: NOT_AVAILABLE`. The capability matrix still says `analyticsSupported: true` and lists scope `yt-analytics.readonly`. No Analytics client exists. `PLATFORM_METRIC_PREP` in `src/lib/rick-analytics/catalog.ts` lists `views` and `watch_time` for YouTube and says live APIs were not part of that stage. The ingest path can store a number if some other caller sends one. Command Center never sends per-video views.

## What is missing

Do not treat the gaps below as a build started by this audit. They are the missing pieces, and this change stops there.

1. Marketplace sales. No reader for what strangers are buying (Etsy search or listing demand, Amazon, BookScan, KDP). The only sales HTTP client is one shop's last 25 receipts inside Control Deck, and Command Center does not call it.
2. A native trend series. Web snippets plus Brave are not a trend index.
3. Per-video views. Needs a video list or Analytics report, then a Command Center path that stores those rows as live only when the connector mode is live. Channel lifetime `viewCount` does not answer which video.
4. Honesty on the Income page, which is a correction of existing copy rather than a new tool: `analyticsSupported` / `liveSyncAvailable` should match `syncProvider`, and the Etsy secret list should include `ETSY_SHOP_ID` if that connector remains the sales path.

## Walls

No publish, no spend, no new API client, no invented revenue or view counts. Fixture rows stay fixture.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-19 | Cursor worker (`skills-remaining-areas`, `rt_86e806e78208`) | Linked `research-method.md` at the top; restated that this audit is not live market evidence | Remaining-areas task: research-method link on market-analysis |
