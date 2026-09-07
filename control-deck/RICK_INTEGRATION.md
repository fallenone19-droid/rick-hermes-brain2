# Rick Integration

## Direction A — Control Deck → Rick (analytics)

Canonical contract (Rick bridge already expects this):

```text
GET /api/analytics/businesses
GET /api/analytics/metrics?periodStart&periodEnd&businessId&metrics&limit&since
GET /api/analytics/health
Authorization: Bearer <CONTROL_DECK_ANALYTICS_TOKEN>
```

Timing-safe compare on Control Deck. Token never appears in HTML/API bodies/logs.

Upstream provenance on metrics uses Rick’s `UpstreamProvenance` shape. SAMPLE/FIXTURE data uses `upstream.source = UNKNOWN` (not `LIVE_PLATFORM_DATA`).

Optional legacy:

```text
GET /api/ledger/summary
GET /api/ledger/platform/:id
X-Api-Key: <same token>
```

## Direction B — Rick → Control Deck UI (Command Center)

`lib/rick-adapter.js` reads Rick’s **current** memory/read models under `RICK_ROOT` / `.hermes/memory/`:

- workers, tasks, software-factory, research runs, trends, opportunities/scout
- analytics store, approvals, autonomy, cyber status, event JSONL feeds

If Rick is offline: pages show **RICK OFFLINE / NOT CONNECTED / NO DATA**. Business dashboard continues.

Feature flag: `RICK_INTEGRATION_ENABLED` (setting or env).

## E2E verification

With Control Deck running:

```bash
CONTROL_DECK_ANALYTICS_URL=http://127.0.0.1:3849 \
CONTROL_DECK_ANALYTICS_TOKEN=... \
npx tsx scripts/control-deck-rebuild-e2e.ts
```

## What Control Deck does not do

- Does not reimplement Rick Analytics Engine math
- Does not approve consequential Rick actions (Approvals page is READ ONLY)
- Does not copy Rick raw stores as canonical truth (cache is projection-only)
