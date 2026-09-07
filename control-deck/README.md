# Control Deck

Self-hosted **business dashboard** and optional **Rick Command Center**.

This is a **separate application** from Rick (sibling at `/workspace/control-deck`). It does not live inside Rick’s Next.js UI and does not store canonical Rick state.

## Modes

| Mode | Behavior |
|------|----------|
| **Standalone** | Business metrics, platforms, goals, licensing, PWA — works with Rick offline / disabled |
| **Control Deck + Rick** | Adds Rick Command Center pages via read-only `RickDataAdapter` over Rick memory/read models |

## Quick start

```bash
cd control-deck
node server.js
# → http://127.0.0.1:3849
```

First visit opens the **setup wizard** (password, secrets, Rick token, licensing). No manual `.env` required for ordinary setup.

```bash
npm test
npm run smoke
```

## Rick analytics bridge (canonical)

```text
GET /api/analytics/businesses
GET /api/analytics/metrics
GET /api/analytics/health
Authorization: Bearer <CONTROL_DECK_ANALYTICS_TOKEN>
```

Point Rick at this app:

```bash
CONTROL_DECK_ANALYTICS_URL=http://127.0.0.1:3849
CONTROL_DECK_ANALYTICS_TOKEN=<token from setup>
```

Legacy (optional): `GET /api/ledger/*` with `X-Api-Key`.

## Safety (Stage 1)

```text
PLATFORM WRITES:           DISABLED
AUTONOMOUS PUBLISHING:     DISABLED
AUTONOMOUS SPENDING:       DISABLED
PRODUCTION DEPLOYMENT:     DISABLED
LIVE PLATFORM DATA:        NOT VERIFIED (fixture/sample only until real OAuth)
```

## Docs

- [SETUP.md](./SETUP.md)
- [CONTROL_DECK_ARCHITECTURE.md](./CONTROL_DECK_ARCHITECTURE.md)
- [RICK_INTEGRATION.md](./RICK_INTEGRATION.md)
- [SECURITY.md](./SECURITY.md)
- [MIGRATIONS.md](./MIGRATIONS.md)
