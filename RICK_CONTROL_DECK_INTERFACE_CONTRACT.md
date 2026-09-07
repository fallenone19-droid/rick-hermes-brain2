# RICK ↔ CONTROL DECK INTERFACE CONTRACT

**Status:** Integration specification for the **separate** Control Deck application  
**Rick side:** Control Deck Analytics Bridge Stage 1 — **PASS** (fixture-verified)  
**LIVE CONTROL DECK DATA VERIFIED:** **NO**  
**Date:** 2026-09-07

```text
THE CONTROL DECK  (separate existing application)
        ↕
private / READ-ONLY HTTP integration
        ↕
RICK  (this repository — bridge only)
```

Do **not** implement Control Deck inside Rick.  
Do **not** treat Rick Command Center UI as Control Deck.  
This document is what the separate Control Deck project must satisfy so Rick can consume live business data.

---

## 1. Architecture (preserved)

| Layer | Location | Role |
|-------|----------|------|
| Control Deck app | **External** (not in this repo) | Source of business/platform metrics |
| Rick HTTP adapter | `src/lib/rick-control-deck-analytics/adapter.ts` | READ-ONLY GET client |
| Sync / ingest | `src/lib/rick-control-deck-analytics/sync.ts` | Map → Analytics Engine |
| Types | `src/lib/rick-control-deck-analytics/types.ts` | Canonical shapes |
| Metric name map | `src/lib/rick-control-deck-analytics/mapping.ts` | CD names → Rick catalog |
| Env | `.env.local.example` | `CONTROL_DECK_ANALYTICS_URL`, `CONTROL_DECK_ANALYTICS_TOKEN` |

Rick tools (already registered): `control_deck_sync`, `control_deck_status`, `control_deck_business_snapshot`.

---

## 2. Authentication

| Item | Contract |
|------|----------|
| Mechanism | HTTP `Authorization: Bearer <token>` (optional if CD allows unauthenticated local-only) |
| Rick env | `CONTROL_DECK_ANALYTICS_TOKEN` — **server-side only** |
| Must NOT | Reuse dashboard user password; expose token to frontend, workers, logs, Obsidian, events |
| Host policy | Prefer `127.0.0.1` / `localhost`. Non-local requires `CONTROL_DECK_ALLOW_REMOTE=1` |
| Base URL | `CONTROL_DECK_ANALYTICS_URL` (origin used; path is fixed below) |

On `401` / `403`, Rick treats connection as **`AUTH_REQUIRED`**.  
On `429`, Rick treats as **`RATE_LIMITED`**.  
On other failures / missing URL → **`CONTROL_DECK_UNAVAILABLE`** (never silent fixture fallback).

---

## 3. Endpoints Rick calls today

Rick’s live adapter (`createHttpAdapter`) currently calls:

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/analytics/businesses` | List businesses / stores / channels |
| `GET` | `/api/analytics/metrics` | Metric observations for a period |
| `GET` | `/api/analytics/health` | Overall + per-platform connection health |

**READ-ONLY.** Control Deck must not require write verbs for Stage 1 integration.

### Recommended future alias (optional, not required for first connect)

If Control Deck prefers versioned internal routes, Rick can be updated later to prefer:

```text
GET /api/internal/v1/businesses
GET /api/internal/v1/metrics
GET /api/internal/v1/platforms   (or /health)
GET /api/internal/v1/content
GET /api/internal/v1/ads
GET /api/internal/v1/health
```

**Until Rick’s adapter is updated, implement the `/api/analytics/*` paths above** (or reverse-proxy them to internal v1). That is the path of least friction for live acceptance.

### Forbidden on this interface

```text
publish, delete, edit listing, change ads, change budget,
send message, modify account, spend, deploy
```

---

## 4. Query parameters — metrics

`GET /api/analytics/metrics`

| Param | Required | Notes |
|-------|----------|-------|
| `periodStart` | yes | ISO-8601 |
| `periodEnd` | yes | ISO-8601 |
| `businessId` | no | Filter one business |
| `since` | no | Incremental cursor (ISO). Omit = full bounded window |
| `limit` | no | Max rows (Rick default bound 500) |
| `metrics` | no | Comma-separated metric names |

Rick default sync bounds (configurable locally):

```text
maxBusinesses: 10
maxDaysBack:   90
maxRecords:    500
timeoutMs:     15000
maxRetries:    2
minIntervalMs: 60000
```

---

## 5. Response schemas

### 5.1 Businesses — `GET /api/analytics/businesses`

```json
{
  "businesses": [
    {
      "id": "stable_cd_business_id",
      "name": "Merch Store",
      "platforms": ["Etsy"],
      "rickEntityId": "biz_merch_main",
      "brandGroupId": "wife_creator_brand"
    }
  ]
}
```

| Field | Required | Rules |
|-------|----------|-------|
| `id` | yes | **Stable** Control Deck business ID (dedupe / mapping) |
| `name` | yes | Display name |
| `platforms` | yes | Subset of: `Etsy` \| `TikTok` \| `YouTube` \| `Facebook` \| `KDP` \| `Other` |
| `rickEntityId` | no | Preferred Rick entity ID; else Rick uses `cd_biz_{id}` |
| `brandGroupId` | no | e.g. `wife_creator_brand` for future grouping (prep only) |

Do not merge platforms into one blended business prematurely.

### 5.2 Metrics — `GET /api/analytics/metrics`

```json
{
  "metrics": [
    {
      "businessId": "stable_cd_business_id",
      "metricName": "gross_revenue",
      "value": 1000,
      "unit": "currency",
      "periodStart": "2026-08-08T00:00:00.000Z",
      "periodEnd": "2026-09-07T23:59:59.999Z",
      "platform": "Etsy",
      "currency": "USD",
      "upstream": {
        "source": "LIVE_PLATFORM_DATA",
        "platform": "Etsy",
        "retrievedAt": "2026-09-07T21:00:00.000Z",
        "recordId": "etsy_rev_abc"
      },
      "sourceRef": "cd:etsy:revenue:2026-08-08:2026-09-07",
      "contentId": null,
      "productId": "prod_shirt_1",
      "campaignId": null
    }
  ]
}
```

| Field | Required | Rules |
|-------|----------|-------|
| `businessId` | yes | Must match a business `id` |
| `metricName` | yes | See §6 (must map into Rick catalog) |
| `value` | yes | **`number` or `null`**. `null` = UNKNOWN. `0` = confirmed zero. Never invent zero for missing/disconnected |
| `periodStart` / `periodEnd` | yes | ISO-8601; preserve source timezone intent via UTC ISO |
| `upstream` | yes | Nested provenance (see §8) |
| `sourceRef` | yes | **Stable unique ID** for idempotent sync / corrections |
| `platform` | recommended | Channel dimension |
| `currency` | if currency metric | ISO 4217 (e.g. `USD`) |
| `contentId` / `productId` / `campaignId` | optional | Future attribution refs only — **no attribution claims** |

### 5.3 Health — `GET /api/analytics/health`

```json
{
  "overall": "CONNECTED",
  "mode": "LIVE",
  "detail": optional_string,
  "platforms": [
    { "platform": "Etsy", "status": "CONNECTED" },
    { "platform": "TikTok", "status": "CONNECTED" },
    { "platform": "YouTube", "status": "AUTH_REQUIRED", "detail": "token expired" },
    { "platform": "Facebook", "status": "NOT_CONNECTED" },
    { "platform": "KDP", "status": "NOT_CONNECTED" }
  ]
}
```

#### Platform / overall status enum (Rick today)

```text
CONNECTED
NOT_CONNECTED
DEGRADED
AUTH_REQUIRED
RATE_LIMITED
ERROR
UNKNOWN
UNAVAILABLE
```

Recommended additions Control Deck may use in `detail` / future fields (Rick maps via health + sync):

```text
EXPIRED          → prefer status AUTH_REQUIRED + detail "EXPIRED"
INVALID_CREDENTIALS
SYNC_FAILED
PLATFORM_UNAVAILABLE
```

Recommended per-platform sync metadata (expose in health or companion field; Rick bridge Stage 1 reads status primarily):

```text
lastAttempt
lastSuccessfulSync
freshness
lastError          (sanitized — no secrets)
recordsReceived
```

Rick overwrites HTTP `mode` to `"LIVE"` when using the live adapter. Control Deck should still set `mode: "LIVE"` for honesty. Never label sample as live.

---

## 6. Metric names Rick accepts

Unsupported names are **rejected** (counted as `recordsRejected`), not invented.

### Aliases Control Deck may send → Rick catalog

| Control Deck may send | Rick metric |
|----------------------|-------------|
| `revenue`, `grossRevenue` | `gross_revenue` |
| `netRevenue` | `net_revenue` |
| `order_count`, `orderCount` | `orders` |
| `units`, `unitSold` | `units_sold` |
| `watchTime`, `watch_time_seconds` | `watch_time` |
| `followers` | `followers_gained` |
| `subscribers` | `subscribers_gained` |
| `adSpend`, `spend` | `ad_spend` |
| `creatorRevenue` | `creator_revenue` |
| `productViews` | `product_views` |
| `listingClicks` | `listing_clicks` |
| `addToCart` | `add_to_cart` |
| `attributedRevenue` | `attributed_revenue` |

### Prefer sending Rick catalog names directly when possible

Including (non-exhaustive; must exist in `src/lib/rick-analytics/catalog.ts`):

```text
gross_revenue, net_revenue, fees, fulfillment_cost, product_cost, other_cost,
refunds, orders, units_sold, views, watch_time, engagement_rate,
followers_gained, subscribers_gained, creator_revenue,
ad_spend, impressions, clicks, conversions, attributed_revenue,
product_views, listing_clicks, add_to_cart
```

### Revenue honesty

Preserve separately — do not collapse into “profit” on the wire:

```text
revenue / gross_revenue
fees
fulfillment_cost
ad_spend
```

Rick derives profit/ROAS itself. **ROAS stays UNKNOWN** unless `attributed_revenue` exists.  
`ad_spend + store revenue ≠ valid ROAS`.

### Attribution honesty

Do **not** send implied content→sale links. Optional IDs (`contentId`, `productId`, `campaignId`) are refs only.

---

## 7. Data mode honesty (LIVE / SAMPLE / MANUAL / UNAVAILABLE)

### What Rick stores today

Every ingested observation is labeled:

```text
Rick source = CONTROL_DECK_DATA
```

Nested upstream (required on each metric):

| `upstream.source` | Meaning |
|-------------------|---------|
| `LIVE_PLATFORM_DATA` | Verified live platform API / live CD sync |
| `MANUAL_INPUT` | Human-entered in Control Deck |
| `DERIVED` | Derived inside Control Deck (document formula in detail elsewhere) |
| `UNKNOWN` | Origin unclear |

### SAMPLE (required honesty for Control Deck)

Rick Stage 1 types do not yet enumerate `SAMPLE` as `upstream.source`. Until Rick adds it, Control Deck **must not** send sample rows as `LIVE_PLATFORM_DATA`.

**Contract for SAMPLE rows:**

1. Prefer omitting sample from the Rick-facing metrics API when live exists, **or**
2. Send with `upstream.source: "UNKNOWN"` and include a clear marker Rick will keep in limitations, e.g. `dataMode=SAMPLE` in a future field / `detail`, **and never** claim LIVE.

Recommended extension field on each metric (Control Deck → Rick; Rick will adopt):

```json
"dataMode": "LIVE" | "SAMPLE" | "MANUAL" | "UNAVAILABLE"
```

Mapping guidance:

| dataMode | upstream.source |
|----------|-----------------|
| LIVE | `LIVE_PLATFORM_DATA` |
| MANUAL | `MANUAL_INPUT` |
| SAMPLE | not LIVE — use `UNKNOWN` until Rick adds SAMPLE |
| UNAVAILABLE | do not invent zeros; omit metric or send `value: null` |

**Sample data must NEVER appear as live.** Mixed sources must remain distinct.

---

## 8. Provenance chain

Rick expects each metric to be traceable:

```text
Rick MetricObservation (source=CONTROL_DECK_DATA)
  ↓ sourceRef
Control Deck record
  ↓ upstream.recordId / platform
Platform / source
  ↓ upstream.retrievedAt
retrievedAt
```

No orphan values. Corrections: same `sourceRef`, new `value` → Rick supersedes prior observation.

---

## 9. Incremental sync & historical ranges

| Concern | Contract |
|---------|----------|
| Incremental | Honor `since` query param; return only records changed/created after that cursor when possible |
| Cursor Rick stores | `lastSyncedAt` after successful sync |
| Historical backfill | Rick requests bounded `periodStart`/`periodEnd` (default ≤ 90 days) |
| Idempotency | Stable `sourceRef` required; repeated sync must not double-count |
| Empty / disconnected | Prefer `value: null` or omit; health `NOT_CONNECTED` / `AUTH_REQUIRED` — **not** `0` |

---

## 10. Error states

| HTTP / condition | Rick behavior |
|------------------|---------------|
| Missing `CONTROL_DECK_ANALYTICS_URL` | Adapter mode `UNAVAILABLE` → `CONTROL_DECK_UNAVAILABLE` |
| Network / timeout / 5xx | `CONTROL_DECK_UNAVAILABLE` |
| 401 / 403 | `AUTH_REQUIRED` |
| 429 | `RATE_LIMITED` |
| Invalid JSON / schema | records rejected; sync may fail |

User-facing CD errors should map to useful states (`INVALID_CREDENTIALS`, `AUTH_REQUIRED`, etc.). Rick never substitutes fixture metrics when live fails.

---

## 11. Brand grouping prep (optional)

If Control Deck groups creator businesses:

```text
Wife Creator Brand (brandGroupId: wife_creator_brand)
├─ TikTok
├─ YouTube
├─ Merchandise (Etsy)
├─ Creator Revenue
└─ Future Brand Deals
```

Prep only — no Creator Brand automation required for Stage 1 live connect.

---

## 12. Content / merch records

Where data exists, include fields on metrics (or later `/content` routes):

**Content:** `contentId`, `platform`, views, watch time, engagement, creator revenue (and publishedAt if available).  
**Merch:** product (`productId`), orders, units, revenue, fees, fulfillment costs, refunds.  
Unknown fields → omit or `null`, never fake.

---

## 13. Rick-side files (do not delete)

```text
src/lib/rick-control-deck-analytics/
  adapter.ts
  types.ts
  mapping.ts
  sync.ts
  scheduler.ts
  persistence.ts
  read-model.ts
  brand-prep.ts
  events.ts
  ids.ts
  index.ts
  obsidian.ts
scripts/rick-control-deck-analytics-stage1-smoke.ts
scripts/rick-control-deck-analytics-stage1-audit.ts
RICK_CONTROL_DECK_ANALYTICS_BRIDGE_STAGE_1_REPORT.md
RICK_CONTROL_DECK_ANALYTICS_BRIDGE_STAGE_1_AUDIT.md
```

Env:

```text
CONTROL_DECK_ANALYTICS_URL=http://127.0.0.1:<port>
CONTROL_DECK_ANALYTICS_TOKEN=<server-side-secret>
CONTROL_DECK_ALLOW_REMOTE=0
```

---

## 14. Minimal Control Deck checklist for live acceptance

Implement on the **separate** Control Deck app:

1. `GET /api/analytics/businesses` — stable IDs, platforms preserved  
2. `GET /api/analytics/metrics` — schema §5.2, stable `sourceRef`, honest null vs 0  
3. `GET /api/analytics/health` — platform statuses §5.3  
4. Bearer auth with dedicated integration secret (not dashboard password)  
5. READ-ONLY only  
6. LIVE vs SAMPLE vs MANUAL honesty  
7. No fake ROAS / blended attribution  
8. Prefer localhost / private transport  

Then point Rick:

```bash
CONTROL_DECK_ANALYTICS_URL=http://127.0.0.1:<cd-port>
CONTROL_DECK_ANALYTICS_TOKEN=<same-server-secret>
npm run smoke:control-deck-analytics-stage1   # fixture still OK
# live path: control_deck_sync without force_fixture
```

Only after a successful live sync may reports say:

```text
LIVE CONTROL DECK DATA VERIFIED: YES
```

Until then it remains **NO**.

---

## 15. Explicit non-goals (this Rick repo)

```text
✗ Rebuild Control Deck inside Rick Next.js
✗ Fake Control Deck server as production substitute
✗ Duplicate platform OAuth / licensing / PWA inside Rick
✗ Platform write APIs
✗ Treat fixture metrics as live
```

---

**STOP.** Await separate Control Deck project import/connect + Michael + ChatGPT review.
