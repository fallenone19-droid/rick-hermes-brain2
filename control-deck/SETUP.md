# Control Deck Setup

## First-run wizard (recommended)

1. `cd control-deck && node server.js`
2. Open `http://127.0.0.1:3849/setup`
3. Set dashboard password (≥12 chars), app URL, business name, licensing mode
4. Optionally enable Rick integration + sample data
5. Copy the generated `CONTROL_DECK_ANALYTICS_TOKEN` (shown once) into Rick’s env

Secrets (`session_secret`, analytics bearer token) are generated server-side.

## Optional `.env`

See `.env.example` for advanced overrides (`PORT`, OAuth client IDs, Lemon Squeezy placeholders, `RICK_ROOT`).

Ordinary setup does **not** require editing `.env`.

## Setup states

```text
UNCONFIGURED → CONFIGURING → READY
                         ↘ ERROR
```

## Rick wiring

```bash
# In Rick
CONTROL_DECK_ANALYTICS_URL=http://127.0.0.1:3849
CONTROL_DECK_ANALYTICS_TOKEN=...
```

In Control Deck:

```bash
RICK_INTEGRATION_ENABLED=true
RICK_ROOT=../          # sibling Rick repo
```

## Sample vs live

- First-run can seed **SAMPLE/FIXTURE** businesses (banner + API provenance)
- SAMPLE is never labeled `LIVE_PLATFORM_DATA`
- `LIVE PLATFORM DATA VERIFIED: NO` until real platform OAuth succeeds

## Licensing

- **OWNER** — bypass for Michael’s instance
- **TRIAL** — 30-day local trial
- Lemon Squeezy fields are placeholders; not required for Stage 1
