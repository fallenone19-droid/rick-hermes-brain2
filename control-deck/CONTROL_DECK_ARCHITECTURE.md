# Control Deck Architecture (Stage 1 Rebuild)

## Placement

```text
/workspace/                 # Rick application (Next.js)
/workspace/control-deck/    # Separate Node app (this product)
```

Control Deck is **not** merged into Rick. Integration is via authenticated private APIs + read-only Rick filesystem adapters.

## Stack

- Node.js `node:http` + `node:sqlite` (zero npm dependencies)
- Server-rendered HTML (mobile-first)
- Ordered SQL migrations
- PWA shell (static assets only — never caches auth/financial HTML)

## Core modules

| Path | Role |
|------|------|
| `server.js` | Router: setup, dashboard, Rick CC, analytics API |
| `lib/db.js` | SQLite + migrations + settings/events |
| `lib/auth.js` | Sessions, CSRF, Bearer, legacy API key, licensing |
| `lib/analytics-api.js` | Canonical `/api/analytics/*` contract for Rick |
| `lib/rick-adapter.js` | `RickDataAdapter` — read Rick memory/read models |
| `lib/platforms.js` | Connection center statuses (fixture Stage 1) |
| `lib/sync.js` | Bounded read-only sync runs |
| `lib/seed.js` | SAMPLE/FIXTURE seed (never LIVE) |
| `migrations/` | Versioned schema |

## Data honesty

- `0` = observed zero; missing = `null` / UNKNOWN
- Provenance: SAMPLE, FIXTURE, MANUAL, IMPORT, DERIVED, UNKNOWN (never silent LIVE)
- ROAS only when attributed revenue exists
- Contribution profit UNKNOWN when costs incomplete

## Two modes

1. **Standalone** — business DB + dashboard; Rick pages hidden if `RICK_INTEGRATION_ENABLED=false`
2. **+ Rick** — Command Center reads workers/tasks/research/trends/opportunities/analytics/approvals from Rick stores; caches projections only

## Stop line

No platform writes, publish, spend, payments, or production deploy in Stage 1.
